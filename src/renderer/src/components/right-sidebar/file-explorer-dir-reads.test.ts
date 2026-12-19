import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DirEntry } from '../../../../shared/filesystem-entry-types'

const mocks = vi.hoisted(() => ({ readUserOpenedDirectory: vi.fn() }))

vi.mock('@/lib/user-opened-local-path', () => ({
  readUserOpenedDirectory: mocks.readUserOpenedDirectory
}))
vi.mock('@/runtime/runtime-git-status-client', () => ({ getRuntimeGitIgnoredPaths: vi.fn() }))
vi.mock('./file-explorer-operation-owner', () => ({
  getFileExplorerOperationRoute: () => ({ target: { kind: 'local' } })
}))

import {
  createFileExplorerDirReader,
  readFileExplorerDirs,
  type FileExplorerDirReader
} from './file-explorer-dir-reads'
import { getFileExplorerFolderLinks } from './file-explorer-folder-links'

let worktreeId = ''
let testRun = 0

function makeReader(): FileExplorerDirReader {
  const read = createFileExplorerDirReader(worktreeId, '/repo', { kind: 'local' })
  if (!read) {
    throw new Error('local route expected')
  }
  return read
}

const OUTSIDE = 'Access denied: path resolves outside allowed directories.'
const entry = (name: string, isDirectory: boolean, isSymlink = false): DirEntry => ({
  name,
  isDirectory,
  isSymlink
})

/** Main's answers for /repo with `linked -> /elsewhere` (listed as a file, as with followSymlinks off). */
const tree: Record<string, DirEntry[]> = {
  '/repo': [entry('linked', false, true), entry('src', true)],
  '/repo/linked': [entry('guides', true), entry('notes.md', false)],
  '/repo/linked/guides': [entry('intro.md', false)]
}

beforeEach(() => {
  // Why: folder-link knowledge is per worktree, so each test lists a fresh one.
  worktreeId = `wt-${++testRun}`
  mocks.readUserOpenedDirectory.mockReset()
  mocks.readUserOpenedDirectory.mockImplementation(
    async (_context: unknown, dirPath: string, options: { followProjectFolderLink?: boolean }) => {
      const throughLink = dirPath.startsWith('/repo/linked')
      if (throughLink && !options.followProjectFolderLink) {
        throw new Error(OUTSIDE)
      }
      return { entries: tree[dirPath], escapesWorktree: throughLink }
    }
  )
})

describe('readFileExplorerDirs through folder links', () => {
  it('lists restored folders under a link read alongside the parent that names it', async () => {
    const links = getFileExplorerFolderLinks(worktreeId, '/repo')
    const read = makeReader()

    const { listings, failures } = await readFileExplorerDirs(read, ['', 'linked', 'linked/guides'])

    expect(failures.size).toBe(0)
    expect(listings.get('linked/guides')).toEqual(tree['/repo/linked/guides'])
    expect([...links.outsideDirs].sort()).toEqual(['linked', 'linked/guides'])
  })

  it('never follows a folder no listing showed as a link', async () => {
    const read = makeReader()

    const { failures } = await readFileExplorerDirs(read, ['linked'])

    expect(String(failures.get('linked'))).toContain(OUTSIDE)
    expect(mocks.readUserOpenedDirectory).toHaveBeenCalledTimes(1)
  })

  it('keeps an opened link a folder when its parent is listed again', async () => {
    const links = getFileExplorerFolderLinks(worktreeId, '/repo')
    links.openedLinks.add('linked')
    const read = makeReader()

    const { listings } = await readFileExplorerDirs(read, [''])

    expect(listings.get('')?.find((child) => child.name === 'linked')?.isDirectory).toBe(true)
  })
})
