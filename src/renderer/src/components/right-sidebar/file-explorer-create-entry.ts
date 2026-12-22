import { toast } from 'sonner'
import { useAppStore } from '@/store/index'
import { translate } from '@/i18n/i18n'
import { initialContentForNewFile } from '../../../../shared/editor/notebooks/new-ipynb-content'
import { detectLanguage } from '../../../../shared/editor-language/editor-language-detect'
import { getUtf8ByteLength } from '../../../../shared/text/utf8-byte-limits'
import { basename, dirname } from '@/lib/path'
import { extractIpcErrorMessage } from '@/lib/editor/file-operations/rename-file'
import {
  createRuntimePath,
  deleteRuntimePath
} from '@/runtime/files/mutations/runtime-file-mutation-client'
import {
  isMissingRuntimePathError,
  statRuntimePath
} from '@/runtime/files/metadata/runtime-file-metadata-client'
import { readRuntimeDirectory } from '@/runtime/files/reads/runtime-directory-read'
import { readWorktreeFileContent } from '@/runtime/files/reads/runtime-file-read-client'
import type { RuntimeFileOperationArgs } from '@/runtime/files/runtime-file-client-types'
import { runtimeTargetEnvironmentId } from '@/runtime/rpc/targets/runtime-client-target'
import {
  commitFileExplorerOp,
  getFileExplorerHistoryMark
} from './file-explorer/mutations/fileExplorerUndoRedo'
import { getFileExplorerDeletionEditors } from './file-explorer/mutations/file-explorer-deletion-editors'
import type { FileExplorerOperationOwner } from './file-explorer/tree/file-explorer-types'
import { captureFileExplorerOperationGuard } from './file-explorer/navigation/file-explorer-operation-owner'

type CreateExplorerEntryArgs = {
  worktreeId: string
  worktreePath: string
  /** Absolute path of the entry to create. */
  fullPath: string
  relativePath: string
  kind: 'file' | 'folder'
  operationOwner?: FileExplorerOperationOwner
  /** Re-lists the entry's folder after undo/redo replays and failures. */
  refreshDir: (dirPath: string) => Promise<void>
}

// Why: a new notebook holds a template, so a non-empty file may still be only what the create wrote.
async function holdsOnlyCreatedContent(
  context: RuntimeFileOperationArgs,
  path: string,
  size: number
): Promise<boolean> {
  if (size === 0) {
    return true
  }
  const initial = initialContentForNewFile(basename(path))
  if (size !== getUtf8ByteLength(initial)) {
    return false
  }
  const read = await readWorktreeFileContent(context, path)
  return !read.isBinary && read.content === initial
}

/** Undo of a create may remove only what the create made, never content added since. */
async function assertCreatedPathUnchanged(
  context: RuntimeFileOperationArgs,
  path: string,
  entryType: 'file' | 'directory'
): Promise<void> {
  let unchanged: boolean
  try {
    unchanged =
      entryType === 'directory'
        ? (await readRuntimeDirectory(context, path)).length === 0
        : await holdsOnlyCreatedContent(context, path, (await statRuntimePath(context, path)).size)
  } catch (error) {
    if (isMissingRuntimePathError(error)) {
      return
    }
    throw error
  }
  const state = useAppStore.getState()
  if (
    !unchanged ||
    (entryType === 'file' &&
      getFileExplorerDeletionEditors(state, state.openFiles, path, context).some(
        (file) => file.isDirty
      ))
  ) {
    throw new Error(
      translate(
        'components.toastFallbacks.undoCreateKeptContent',
        "'{{name}}' has content added after it was created, so Undo kept it.",
        { name: basename(path) }
      )
    )
  }
}

/**
 * Create a file or folder on disk with the explorer's undo/redo pair, opening
 * new files in the editor. Returns whether the disk operation succeeded.
 */
export async function createExplorerEntryOnDisk({
  worktreeId,
  worktreePath,
  fullPath,
  relativePath,
  kind,
  operationOwner,
  refreshDir
}: CreateExplorerEntryArgs): Promise<boolean> {
  const name = basename(fullPath)
  const parentDir = dirname(fullPath)
  const historyMark = getFileExplorerHistoryMark()
  try {
    const operationGuard = captureFileExplorerOperationGuard(worktreeId, operationOwner)
    const operationRoute = operationGuard.route
    const fileContext = {
      target: operationRoute.target,
      worktreeId,
      worktreePath,
      connectionId: operationRoute.connectionId,
      expectedExecutionHostId: operationRoute.expectedExecutionHostId,
      expectedSshTargetId: operationRoute.expectedSshTargetId,
      expectedSshConnectionGeneration: operationRoute.expectedSshConnectionGeneration
    }
    const currentContext = (): RuntimeFileOperationArgs => {
      const currentRoute = operationGuard.assertCurrent()
      return {
        ...fileContext,
        target: currentRoute.target,
        connectionId: currentRoute.connectionId
      }
    }
    operationGuard.assertCurrent()
    const entryType = kind === 'folder' ? 'directory' : 'file'
    await createRuntimePath(fileContext, fullPath, entryType)
    commitFileExplorerOp(historyMark, {
      undo: async () => {
        const context = currentContext()
        await assertCreatedPathUnchanged(context, fullPath, entryType)
        await deleteRuntimePath(context, fullPath, kind === 'folder')
        await refreshDir(parentDir)
      },
      redo: async () => {
        await createRuntimePath(currentContext(), fullPath, entryType)
        await refreshDir(parentDir)
      }
    })
    if (kind === 'file') {
      const runtimeEnvironmentId = runtimeTargetEnvironmentId(fileContext.target)
      void useAppStore.getState().openFile(
        {
          filePath: fullPath,
          relativePath,
          worktreeId,
          runtimeEnvironmentId: runtimeEnvironmentId ?? undefined,
          language: detectLanguage(name),
          mode: 'edit'
        },
        { suppressActiveRuntimeFallback: runtimeEnvironmentId === null }
      )
    }
    return true
  } catch (err) {
    toast.error(
      extractIpcErrorMessage(
        err,
        translate('components.toastFallbacks.fileCreateFailed', "Failed to create '{{name}}'.", {
          name
        })
      )
    )
    await refreshDir(parentDir)
    return false
  }
}
