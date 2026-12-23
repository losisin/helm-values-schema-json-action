import type { SimpleGit, SimpleGitOptions } from 'simple-git'
import { jest } from '@jest/globals'

export const simpleGit =
  jest.fn<(options?: Partial<SimpleGitOptions>) => SimpleGit>()
