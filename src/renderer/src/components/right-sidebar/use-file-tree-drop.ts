import { useCallback } from 'react'
import type { FileTreeDropResult } from '@pierre/trees'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { extractIpcErrorMessage } from '@/lib/editor/file-operations/rename-file'
import { executeOpenEditorPathMove } from '@/lib/editor/file-operations/execute-open-editor-path-move'
import {
  commitFileExplorerOp,
  getFileExplorerHistoryMark
} from './file-explorer/mutations/fileExplorerUndoRedo'
import { captureFileExplorerOperationGuard } from './file-explorer/navigation/file-explorer-operation-owner'
import {
  normalizeTreeRelativePath,
  toWorktreeRelativePath,
  treePathBasename,
  treePathToAbsolute
} from './file-explorer-tree-relative-paths'
import type { FileExplorerTreeFileMutation } from './file-explorer-tree-watch-mutations'
import type { FileExplorerOperationOwner } from './file-explorer/tree/file-explorer-types'
import type { FileTreeModelLike } from './file-tree-model-like'

type UseFileTreeDropParams = {
  model: FileTreeModelLike | null
  activeWorktreeId: string | null
  worktreePath: string | null
  /** Directory tree paths are relative to (the worktree, or its display scope). */
  treeRootPath: string | null
  operationOwner: FileExplorerOperationOwner | undefined
  refreshFileList: () => void
  applyExternalFileMutations: (mutations: readonly FileExplorerTreeFileMutation[]) => void
}

/**
 * Moves dropped rows on disk after the tree model applied them visually,
 * reverting the model (and toasting) when a disk move fails.
 */
export function useFileTreeDrop({
  model,
  activeWorktreeId,
  worktreePath,
  treeRootPath,
  operationOwner,
  refreshFileList,
  applyExternalFileMutations
}: UseFileTreeDropParams): (event: FileTreeDropResult) => void {
  return useCallback(
    (event: FileTreeDropResult) => {
      if (!model || !activeWorktreeId || !worktreePath || !treeRootPath) {
        return
      }
      const destinationRelativeDir = event.target.directoryPath
        ? normalizeTreeRelativePath(event.target.directoryPath)
        : ''
      void (async () => {
        for (const draggedPath of event.draggedPaths) {
          const fromRelative = normalizeTreeRelativePath(draggedPath)
          const name = treePathBasename(fromRelative)
          const toRelative = destinationRelativeDir ? `${destinationRelativeDir}/${name}` : name
          // Why: the model moved the row already, so directory-ness reads from the destination.
          const isDirectory =
            draggedPath.endsWith('/') || Boolean(model.getItem(toRelative)?.isDirectory())
          if (fromRelative === toRelative) {
            continue
          }
          const fromPath = treePathToAbsolute(treeRootPath, fromRelative)
          const toPath = treePathToAbsolute(treeRootPath, toRelative)
          const historyMark = getFileExplorerHistoryMark()
          try {
            const operationGuard = captureFileExplorerOperationGuard(
              activeWorktreeId,
              operationOwner
            )
            const operationRoute = operationGuard.route
            const fileContext = {
              target: operationRoute.target,
              worktreeId: activeWorktreeId,
              worktreePath,
              connectionId: operationRoute.connectionId,
              expectedExecutionHostId: operationRoute.expectedExecutionHostId,
              expectedSshTargetId: operationRoute.expectedSshTargetId,
              expectedSshConnectionGeneration: operationRoute.expectedSshConnectionGeneration
            }
            operationGuard.assertCurrent()
            await executeOpenEditorPathMove({
              context: fileContext,
              fromPath,
              toPath,
              worktreeId: activeWorktreeId,
              worktreePath
            })
            commitFileExplorerOp(historyMark, {
              undo: async () => {
                operationGuard.assertCurrent()
                await executeOpenEditorPathMove({
                  context: fileContext,
                  fromPath: toPath,
                  toPath: fromPath,
                  worktreeId: activeWorktreeId,
                  worktreePath
                })
                refreshFileList()
              },
              redo: async () => {
                operationGuard.assertCurrent()
                await executeOpenEditorPathMove({
                  context: fileContext,
                  fromPath,
                  toPath,
                  worktreeId: activeWorktreeId,
                  worktreePath
                })
                refreshFileList()
              }
            })
            // Why: the model already moved the row on drop; only the flat cache
            // needs the move so the next reset agrees with disk.
            applyExternalFileMutations([
              {
                kind: 'rename',
                fromRelativePath: toWorktreeRelativePath(fromPath, worktreePath),
                toRelativePath: toWorktreeRelativePath(toPath, worktreePath),
                isDirectory
              }
            ])
          } catch (err) {
            toast.error(
              extractIpcErrorMessage(
                err,
                translate(
                  'components.toastFallbacks.fileMoveFailed',
                  "Failed to move '{{name}}'.",
                  {
                    name
                  }
                )
              )
            )
            // Why: revert the visual move the library applied before the drop callback.
            try {
              model.move(
                isDirectory ? `${toRelative}/` : toRelative,
                isDirectory ? `${fromRelative}/` : fromRelative
              )
            } catch {
              refreshFileList()
            }
          }
        }
      })()
    },
    [
      activeWorktreeId,
      applyExternalFileMutations,
      model,
      operationOwner,
      refreshFileList,
      treeRootPath,
      worktreePath
    ]
  )
}
