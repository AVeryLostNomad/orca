import { useAppStore } from '@/store/index'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import type { WorkingDocument } from '@/store/slices/editor/working-document'
import {
  getWorkingDocumentForFile,
  type WorkingDocumentViewState
} from '@/store/slices/editor/working-document-state'
import { isSameEditorFileOperationIdentity } from '@/lib/editor/file-operations/editor-file-operation-owner'
import { basename } from '@/lib/path'
import { parentDirForWatchPath } from '@/components/right-sidebar/file-explorer/watching/file-explorer-watch-path'
import { notifyEditorExternalFileChange } from '../../autosave/editor-autosave'

// Tab identity and routing helpers shared by the reload entry point and its dirty-document path.

/** What the user sees as the result; the caller turns it into a toast, a status message or nothing. */
export type EditorReloadOutcome =
  | { kind: 'reloaded' }
  /** The file is gone; the reload turns the tab into its deleted state. */
  | { kind: 'deleted' }
  | { kind: 'unchanged' }
  | { kind: 'conflict-shown' }
  | { kind: 'conflict-elsewhere'; sourceTab: OpenFile }
  | { kind: 'cannot-check-dirty' }
  | { kind: 'read-failed'; error: unknown }
  | { kind: 'skipped' }

export type EditorReloadDeps = {
  /** The panel's explicit reload, used for a tab that is showing a load error (its own Retry). */
  retryFailedLoad?: (file: OpenFile) => void
  /** The silent paused-root check: only compare-and-reload text with a baseline; never re-read anything else. */
  background?: boolean
  /** True once a newer explicit reload of this file started; this run's read is then stale. */
  isSuperseded?: () => boolean
}

/** The document a tab shows; a preview shows its source tab's, which decides dirtiness, baseline and banner. */
export function reloadDocumentOf(
  state: WorkingDocumentViewState,
  file: OpenFile
): WorkingDocument | undefined {
  const sourceId = file.mode === 'markdown-preview' ? file.markdownPreviewSourceFileId : undefined
  return (
    (sourceId ? getWorkingDocumentForFile(state, sourceId) : undefined) ??
    getWorkingDocumentForFile(state, file.id)
  )
}

export function isEditorReloadEligible(state: WorkingDocumentViewState, file: OpenFile): boolean {
  if ((file.mode !== 'edit' && file.mode !== 'markdown-preview') || file.isUntitled) {
    return false
  }
  const document = reloadDocumentOf(state, file)
  return (
    document?.externalMutation !== 'deleted' &&
    document?.externalMutation !== 'renamed' &&
    !document?.pendingOwnerMigration
  )
}

/** Reload every same-owner view of this path exactly as a single-file watcher event would. */
export function reloadEditorFileThroughWatcherPath(file: OpenFile): void {
  notifyEditorExternalFileChange({
    worktreeId: file.worktreeId,
    worktreePath: parentDirForWatchPath(file.filePath),
    relativePath: basename(file.filePath),
    runtimeEnvironmentId: file.runtimeEnvironmentId?.trim() || null,
    documentPath: file.filePath
  })
}

/** The tab while it still names the same file on the same host as when the read started. */
export function stillSameTab(before: OpenFile): OpenFile | null {
  const state = useAppStore.getState()
  const live = state.openFiles.find((file) => file.id === before.id)
  // A tab that became deleted, renamed or re-owned during the read keeps that state.
  return live &&
    isSameEditorFileOperationIdentity(before, live) &&
    isEditorReloadEligible(state, live)
    ? live
    : null
}
