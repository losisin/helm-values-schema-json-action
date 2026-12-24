import * as path from 'path'
import { installPlugin } from './install.js'
import { restoreDownloads, saveDownloads } from './cache.js'
import { isFeatureAvailable } from '@actions/cache'
import * as core from '@actions/core'
import * as exec from '@actions/exec'
import { simpleGit } from 'simple-git'
import { parse } from 'yaml'
import * as fs from 'fs/promises'

const version = 'v3.0.1'
const defaultK8sSchemaVersion = 'v1.33.1'

/** The `.schema.yaml` fields that the action itself needs to know about. */
interface SchemaConfig {
  output?: string
  k8sSchemaVersion?: string
}

/**
 * Plugin flags and the action input that sets each of them.
 *
 * The action only passes a flag when its input is set. Flags override the
 * `.schema.yaml` of every chart, so passing a default value here would make the
 * plugin ignore what the charts have configured.
 */
const flagInputs = {
  '--config': 'config',
  '--values': 'values',
  '--output': 'output',
  '--draft': 'draft',
  '--indent': 'indent',
  '--schema-root.id': 'id',
  '--schema-root.ref': 'ref',
  '--schema-root.title': 'title',
  '--schema-root.description': 'description',
  '--schema-root.additional-properties': 'additionalProperties',
  '--no-additional-properties': 'noAdditionalProperties',
  '--no-default-global': 'no-default-global',
  '--bundle': 'bundle',
  '--bundle-root': 'bundle-root',
  '--bundle-without-id': 'bundle-without-id',
  '--bundle-strip-schema': 'bundle-strip-schema',
  '--bundle-cache-min': 'bundle-cache-min',
  '--k8s-schema-version': 'k8s-schema-version',
  '--k8s-schema-url': 'k8s-schema-url',
  '--use-helm-docs': 'useHelmDocs',
  '--markdown-description': 'markdown-description',
  '--nullable': 'nullable',
  '--color': 'color',
  '--quiet': 'quiet',
  '--verbose': 'verbose'
}

function getListInput(name: string): string[] {
  return core
    .getInput(name)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

/** Reads the config file that the plugin uses for the given chart directory. */
async function readConfig(chartDir: string): Promise<SchemaConfig> {
  const configPath =
    core.getInput('config') || path.join(chartDir, '.schema.yaml')
  try {
    const fileContents = await fs.readFile(configPath, 'utf8')
    return (parse(fileContents) as SchemaConfig | null) ?? {}
  } catch {
    core.debug(`No ${configPath} found or unable to parse it`)
    return {}
  }
}

/**
 * Matches a directory name like Go's `path.Match`, which the plugin uses for
 * `--exclude`. Node's `path.matchesGlob` differs: it expands braces, ignores
 * case on macOS and Windows, and does not match a leading dot with `*`.
 */
function matchesName(pattern: string, name: string): boolean {
  const source = pattern.replace(
    /\[(?:\\.|[^\\\]])+\]|\\.|[*?.+^$|(){}[\]]/g,
    (token) => {
      if (token === '*') return '.*'
      if (token === '?') return '.'
      // Character classes and escaped characters are the same in both syntaxes
      return token.length > 1 ? token : `\\${token}`
    }
  )
  return new RegExp(`^${source}$`).test(name)
}

/**
 * Finds the chart directories that the plugin's `--recursive` flag selects.
 *
 * The plugin does not report which files it wrote, so the action repeats the
 * search to know which schemas to look for in the git status.
 */
async function findCharts(dir: string): Promise<string[]> {
  const markers = getListInput('recursive-markers')
  const exclude = getListInput('exclude')
  const hidden = core.getInput('hidden') === 'true'

  const entries = await fs.readdir(dir, { withFileTypes: true })
  const names = entries.map((entry) => entry.name)
  const charts = markers.every((marker) => names.includes(marker)) ? [dir] : []

  for (const entry of entries) {
    const skip =
      !entry.isDirectory() ||
      entry.name === '.git' ||
      (!hidden && entry.name.startsWith('.')) ||
      exclude.some((pattern) => matchesName(pattern, entry.name))
    if (!skip) {
      charts.push(...(await findCharts(path.join(dir, entry.name))))
    }
  }
  return charts
}

/** Returns the absolute path of the schema generated for a chart directory. */
async function getOutputPath(chartDir: string): Promise<string> {
  const output =
    core.getInput('output') ||
    (await readConfig(chartDir)).output ||
    'values.schema.json'
  return path.resolve(chartDir, output)
}

