import { useCallback } from 'react'
import type { FileTreeRenameEvent } from '@pierre/trees'
import { renamedFileName } from '../../../../shared/file-names/renamed-file-name'
import { renameFileOnDisk } from '@/lib/editor/file-operations/rename-file'
import {
  toWorktreeRelativePath,
  treePathBasename,
  treePathToAbsolute
} from './file-explorer-tree-relative-paths'
import type { FileExplorerTreeFileMutation } from './file-explorer-tree-watch-mutations'
import type { FileExplorerOperationOwner } from './file-explorer/tree/file-explorer-types'

type UseFileTreeRenameParams = {
  activeWorktreeId: string | null
  worktreePath: string | null
  /** Directory tree paths are relative to (the worktree, or its display scope). */
  treeRootPath: string | null
  operationOwner: FileExplorerOperationOwner | undefined
  refreshFileList: () => void
  applyExternalFileMutations: (mutations: readonly FileExplorerTreeFileMutation[]) => void
  /** Returns true when the commit belonged to a create placeholder. */
  handleCreateCommit: (event: FileTreeRenameEvent) => boolean
}

/** Runs the existing rename runtime flow when the tree's inline rename commits. */
export function useFileTreeRename({
  activeWorktreeId,
  worktreePath,
  treeRootPath,
  operationOwner,
  refreshFileList,
  applyExternalFileMutations,
  handleCreateCommit
}: UseFileTreeRenameParams): (event: FileTreeRenameEvent) => void {
  return useCallback(
    (event: FileTreeRenameEvent) => {
      if (handleCreateCommit(event) || !activeWorktreeId || !worktreePath || !treeRootPath) {
        return
      }
      const oldPath = treePathToAbsolute(treeRootPath, event.sourcePath)
      const newName = renamedFileName(
        treePathBasename(event.destinationPath),
        treePathBasename(event.sourcePath)
      )
      if (!newName) {
        refreshFileList()
        return
      }
      const fromRelativePath = toWorktreeRelativePath(oldPath, worktreePath)
      const parentRelative = fromRelativePath.slice(0, fromRelativePath.lastIndexOf('/') + 1)
      void (async () => {
        let committed = false
        await renameFileOnDisk({
          oldPath,
          newName,
          worktreeId: activeWorktreeId,
          worktreePath,
          operationOwner,
          // Undo and redo re-list; the rename itself records its move first, below.
          refreshDir: async () => {
            if (committed) {
              refreshFileList()
            }
          }
        })
        committed = true
        // Why: record the rename in the flat cache immediately (the model has
        // already moved the row), then resync so a failed disk rename restores.
        applyExternalFileMutations([
          {
            kind: 'rename',
            fromRelativePath,
            toRelativePath: `${parentRelative}${newName}`,
            isDirectory: event.isFolder
          }
        ])
        refreshFileList()
      })()
    },
    [
      activeWorktreeId,
      applyExternalFileMutations,
      handleCreateCommit,
      operationOwner,
      refreshFileList,
      treeRootPath,
      worktreePath
    ]
  )
}
