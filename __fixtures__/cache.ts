import type * as cache from '../src/cache.js'
import { jest } from '@jest/globals'

export const restoreDownloads = jest.fn<typeof cache.restoreDownloads>()
export const saveDownloads = jest.fn<typeof cache.saveDownloads>()
