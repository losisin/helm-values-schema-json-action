import type { Dirent } from 'fs'
import { jest } from '@jest/globals'

/** main.ts calls `readFile(path, 'utf8')` → `string` */
export const readFile =
  jest.fn<(path: string, encoding: string) => Promise<string>>()
/** main.ts calls `readdir(path, { withFileTypes: true })` → `Dirent[]` */
export const readdir =
  jest.fn<(path: string, options: object) => Promise<Dirent[]>>()
