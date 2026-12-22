import {
  getEditorExternalFileChangeGeneration,
  getExternalChangeExecutionHostId,
  getWorkingDocumentsForExternalFileChange,
  type EditorPathMutationTarget
} from '../autosave/editor-autosave'
import type { AppStoreApi, EditorSaveQueue } from '../save/queue/editor-save-queue-contract'
import type { AppState } from '@/store/types'
import type { WorkingDocumentId } from '@/store/slices/editor/working-document'
import { markWorkingDocumentChangedOnDisk } from './editor-changed-on-disk-mark'
import { hasRecentSelfWrite } from './editor-self-write-registry'
import { createEditorWatcherReloadCoalescer } from './editor-watcher-reload-coalescer'
import { loadWorkingDocument } from '../working-document-loader'

type EditorExternalChangeDocumentResetOptions = {
  store: AppStoreApi
  clearAutoSaveTimer: EditorSaveQueue['clearAutoSaveTimer']
  bumpSaveGeneration: EditorSaveQueue['bumpSaveGeneration']
}

function matchingDocumentIds(
  state: AppState,
  target: EditorPathMutationTarget
): WorkingDocumentId[] {
  return getWorkingDocumentsForExternalFileChange(
    state.workingDocuments,
    target,
    getExternalChangeExecutionHostId(state, target.worktreeId)
  ).map((document) => document.id)
}

export function createEditorExternalChangeDocumentReset({
  store,
  clearAutoSaveTimer,
  bumpSaveGeneration
}: EditorExternalChangeDocumentResetOptions): (event: Event) => void {
  const reloads = createEditorWatcherReloadCoalescer()
  return (event: Event): void => {
    const target = (event as CustomEvent<EditorPathMutationTarget>).detail
    if (!target) {
      return
    }
    const state = store.getState()
    const externalEventGeneration = getEditorExternalFileChangeGeneration(event)
    for (const documentId of matchingDocumentIds(state, target)) {
      const document = state.workingDocuments[documentId]
      if (!document) {
        continue
      }
      if (document.isDirty) {
        // Why: skip Orca's own-save echo, which routes here bypassing the watch hook's echo verification.
        if (!hasRecentSelfWrite(documentId)) {
          markWorkingDocumentChangedOnDisk(state, document, { origin: 'live' })
        }
        continue
      }
      clearAutoSaveTimer(documentId)
      bumpSaveGeneration(documentId)
      if (document.externalMutation === 'changed') {
        state.setWorkingDocumentExternalState(documentId, { externalMutation: undefined })
      }
      // Why: the retained buffer outlives unmounted panels; without this a later mount serves the pre-change cache.
      if (document.loadState === 'ready' || document.loadState === 'loading') {
        // Load failures are recorded on the document itself.
        reloads.run(documentId, async () => {
          await loadWorkingDocument(documentId, { force: true, externalEventGeneration })
        })
      }
    }
  }
}
