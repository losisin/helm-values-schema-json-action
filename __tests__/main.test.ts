/**
 * Unit tests for the action's main functionality, src/main.ts
 *
 * To mock dependencies in ESM, fixtures export mock functions. Mocks are
 * registered with jest.unstable_mockModule before the module under test is
 * imported dynamically.
 */
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest
} from '@jest/globals'
import type { SpiedFunction } from 'jest-mock'
import type { Dirent } from 'fs'
import * as path from 'path'
import type { FileStatusResult, SimpleGit, StatusResult } from 'simple-git'
import * as actionsCache from '../__fixtures__/actions-cache.js'
import * as cacheMod from '../__fixtures__/cache.js'
import * as core from '../__fixtures__/core.js'
import * as exec from '../__fixtures__/exec.js'
import * as fsp from '../__fixtures__/fs-promises.js'
import * as installMod from '../__fixtures__/install-plugin.js'
import * as simpleGitModule from '../__fixtures__/simple-git.js'

jest.unstable_mockModule('@actions/core', () => core)
jest.unstable_mockModule('@actions/exec', () => exec)
jest.unstable_mockModule('simple-git', () => simpleGitModule)
jest.unstable_mockModule('../src/install.js', () => installMod)
jest.unstable_mockModule('../src/cache.js', () => cacheMod)
jest.unstable_mockModule('@actions/cache', () => actionsCache)
jest.unstable_mockModule('fs/promises', () => fsp)

function mockFileStatus(path: string): FileStatusResult {
  return { path, index: ' ', working_dir: 'M' }
}

function mockStatusResult(files: FileStatusResult[]): StatusResult {
  return {
    not_added: [],
    conflicted: [],
    created: [],
    deleted: [],
    modified: [],
    renamed: [],
    staged: [],
    files,
    ahead: 0,
    behind: 0,
    current: null,
    tracking: null,
    detached: false,
    isClean: () => files.length === 0
  }
}

function mockGit(files: string[], prefix = ''): jest.Mocked<SimpleGit> {
  const gitMock = {
    revparse: jest.fn<() => Promise<string>>().mockResolvedValue(prefix),
    status: jest
      .fn<() => Promise<StatusResult>>()
      .mockResolvedValue(mockStatusResult(files.map(mockFileStatus))),
    diff: jest.fn<() => Promise<string>>().mockResolvedValue('- old \n+ new '),
    addConfig: jest.fn<() => Promise<string>>().mockResolvedValue(''),
    add: jest.fn<() => Promise<string>>().mockResolvedValue(''),
    commit: jest.fn<() => Promise<string>>().mockResolvedValue(''),
    push: jest.fn<() => Promise<string>>().mockResolvedValue('')
  } as unknown as jest.Mocked<SimpleGit>
  simpleGitModule.simpleGit.mockReturnValue(gitMock)
  return gitMock
}

function mockInputs(inputs: { [key: string]: string }): void {
  core.getInput.mockImplementation((name: string) => inputs[name] || '')
}

/** Mocks the file tree. Keys are file paths, values are file contents. */
function mockFiles(files: { [path: string]: string }): void {
  const paths = Object.keys(files).map((file) => path.normalize(file))
  fsp.readFile.mockImplementation(async (file: string) => {
    const content = files[file.split(path.sep).join('/')]
    if (content === undefined) throw new Error(`ENOENT: ${file}`)
    return content
  })
  fsp.readdir.mockImplementation(async (dir: string) => {
    const base = path.normalize(dir) === '.' ? '' : path.normalize(dir + '/')
    const entries = new Map<string, boolean>()
    for (const file of paths.filter((file) => file.startsWith(base))) {
      const [name, ...rest] = file.slice(base.length).split(path.sep)
      entries.set(name, rest.length > 0)
    }
    return [...entries].map(
      ([name, isDirectory]) =>
        ({ name, isDirectory: () => isDirectory }) as Dirent
    )
  })
}

const { run } = await import('../src/main.js')

