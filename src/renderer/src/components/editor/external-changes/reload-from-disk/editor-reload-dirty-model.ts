import { useAppStore } from '@/store/index'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import type { WorkingDocument } from '@/store/slices/editor/working-document'
import { openFileIdsOfWorkingDocument } from '@/store/slices/editor/working-document-state'
import { getDiskBaselineSignature } from '../../../../../../shared/file-write/disk-baseline-signature'
import { ORCA_EDITOR_EXTERNAL_FILE_CHANGE_EVENT } from '../../autosave/editor-autosave'
import { markWorkingDocumentChangedOnDisk } from '../editor-changed-on-disk-mark'
import { noteEditorConflictReport } from '../editor-conflict-report-count'
import { joinPath } from '@/lib/path'
import { isRuntimePathAbsolute } from '../../../../../../shared/file-access/cross-platform-path'
import { getRecentSelfWrite } from '../editor-self-write-registry'
import type { EditorReloadOutcome } from './editor-reload-tab-state'

// A dirty document is never reloaded: a differing disk raises the conflict banner instead.

// Every external-change notification for a file counts as a report for it; a conflict may only be
// cleared by a read that no report for its file overtook. Marks and refused saves count in the same tally.
if (typeof window !== 'undefined') {
  window.addEventListener(ORCA_EDITOR_EXTERNAL_FILE_CHANGE_EVENT, (event) => {
    const detail: unknown = event instanceof CustomEvent ? event.detail : undefined
    noteEditorConflictReport(externalChangePath(detail))
  })
}

function externalChangePath(detail: unknown): string | undefined {
  if (
    typeof detail !== 'object' ||
    detail === null ||
    !('worktreePath' in detail) ||
    !('relativePath' in detail) ||
    typeof detail.worktreePath !== 'string' ||
    typeof detail.relativePath !== 'string' ||
    !detail.worktreePath
  ) {
    return undefined
  }
  return isRuntimePathAbsolute(detail.relativePath)
    ? detail.relativePath
    : joinPath(detail.worktreePath, detail.relativePath)
}

/** The banner renders in the document's own tab, never in a preview of it. */
function conflictOutcome(document: WorkingDocument, shownTab: OpenFile): EditorReloadOutcome {
  if (shownTab.mode !== 'markdown-preview') {
    return { kind: 'conflict-shown' }
  }
  const state = useAppStore.getState()
  const documentFileIds = new Set(openFileIdsOfWorkingDocument(state, document.id))
  const sourceTab = state.openFiles.find(
    (file) => file.mode !== 'markdown-preview' && documentFileIds.has(file.id)
  )
  return sourceTab ? { kind: 'conflict-elsewhere', sourceTab } : { kind: 'conflict-shown' }
}

export function reconcileDirtyDocumentWithDisk(
  document: WorkingDocument,
  shownTab: OpenFile,
  disk: { content: string; isBinary: boolean },
  /** Only a conflict raised before the read, with no change reported since, can be cleared by it. */
  conflictPredatesRead: boolean
): EditorReloadOutcome {
  const baseline = document.lastKnownDiskSignature
  if (disk.isBinary || baseline === undefined || document.content === undefined) {
    return { kind: 'cannot-check-dirty' }
  }
  // Our own save is landing: the disk holds the user's text, not someone else's.
  if (getRecentSelfWrite(document.id)?.content === disk.content) {
    return { kind: 'unchanged' }
  }
  const state = useAppStore.getState()
  if (getDiskBaselineSignature(disk.content) !== baseline) {
    markWorkingDocumentChangedOnDisk(state, document, { origin: 'live' })
    return conflictOutcome(document, shownTab)
  }
  if (document.externalMutation !== 'changed') {
    return { kind: 'unchanged' }
  }
  if (!conflictPredatesRead) {
    // A write was reported while this read was in flight; these bytes may predate it.
    return conflictOutcome(document, shownTab)
  }
  // The disk is back at the version the edits were typed over, so there is no conflict left.
  state.setWorkingDocumentExternalState(document.id, { externalMutation: undefined })
  return { kind: 'unchanged' }
}
