import * as os from 'os'
import * as path from 'path'
import * as fs from 'fs/promises'
import { createHash } from 'crypto'
import * as cache from '@actions/cache'
import * as core from '@actions/core'

/**
 * Returns the directory where the plugin stores the schemas that it downloads.
 * The plugin uses Go's `os.UserCacheDir`, which is different on each platform.
 */
export function getCacheDir(): string {
  let userCacheDir: string
  switch (os.type()) {
    case 'Windows_NT':
      userCacheDir = process.env['LOCALAPPDATA'] || os.tmpdir()
      break
    case 'Darwin':
      userCacheDir = path.join(os.homedir(), 'Library', 'Caches')
      break
    default:
      userCacheDir =
        process.env['XDG_CACHE_HOME'] || path.join(os.homedir(), '.cache')
  }
  return path.join(userCacheDir, 'helm-values-schema-json')
}

function getKeyPrefix(version: string): string {
  return `helm-values-schema-json-${version}-${os.type()}-`
}

/**
 * Returns the cache key for the schemas that are currently on disk, or
 * undefined when there are none.
 *
 * The plugin rewrites a file each time it revalidates an expired schema, so a
 * hash of the contents would need a new cache entry on almost every run. The
 * date of the newest file limits that to one entry per day.
 */
async function getCacheKey(
  dir: string,
  version: string
): Promise<string | undefined> {
  const entries = await fs
    .readdir(dir, { recursive: true, withFileTypes: true })
    .catch(() => [])
  const files = await Promise.all(
    entries
      .filter((entry) => entry.isFile())
      .map(async (entry) => {
        const file = path.join(entry.parentPath, entry.name)
        const { size, mtimeMs } = await fs.stat(file)
        return { id: `${path.relative(dir, file)}:${size}`, mtimeMs }
      })
  )
  if (files.length === 0) {
    return undefined
  }

  const newest = Math.max(...files.map((file) => file.mtimeMs))
  const date = new Date(newest).toISOString().slice(0, 10)
  const ids = files.map((file) => file.id).sort()
  const hash = createHash('sha256').update(ids.join('\n')).digest('hex')
  return `${getKeyPrefix(version)}${date}-${hash.slice(0, 16)}`
}

/**
 * Restores the schemas that the plugin downloaded in earlier workflow runs.
 * @returns The key of the schemas on disk, to pass to `saveDownloads`.
 */
export async function restoreDownloads(
  version: string
): Promise<string | undefined> {
  try {
    const dir = getCacheDir()
    const existingKey = await getCacheKey(dir, version)
    if (existingKey) {
      // Left by an earlier step or by an earlier job on a self-hosted runner
      return existingKey
    }

    const prefix = getKeyPrefix(version)
    await cache.restoreCache([dir], prefix, [prefix])
    return await getCacheKey(dir, version)
  } catch (error) {
    core.warning(`Unable to restore downloaded schemas: ${error}`)
    return undefined
  }
}

/** Saves the downloaded schemas if they changed since `restoreDownloads`. */
export async function saveDownloads(
  version: string,
  restoredKey: string | undefined
): Promise<void> {
  try {
    const dir = getCacheDir()
    const key = await getCacheKey(dir, version)
    if (key && key !== restoredKey) {
      await cache.saveCache([dir], key)
    }
  } catch (error) {
    core.warning(`Unable to save downloaded schemas: ${error}`)
  }
}
