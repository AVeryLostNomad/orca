import { useCallback } from 'react'
import {
  getRelativeAncestorDirs,
  toWorktreeRelativePath
} from './file-explorer-tree-relative-paths'
import type { FileExplorerDirLoads } from './use-file-explorer-dir-loads'

type CreateInFolder = (kind: 'file' | 'folder', parentAbsoluteDir: string) => void

/** Lists the folder and its ancestors before the name placeholder opens in it. */
export function useCreateInListedFolder({
  createInFolder,
  isDirLoaded,
  loadDirs,
  readOnly,
  worktreePath
}: {
  createInFolder: CreateInFolder
  isDirLoaded: (relativeDir: string) => boolean
  loadDirs: FileExplorerDirLoads['loadDirs']
  readOnly: boolean
  worktreePath: string | null
}): CreateInFolder {
  // Why: placeholder names must not collide with entries of a folder that was never listed.
  return useCallback(
    (kind: 'file' | 'folder', parentAbsoluteDir: string) => {
      if (readOnly) {
        return
      }
      const parentRelative = worktreePath
        ? toWorktreeRelativePath(parentAbsoluteDir, worktreePath)
        : ''
      const unloaded = parentRelative
        ? [...getRelativeAncestorDirs(parentRelative), parentRelative].filter(
            (dir) => !isDirLoaded(dir)
          )
        : []
      if (unloaded.length === 0) {
        createInFolder(kind, parentAbsoluteDir)
        return
      }
      void loadDirs(unloaded, { wakeWslDistro: true }).then(() =>
        createInFolder(kind, parentAbsoluteDir)
      )
    },
    [createInFolder, isDirLoaded, loadDirs, readOnly, worktreePath]
  )
}
