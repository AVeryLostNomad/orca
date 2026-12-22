import { toast } from 'sonner'
import { useAppStore } from '@/store'
import { statRuntimePath } from '@/runtime/files/metadata/runtime-file-metadata-client'
import { isDefinitiveAbsence } from '../../../shared/errors/definitive-filesystem-absence'
import { detectLanguage } from '../../../shared/editor-language/editor-language-detect'
import type { ExecutionHostId } from '../../../shared/execution-host/execution-host'
import { joinPath } from './path'
import { getEditorFileOperationContext } from './editor/file-operations/editor-file-operation-owner'
import {
  assertEditorFileOperationCurrent,
  captureEditorFileOperationProvenance
} from './editor/file-operations/editor-file-operation-provenance'

export async function openReviewWorkingFile({
  worktreeId,
  worktreePath,
  relativePath,
  targetGroupId,
  preview = false,
  placementWorkspaceId,
  executionHostId
}: {
  worktreeId: string
  worktreePath: string
  relativePath: string
  targetGroupId?: string
  preview?: boolean
  /** Workspace whose tabs receive the file when a folder workspace shows a member repo. */
  placementWorkspaceId?: string
  executionHostId?: ExecutionHostId
}): Promise<string | null> {
  const state = useAppStore.getState()
  const filePath = joinPath(worktreePath, relativePath)
  try {
    const operationProvenance = captureEditorFileOperationProvenance(
      state,
      worktreeId,
      undefined,
      false,
      executionHostId
    )
    const context = getEditorFileOperationContext(
      state,
      { worktreeId, operationProvenance },
      worktreePath
    )
    const conflict = state.gitStatusByWorktree[worktreeId]?.find(
      (entry) => entry.path === relativePath && entry.conflictKind && entry.conflictStatus
    )
    if (conflict?.conflictKind && conflict.conflictStatus) {
      if (conflict.conflictStatus === 'unresolved') {
        state.trackConflictPath(worktreeId, relativePath, conflict.conflictKind)
      }
      state.openConflictFile(worktreeId, worktreePath, conflict, detectLanguage(relativePath), {
        targetGroupId,
        preview,
        placementWorkspaceId,
        executionHostId
      })
      return null
    }
    try {
      if ((await statRuntimePath(context, filePath)).isDirectory) {
        return null
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      // Electron drops errno fields but preserves the leading errno behind its IPC wrapper.
      const code =
        /^(?:(?:Error invoking remote method '[^']+':|Error:)\s*)*(E[A-Z]+)(?=:|\s|$)/.exec(
          message
        )?.[1]
      if (isDefinitiveAbsence(error) || isDefinitiveAbsence({ code })) {
        return null
      }
      // The normal loader owns permission/host errors; never turn them into absence.
    }
    const current = useAppStore.getState()
    const owner = assertEditorFileOperationCurrent(current, worktreeId, operationProvenance)
    const fileId = await current.openFile(
      {
        worktreeId,
        filePath,
        relativePath,
        runtimeEnvironmentId: owner.runtimeEnvironmentId ?? undefined,
        operationProvenance,
        language: detectLanguage(relativePath),
        mode: 'edit'
      },
      {
        targetGroupId,
        preview,
        focusEditor: true,
        suppressActiveRuntimeFallback: true,
        placementWorkspaceId,
        executionHostId
      }
    )
    if (!fileId) {
      return null
    }
    current.setEditorViewMode(fileId, 'edit')
    return fileId
  } catch (error) {
    toast.error(String(error))
    return null
  }
}
