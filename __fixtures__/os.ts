import type * as os from 'os'
import { jest } from '@jest/globals'

export const type = jest.fn<typeof os.type>()
export const arch = jest.fn<typeof os.arch>()
export const homedir = jest.fn<typeof os.homedir>()
export const tmpdir = jest.fn<typeof os.tmpdir>()
