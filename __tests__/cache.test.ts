/**
 * Unit tests for caching the plugin's downloads, src/cache.ts
 *
 * The files are created in a real temporary directory. Only the platform and
 * the GitHub cache service are mocked.
 */
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest
} from '@jest/globals'
import * as fs from 'fs'
import { tmpdir } from 'os'
import * as path from 'path'
import * as actionsCache from '../__fixtures__/actions-cache.js'
import * as core from '../__fixtures__/core.js'
import * as os from '../__fixtures__/os.js'

jest.unstable_mockModule('@actions/cache', () => actionsCache)
jest.unstable_mockModule('@actions/core', () => core)
jest.unstable_mockModule('os', () => os)

const { getCacheDir, restoreDownloads, saveDownloads } =
  await import('../src/cache.js')

const originalEnv = process.env
let tempDir: string
let cacheDir: string

function writeSchema(name: string, content: string, date: string): void {
  const file = path.join(cacheDir, 'httploader', 'https', name)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, content)
  fs.utimesSync(file, new Date(date), new Date(date))
}

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(tmpdir(), 'schema-cache-'))
  cacheDir = path.join(tempDir, 'helm-values-schema-json')
  process.env = { XDG_CACHE_HOME: tempDir }
  os.type.mockReturnValue('Linux')
  os.homedir.mockReturnValue('/home/me')
  os.tmpdir.mockReturnValue('/tmp')
})

afterEach(() => {
  process.env = originalEnv
  fs.rmSync(tempDir, { recursive: true })
  jest.resetAllMocks()
})

describe('getCacheDir', () => {
  it.each([
    ['Linux', {}, '/home/me/.cache'],
    ['Linux', { XDG_CACHE_HOME: '/xdg' }, '/xdg'],
    ['Darwin', { XDG_CACHE_HOME: '/xdg' }, '/home/me/Library/Caches'],
    ['Windows_NT', { LOCALAPPDATA: '/appdata' }, '/appdata'],
    ['Windows_NT', {}, '/tmp']
  ])('should match the plugin on %s with %j', (type, env, expected) => {
    os.type.mockReturnValue(type)
    process.env = env

    expect(getCacheDir()).toBe(path.join(expected, 'helm-values-schema-json'))
  })
})

describe('restoreDownloads', () => {
  it('should restore the latest entry of the same version and platform', async () => {
    actionsCache.restoreCache.mockImplementation(async () => {
      writeSchema('a.json.cbor', 'a', '2026-01-02T03:04:05Z')
      return 'restored'
    })

    const key = await restoreDownloads('v3.0.1')

    const prefix = 'helm-values-schema-json-v3.0.1-Linux-'
    expect(actionsCache.restoreCache).toHaveBeenCalledWith([cacheDir], prefix, [
      prefix
    ])
    expect(key).toMatch(new RegExp(`^${prefix}2026-01-02-[0-9a-f]{16}$`))
  })

  it('should return undefined when nothing is cached', async () => {
    actionsCache.restoreCache.mockResolvedValue(undefined)

    await expect(restoreDownloads('v3.0.1')).resolves.toBeUndefined()
  })

  it('should keep the schemas that are already on disk', async () => {
    writeSchema('a.json.cbor', 'a', '2026-01-02T03:04:05Z')

    await expect(restoreDownloads('v3.0.1')).resolves.toBeDefined()
    expect(actionsCache.restoreCache).not.toHaveBeenCalled()
  })

  it('should only warn when restoring fails', async () => {
    actionsCache.restoreCache.mockRejectedValue(new Error('no network'))

    await expect(restoreDownloads('v3.0.1')).resolves.toBeUndefined()
    expect(core.warning).toHaveBeenCalledWith(
      'Unable to restore downloaded schemas: Error: no network'
    )
  })
})

describe('saveDownloads', () => {
  async function isSavedAfter(change: () => void): Promise<boolean> {
    writeSchema('a.json.cbor', 'a', '2026-01-02T03:00:00Z')
    const key = await restoreDownloads('v3.0.1')
    change()
    await saveDownloads('v3.0.1', key)
    return actionsCache.saveCache.mock.calls.length > 0
  }

  it('should save new downloads', async () => {
    const saved = await isSavedAfter(() =>
      writeSchema('b.json.cbor', 'b', '2026-01-02T04:00:00Z')
    )

    expect(saved).toBe(true)
    expect(actionsCache.saveCache).toHaveBeenCalledWith(
      [cacheDir],
      expect.stringMatching(
        /^helm-values-schema-json-v3\.0\.1-Linux-2026-01-02/
      )
    )
  })

  it('should save a schema with a different size', async () => {
    const saved = await isSavedAfter(() =>
      writeSchema('a.json.cbor', 'changed', '2026-01-02T04:00:00Z')
    )
    expect(saved).toBe(true)
  })

  it('should save a schema that was revalidated on a later day', async () => {
    const saved = await isSavedAfter(() =>
      writeSchema('a.json.cbor', 'b', '2026-01-03T03:00:00Z')
    )
    expect(saved).toBe(true)
  })

  it('should not save a schema that was revalidated on the same day', async () => {
    const saved = await isSavedAfter(() =>
      writeSchema('a.json.cbor', 'b', '2026-01-02T04:00:00Z')
    )
    expect(saved).toBe(false)
  })

  it('should not save when nothing was downloaded', async () => {
    await saveDownloads('v3.0.1', undefined)

    expect(actionsCache.saveCache).not.toHaveBeenCalled()
  })

  it('should only warn when saving fails', async () => {
    writeSchema('a.json.cbor', 'a', '2026-01-02T03:04:05Z')
    actionsCache.saveCache.mockRejectedValue(new Error('no network'))

    await saveDownloads('v3.0.1', undefined)

    expect(core.warning).toHaveBeenCalledWith(
      'Unable to save downloaded schemas: Error: no network'
    )
  })
})