describe('run function', () => {
  let mockChdir: SpiedFunction<typeof process.chdir>

  beforeEach(() => {
    exec.exec.mockResolvedValue(0)
    core.getInput.mockReturnValue('')
    mockChdir = jest.spyOn(process, 'chdir').mockImplementation(() => {})
  })

  afterEach(() => {
    jest.resetAllMocks()
    mockChdir.mockRestore()
  })

  it('should handle success scenario', async () => {
    installMod.installPlugin.mockResolvedValue('/mocked/path')
    const inputMap: { [key: string]: string } = {
      output: 'output',
      values: 'values',
      draft: 'draft',
      indent: 'indent',
      'working-directory': 'test/path'
    }

    core.getInput.mockImplementation((inputName: string) => {
      return inputMap[inputName] || ''
    })

    const gitMock = mockGit([])

    await run()

    expect(installMod.installPlugin).toHaveBeenCalledTimes(1)
    expect(core.getInput).toHaveBeenCalledWith('values')
    expect(core.getInput).toHaveBeenCalledWith('draft')
    expect(core.getInput).toHaveBeenCalledWith('output')
    expect(core.getInput).toHaveBeenCalledWith('indent')
    expect(core.getInput).toHaveBeenCalledWith('fail-on-diff')
    expect(core.getInput).toHaveBeenCalledWith('working-directory')
    expect(exec.exec).toHaveBeenCalledTimes(1)
    expect(gitMock.status).toHaveBeenCalledTimes(1)
    expect(core.info).toHaveBeenCalledWith(
      'Setting working directory to: test/path'
    )
    expect(core.info).toHaveBeenLastCalledWith(
      'All generated schemas are up to date.'
    )
    expect(mockChdir).toHaveBeenCalledWith('test/path')
  })

  it("should handle fail-on-diff === 'true'", async () => {
    installMod.installPlugin.mockResolvedValue('/mocked/path')
    const inputMap: { [key: string]: string } = {
      output: 'output',
      values: 'values',
      draft: 'draft',
      indent: 'indent',
      'fail-on-diff': 'true'
    }

    core.getInput.mockImplementation((inputName: string) => {
      return inputMap[inputName] || ''
    })

    mockGit(['output'])

    await run()

    expect(core.info).toHaveBeenNthCalledWith(
      2,
      "Diff for 'output':\n- old \n+ new "
    )
    expect(core.setFailed).toHaveBeenCalledWith("'output' has changed")
  })

  it("should handle fail-on-diff === 'true' when diff fails", async () => {
    installMod.installPlugin.mockResolvedValue('/mocked/path')
    const inputMap: { [key: string]: string } = {
      output: 'output',
      values: 'values',
      draft: 'draft',
      indent: 'indent',
      'fail-on-diff': 'true'
    }

    core.getInput.mockImplementation((inputName: string) => {
      return inputMap[inputName] || ''
    })

    const gitMock = mockGit(['output'])
    gitMock.diff.mockRejectedValue(new Error('diff failed'))

    await run()

    expect(core.getInput).toHaveBeenCalledWith('values')
    expect(core.getInput).toHaveBeenCalledWith('output')
    expect(core.getInput).toHaveBeenCalledWith('draft')
    expect(core.getInput).toHaveBeenCalledWith('indent')
    expect(core.getInput).toHaveBeenCalledWith('fail-on-diff')
    expect(core.getInput).toHaveBeenCalledWith('working-directory')
    expect(gitMock.diff).toHaveBeenCalledWith(['--', 'output'])
    expect(core.info).toHaveBeenCalledWith("Unable to get diff for 'output'")
    expect(core.setFailed).toHaveBeenCalledWith("'output' has changed")
  })

  it("should handle git-push === 'true'", async () => {
    installMod.installPlugin.mockResolvedValue('/mocked/path')
    const inputMap: { [key: string]: string } = {
      'git-push': 'true',
      'git-push-user-name': 'username',
      'git-push-user-email': 'user@email.com',
      'git-commit-message': 'message',
      output: 'output',
      values: 'values',
      draft: 'draft',
      indent: 'indent',
      id: 'id',
      title: 'title',
      description: 'description',
      additionalProperties: 'true',
      noAdditionalProperties: 'true'
    }

    core.getInput.mockImplementation((inputName: string) => {
      return inputMap[inputName] || ''
    })

    const gitMock = mockGit(['output'])

    await run()

    expect(installMod.installPlugin).toHaveBeenCalledWith('v3.0.0')
    expect(core.getInput).toHaveBeenCalledWith('values')
    expect(core.getInput).toHaveBeenCalledWith('draft')
    expect(core.getInput).toHaveBeenCalledWith('output')
    expect(core.getInput).toHaveBeenCalledWith('indent')
    expect(core.getInput).toHaveBeenCalledWith('id')
    expect(core.getInput).toHaveBeenCalledWith('title')
    expect(core.getInput).toHaveBeenCalledWith('description')
    expect(core.getInput).toHaveBeenCalledWith('additionalProperties')
    expect(core.getInput).toHaveBeenCalledWith('noAdditionalProperties')
    expect(core.getInput).toHaveBeenCalledWith('git-push')
    expect(core.getInput).toHaveBeenCalledWith('git-push-user-name')
    expect(core.getInput).toHaveBeenCalledWith('git-push-user-email')
    expect(core.getInput).toHaveBeenCalledWith('git-commit-message')
    expect(exec.exec).toHaveBeenCalledTimes(1)
    expect(gitMock.status).toHaveBeenCalledTimes(1)
    expect(gitMock.addConfig).toHaveBeenNthCalledWith(
      1,
      'user.name',
      'username'
    )
    expect(gitMock.addConfig).toHaveBeenNthCalledWith(
      2,
      'user.email',
      'user@email.com'
    )
    expect(gitMock.add).toHaveBeenCalledWith(['output'])
    expect(gitMock.commit).toHaveBeenCalledWith('message')
    expect(gitMock.push).toHaveBeenCalledTimes(1)
    expect(core.setOutput).toHaveBeenCalledWith('plugin-path', '/mocked/path')
    expect(core.info).toHaveBeenLastCalledWith("Pushed 'output' to the branch.")
  })

  it('sets failure if an error is thrown', async () => {
    const errorMessage = 'Something went wrong'

    installMod.installPlugin.mockResolvedValue('/mocked/path')
    core.getInput.mockImplementation(() => '')
    exec.exec.mockImplementation(() => {
      throw new Error(errorMessage)
    })

    await run()

    expect(core.setFailed).toHaveBeenCalledWith(errorMessage)
  })

  it("should handle both git-push and fail-on-diff set to 'false', but schema generated", async () => {
    installMod.installPlugin.mockResolvedValue('/mocked/path')
    const inputMap: { [key: string]: string } = {
      'git-push': 'false',
      'fail-on-diff': 'false',
      output: 'output',
      values: 'values',
      draft: 'draft',
      indent: 'indent'
    }

    core.getInput.mockImplementation((inputName: string) => {
      return inputMap[inputName] || ''
    })

    mockGit(['output'])

    await run()

    expect(core.info).toHaveBeenLastCalledWith(
      "'output' has changed, but no action was requested."
    )
  })

  it('should handle .schema.yaml configuration', async () => {
    fsp.readFile.mockResolvedValue('title: My Schema\ndescription: Test schema')
    installMod.installPlugin.mockResolvedValue('/mocked/path')
    const inputMap: { [key: string]: string } = {
      'working-directory': 'test/path'
    }
    core.getInput.mockImplementation((name: string) => inputMap[name] || '')

    await run()

    expect(exec.exec).toHaveBeenCalledTimes(1)
    expect(fsp.readFile).toHaveBeenCalledWith('.schema.yaml', 'utf8')
  })

  it('should only pass flags for inputs that are set', async () => {
    mockFiles({})
    installMod.installPlugin.mockResolvedValue('/mocked/path')
    mockInputs({})
    mockGit([])

    await run()

    expect(exec.exec).toHaveBeenCalledWith('schema', [
      '--k8s-schema-version=v1.33.1',
      '.'
    ])
    expect(core.setFailed).not.toHaveBeenCalled()
  })

  it('should pass every plugin flag', async () => {
    mockFiles({})
    installMod.installPlugin.mockResolvedValue('/mocked/path')
    mockInputs({
      config: 'shared.yaml',
      values: 'a.yaml,b.yaml',
      output: 'out.json',
      draft: '7',
      indent: '4',
      id: 'https://example.com/schema',
      ref: 'root.json',
      title: 'My title',
      description: 'My description',
      additionalProperties: 'true',
      noAdditionalProperties: 'false',
      'no-default-global': 'true',
      bundle: 'true',
      'bundle-root': '..',
      'bundle-without-id': 'true',
      'bundle-strip-schema': 'keep',
      'bundle-cache-min': '24h',
      'k8s-schema-version': 'v1.34.0',
      'k8s-schema-url': 'https://example.com/{{ .K8sSchemaVersion }}/',
      useHelmDocs: 'true',
      'markdown-description': 'copy',
      nullable: 'none',
      color: 'never',
      quiet: 'false',
      verbose: 'true'
    })
    mockGit([])

    await run()

    expect(exec.exec).toHaveBeenCalledWith('schema', [
      '--config=shared.yaml',
      '--values=a.yaml,b.yaml',
      '--output=out.json',
      '--draft=7',
      '--indent=4',
      '--schema-root.id=https://example.com/schema',
      '--schema-root.ref=root.json',
      '--schema-root.title=My title',
      '--schema-root.description=My description',
      '--schema-root.additional-properties=true',
      '--no-additional-properties=false',
      '--no-default-global=true',
      '--bundle=true',
      '--bundle-root=..',
      '--bundle-without-id=true',
      '--bundle-strip-schema=keep',
      '--bundle-cache-min=24h',
      '--k8s-schema-version=v1.34.0',
      '--k8s-schema-url=https://example.com/{{ .K8sSchemaVersion }}/',
      '--use-helm-docs=true',
      '--markdown-description=copy',
      '--nullable=none',
      '--color=never',
      '--quiet=false',
      '--verbose=true',
      '.'
    ])
  })

  it('should leave the values from .schema.yaml to the plugin', async () => {
    mockFiles({
      '.schema.yaml': [
        'output: custom.json',
        'indent: 4',
        'bundle: true',
        'k8sSchemaVersion: v1.35.0'
      ].join('\n')
    })
    installMod.installPlugin.mockResolvedValue('/mocked/path')
    mockInputs({})
    mockGit(['custom.json', 'values.schema.json'])

    await run()

    expect(exec.exec).toHaveBeenCalledWith('schema', ['.'])
    expect(core.info).toHaveBeenLastCalledWith(
      "'custom.json' has changed, but no action was requested."
    )
  })

  it('should handle an empty .schema.yaml', async () => {
    mockFiles({ '.schema.yaml': '' })
    installMod.installPlugin.mockResolvedValue('/mocked/path')
    mockInputs({})
    mockGit(['values.schema.json'])

    await run()

    expect(core.setFailed).not.toHaveBeenCalled()
    expect(core.info).toHaveBeenLastCalledWith(
      "'values.schema.json' has changed, but no action was requested."
    )
  })

  it('should read the output from the config input', async () => {
    mockFiles({
      '.schema.yaml': 'output: wrong.json',
      'shared.yaml': 'output: right.json'
    })
    installMod.installPlugin.mockResolvedValue('/mocked/path')
    mockInputs({ config: 'shared.yaml' })
    mockGit(['wrong.json', 'right.json'])

    await run()

    expect(core.info).toHaveBeenLastCalledWith(
      "'right.json' has changed, but no action was requested."
    )
  })

  it('should only match the exact output path', async () => {
    mockFiles({})
    installMod.installPlugin.mockResolvedValue('/mocked/path')
    mockInputs({ output: './values.schema.json', 'fail-on-diff': 'true' })
    // The current directory is "charts/a" inside the repository
    mockGit(
      [
        'values.schema.json',
        'charts/a/old-values.schema.json',
        'charts/b/values.schema.json'
      ],
      'charts/a/'
    )

    await run()

    expect(core.setFailed).not.toHaveBeenCalled()

    const gitMock = mockGit(['charts/a/values.schema.json'], 'charts/a/')

    await run()

    expect(gitMock.diff).toHaveBeenCalledWith(['--', 'values.schema.json'])
    expect(core.setFailed).toHaveBeenCalledWith(
      "'values.schema.json' has changed"
    )
  })

  it('should run in multiple directories', async () => {
    mockFiles({ 'charts/b/.schema.yaml': 'output: custom.json' })
    installMod.installPlugin.mockResolvedValue('/mocked/path')
    mockInputs({
      directories: 'charts/a, charts/b',
      'fail-on-diff': 'true',
      // Only used together with recursive
      'recursive-markers': 'Chart.yaml',
      hidden: 'true',
      exclude: 'tmp'
    })
    const gitMock = mockGit([
      'charts/a/values.schema.json',
      'charts/b/custom.json',
      'charts/b/values.schema.json',
      'charts/c/values.schema.json'
    ])

    await run()

    expect(exec.exec).toHaveBeenCalledWith('schema', ['charts/a', 'charts/b'])
    expect(gitMock.diff).toHaveBeenCalledWith([
      '--',
      'charts/a/values.schema.json',
      'charts/b/custom.json'
    ])
    expect(core.setFailed).toHaveBeenCalledWith(
      "'charts/a/values.schema.json', 'charts/b/custom.json' have changed"
    )
  })

  it('should push the schemas of all charts found recursively', async () => {
    mockFiles({
      'charts/a/Chart.yaml': '',
      'charts/b/Chart.yaml': '',
      'charts/b/.schema.yaml': 'output: ../../schemas/b.json',
      'charts/b/charts/sub/Chart.yaml': '',
      'charts/.hidden/Chart.yaml': '',
      'charts/tmp-1/Chart.yaml': '',
      'charts/docs/README.md': ''
    })
    installMod.installPlugin.mockResolvedValue('/mocked/path')
    mockInputs({
      directories: 'charts',
      recursive: 'true',
      'recursive-markers': 'Chart.yaml',
      exclude: 'node_modules,tmp-*',
      'git-push': 'true'
    })
    const gitMock = mockGit([
      'charts/a/values.schema.json',
      'charts/b/charts/sub/values.schema.json',
      'charts/.hidden/values.schema.json',
      'charts/tmp-1/values.schema.json',
      'charts/docs/values.schema.json',
      'schemas/b.json',
      'README.md'
    ])

    await run()

    expect(exec.exec).toHaveBeenCalledWith('schema', [
      '--recursive',
      '--recursive-markers=Chart.yaml',
      '--exclude=node_modules,tmp-*',
      'charts'
    ])
    expect(gitMock.add).toHaveBeenCalledWith([
      'charts/a/values.schema.json',
      'charts/b/charts/sub/values.schema.json',
      'schemas/b.json'
    ])
    expect(gitMock.push).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['tmp-*', ['tmp-1', 'tmp-', 'tmp-a']],
    ['*tmp', ['.tmp']],
    ['tmp-?', ['tmp-1', 'tmp-a']],
    ['tmp-[0-9]', ['tmp-1']],
    ['tmp-[^0-9]', ['tmp-a']],
    ['{a,b}', []],
    ['a.b', ['a.b']],
    ['a\\*', ['a*']]
  ] as [string, string[]][])(
    'should exclude like the plugin does: %s',
    async (exclude, excluded) => {
      const names = [
        'tmp-1',
        'tmp-',
        'tmp-a',
        'Tmp-1',
        '.tmp',
        'a',
        'a.b',
        'a*'
      ]
      const expected = names.filter((name) => !excluded.includes(name))
      mockFiles(
        Object.fromEntries(names.map((name) => [`${name}/Chart.yaml`, '']))
      )
      installMod.installPlugin.mockResolvedValue('/mocked/path')
      mockInputs({
        recursive: 'true',
        'recursive-markers': 'Chart.yaml',
        hidden: 'true',
        exclude,
        'git-push': 'true'
      })
      const gitMock = mockGit(names.map((name) => `${name}/values.schema.json`))

      await run()

      expect(gitMock.add).toHaveBeenCalledWith(
        expected.map((name) => `${name}/values.schema.json`)
      )
    }
  )

  it('should include hidden and unmarked directories when asked to', async () => {
    mockFiles({
      '.git/config': '',
      '.hidden/values.yaml': '',
      'docs/values.yaml': ''
    })
    installMod.installPlugin.mockResolvedValue('/mocked/path')
    mockInputs({ recursive: 'true', 'recursive-markers': '', hidden: 'true' })
    mockGit(['.hidden/values.schema.json', 'docs/values.schema.json'])

    await run()

    expect(exec.exec).toHaveBeenCalledWith('schema', [
      '--recursive',
      '--recursive-markers=',
      '--hidden',
      '.'
    ])
    expect(fsp.readdir).not.toHaveBeenCalledWith('.git', expect.anything())
    expect(core.info).toHaveBeenLastCalledWith(
      "'.hidden/values.schema.json', 'docs/values.schema.json' have changed, but no action was requested."
    )
  })

  it('should let git use the GIT_* and SSH_* variables of the workflow', async () => {
    const originalEnv = process.env
    process.env = {
      PATH: '/usr/bin',
      GIT_SSH_COMMAND: 'ssh -i key',
      SSH_ASKPASS: '/askpass'
    }
    installMod.installPlugin.mockResolvedValue('/mocked/path')
    mockGit([])

    await run()

    process.env = originalEnv
    expect(simpleGitModule.simpleGit).toHaveBeenCalledWith({
      allowEnvironment: ['GIT_SSH_COMMAND', 'SSH_ASKPASS']
    })
  })

  it('should cache the downloads of the plugin', async () => {
    installMod.installPlugin.mockResolvedValue('/mocked/path')
    actionsCache.isFeatureAvailable.mockReturnValue(true)
    const calls: string[] = []
    cacheMod.restoreDownloads.mockImplementation(async () => {
      calls.push('restore')
      return 'key'
    })
    exec.exec.mockImplementation(async () => calls.push('exec'))
    cacheMod.saveDownloads.mockImplementation(async () => {
      calls.push('save')
    })
    mockGit([])

    await run()

    expect(calls).toEqual(['restore', 'exec', 'save'])
    expect(cacheMod.restoreDownloads).toHaveBeenCalledWith('v3.0.0')
    expect(cacheMod.saveDownloads).toHaveBeenCalledWith('v3.0.0', 'key')
  })

  it.each([
    ['the cache input is false', 'false', true],
    ['the cache service is unavailable', 'true', false]
  ])('should not cache when %s', async (_, input, available) => {
    installMod.installPlugin.mockResolvedValue('/mocked/path')
    actionsCache.isFeatureAvailable.mockReturnValue(available)
    mockInputs({ cache: input })
    mockGit([])

    await run()

    expect(exec.exec).toHaveBeenCalledTimes(1)
    expect(cacheMod.restoreDownloads).not.toHaveBeenCalled()
    expect(cacheMod.saveDownloads).not.toHaveBeenCalled()
  })

  it('should not add cached path to PATH when already present', async () => {
    const originalPath = process.env.PATH
    const cachedPath = '/mocked/path/schema'
    const cachedPathDir = '/mocked/path'

    process.env.PATH = `${cachedPathDir}:/usr/bin:/bin`
    installMod.installPlugin.mockResolvedValue(cachedPath)

    await run()

    expect(core.addPath).not.toHaveBeenCalled()

    process.env.PATH = originalPath
  })

  it('should handle non-Error instance without setting failed', async () => {
    const nonError = 'This is not an Error instance'

    installMod.installPlugin.mockRejectedValue(nonError)

    await run()

    expect(core.setFailed).not.toHaveBeenCalled()
  })
})
