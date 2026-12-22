import { clearPendingFrameDrawnFollow } from '@/runtime/web-session-tabs-sync/frame-drawn/frame-drawn-follow-intent'
import type { EditorGet, EditorSet } from '../types/editor-set-get'
import type { EditorSlice } from '../types/editor-slice'
import { openFileIndex } from '../tabs/workspace-editor-files'
import { sendLayoutApply } from '@/runtime/workspace-layout/commands/layout-apply-send'
import { captureEditorFileOperationProvenance } from '@/lib/editor/file-operations/editor-file-operation-provenance'
import { isSameEditorFileOperationIdentity } from '@/lib/editor/file-operations/editor-file-operation-owner'

export function createOpenFileMutations(
  set: EditorSet,
  get: EditorGet
): Pick<
  EditorSlice,
  | 'setActiveFile'
  | 'acquireEditorFileOperationProvenance'
  | 'setTerminalArtifactGrant'
  | 'clearUntitled'
> {
  return {
    acquireEditorFileOperationProvenance: (file, selected) => {
      let captured: ReturnType<EditorSlice['acquireEditorFileOperationProvenance']> | undefined
      set((state) => {
        const live = state.openFiles.find((candidate) => candidate.id === file.id)
        if (!live || !isSameEditorFileOperationIdentity(file, live)) {
          throw new Error(
            "Couldn't verify which host owns this file. Reopen the file after the connection settles."
          )
        }
        const provenance =
          live.operationProvenance ??
          selected ??
          captureEditorFileOperationProvenance(
            state,
            live.worktreeId,
            live.runtimeEnvironmentId,
            live.runtimeEnvironmentId !== undefined
          )
        const accepted = { ...live, operationProvenance: provenance }
        captured = accepted
        return live.operationProvenance
          ? state
          : {
              openFiles: state.openFiles.map((candidate) =>
                candidate === live ? accepted : candidate
              )
            }
      })
      if (!captured) {
        throw new Error('File owner is unavailable.')
      }
      return captured
    },
    setActiveFile: (fileId, targetWorktreeId) => {
      // The id index is shared with tab rendering, so activation never walks every open file.
      const file = openFileIndex(get().openFiles).get(fileId)
      if (!file) {
        return
      }
      set((s) => {
        const worktreeId = file.worktreeId
        // Floating/background activation stays workspace-local or violates agent-auto-ack’s global-selection invariant.
        const scopeWorktreeId = targetWorktreeId ?? worktreeId ?? s.activeWorktreeId
        return {
          ...(scopeWorktreeId === s.activeWorktreeId ? { activeFileId: fileId } : {}),
          activeFileIdByWorktree: scopeWorktreeId
            ? { ...s.activeFileIdByWorktree, [scopeWorktreeId]: fileId }
            : s.activeFileIdByWorktree
        }
      })
      const state = get()
      const worktreeId = targetWorktreeId ?? file.worktreeId ?? state.activeWorktreeId
      if (!worktreeId) {
        return
      }
      clearPendingFrameDrawnFollow(worktreeId)
      const groupId =
        state.activeGroupIdByWorktree?.[worktreeId] ?? state.groupsByWorktree?.[worktreeId]?.[0]?.id
      if (!groupId) {
        return
      }
      const item =
        state.findTabForEntityInGroup?.(worktreeId, groupId, fileId, 'editor') ??
        state.findTabForEntityInGroup?.(worktreeId, groupId, fileId, 'diff') ??
        state.findTabForEntityInGroup?.(worktreeId, groupId, fileId, 'conflict-review')
      if (item) {
        state.activateTab?.(item.id, { worktreeId })
      }
    },

    // Why: never touches readOnly, which also guards transcripts and keeps dirty drafts out of sessions.
    setTerminalArtifactGrant: (fileId, grantId) =>
      set((s) => ({
        openFiles: s.openFiles.map((f) =>
          f.id === fileId && f.terminalArtifactGrantId !== grantId
            ? { ...f, terminalArtifactGrantId: grantId }
            : f
        )
      })),

    clearUntitled: (fileId) => {
      const target = get().openFiles.find((f) => f.id === fileId)
      set((s) => ({
        openFiles: s.openFiles.map((f) =>
          f.id === fileId
            ? {
                ...f,
                isUntitled: undefined,
                deleteUntouchedOnClose: undefined
              }
            : f
        )
      }))
      // Teach main's layout model that Keep name cleared untitled status.
      if (target?.isUntitled === true) {
        const keep = (): void => {}
        sendLayoutApply(
          get(),
          target.worktreeId,
          { type: 'clearEditorFileUntitled', fileId },
          { apply: keep, asToday: keep }
        )
      }
    }
  }
}
