import type { Dirent } from 'fs'
import type * as fsp from 'fs/promises'
import { jest } from '@jest/globals'

export const readFile = jest.fn<typeof fsp.readFile>()
/** main.ts calls `readdir(path, { withFileTypes: true })` → `Dirent[]` */
export const readdir = jest.fn<(path: string) => Promise<Dirent[]>>()