/**
 * The main function for the action.
 * @returns {Promise<void>} Resolves when the action is complete.
 */
export async function run(): Promise<void> {
  try {
    const workingDirectory = core.getInput('working-directory')
    if (workingDirectory) {
      core.info(`Setting working directory to: ${workingDirectory}`)
      process.chdir(workingDirectory)
    }

    const gitPush = core.getInput('git-push')
    const gitPushUserName = core.getInput('git-push-user-name')
    const gitPushUserEmail = core.getInput('git-push-user-email')
    const gitCommitMessage = core.getInput('git-commit-message')
    const failOnDiff = core.getInput('fail-on-diff')
    const recursive = core.getInput('recursive') === 'true'
    const directories = getListInput('directories')
    if (directories.length === 0) {
      directories.push('.')
    }

    core.startGroup(`Downloading JSON schema ${version}`)
    const cachedPath = await installPlugin(version)
    core.endGroup()

    if (!process.env['PATH']?.startsWith(path.dirname(cachedPath))) {
      core.addPath(path.dirname(cachedPath))
    }

    core.info(
      `JSON schema binary '${version}' has been cached at ${cachedPath}`
    )
    core.setOutput('plugin-path', cachedPath)

    const args: string[] = []

    for (const [flag, input] of Object.entries(flagInputs)) {
      const value = core.getInput(input)
      if (value) {
        args.push(`${flag}=${value}`)
      }
    }

    if (recursive) {
      // An empty value is meaningful here, it selects all nested directories.
      args.push(
        '--recursive',
        `--recursive-markers=${core.getInput('recursive-markers')}`
      )
      if (core.getInput('hidden') === 'true') {
        args.push('--hidden')
      }
      const exclude = core.getInput('exclude')
      if (exclude) {
        args.push(`--exclude=${exclude}`)
      }
    } else if (
      directories.length === 1 &&
      !core.getInput('k8s-schema-version') &&
      !(await readConfig(directories[0])).k8sSchemaVersion
    ) {
      // The plugin has no default version. With multiple charts this is left
      // out, because it would override the version in each chart's config.
      args.push(`--k8s-schema-version=${defaultK8sSchemaVersion}`)
    }

    const useCache = core.getInput('cache') !== 'false' && isFeatureAvailable()
    const restoredKey = useCache ? await restoreDownloads(version) : undefined

    await exec.exec('schema', [...args, ...directories])

    if (useCache) {
      await saveDownloads(version, restoredKey)
    }

    const charts = recursive
      ? (await Promise.all(directories.map(findCharts))).flat()
      : directories
    const outputs = new Set(await Promise.all(charts.map(getOutputPath)))

    // Git reports paths relative to the repository root, but resolves the paths
    // it is given relative to the current directory.
    // simple-git hides variables that change how git runs unless they are listed.
    // Keep the ones that the workflow has set, such as GIT_SSH_COMMAND.
    const git = simpleGit({
      allowEnvironment: Object.keys(process.env).filter((name) =>
        /^(GIT|SSH)_/.test(name)
      )
    })
    const prefix = await git.revparse(['--show-prefix'])
    const statusSummary = await git.status()
    const changed = statusSummary.files
      .map((file) => path.posix.relative(prefix, file.path))
      .filter((file) => outputs.has(path.resolve(file)))

    if (changed.length > 0) {
      const names = changed.map((file) => `'${file}'`).join(', ')
      const have = changed.length > 1 ? 'have' : 'has'
      switch (true) {
        case failOnDiff === 'true':
          try {
            const diff = await git.diff(['--', ...changed])
            core.info(`Diff for ${names}:\n${diff}`)
          } catch {
            core.info(`Unable to get diff for ${names}`)
          }
          core.setFailed(`${names} ${have} changed`)
          break
        case gitPush === 'true':
          await git.addConfig('user.name', gitPushUserName)
          await git.addConfig('user.email', gitPushUserEmail)
          await git.add(changed)
          await git.commit(gitCommitMessage)
          await git.push()
          core.info(`Pushed ${names} to the branch.`)
          break
        default:
          core.info(`${names} ${have} changed, but no action was requested.`)
      }
    } else {
      core.info('All generated schemas are up to date.')
    }
  } catch (error) {
    if (error instanceof Error) core.setFailed(error.message)
  }
}
