import { useAppStore } from '@/store/index'
import type { WorkingDocumentId } from '@/store/slices/editor/working-document'
import { openFileIdsOfWorkingDocument } from '@/store/slices/editor/working-document-state'
import { quiesceDocumentSave } from '../../autosave/editor-autosave'
import { discardEditorGenerations } from './editor-discard-epoch'
import { flushPendingEditorChange } from './editor-pending-flush'

/**
 * "Don't Save": saves not sent yet write nothing, a save already writing finishes, then the
 * document's unsaved text goes. False when a newer edit arrived meanwhile: nobody agreed to lose it.
 */
export async function discardUnsavedWorkingDocument(
  documentId: WorkingDocumentId
): Promise<boolean> {
  discardEditorGenerations(
    documentId,
    openFileIdsOfWorkingDocument(useAppStore.getState(), documentId)
  )
  try {
    // Input typed before the answer is part of what it discards.
    flushPendingEditorChange(documentId)
  } catch (error) {
    console.warn('Pending edit flush failed before discard', error)
  }
  const revision = useAppStore.getState().workingDocuments[documentId]?.revision
  await quiesceDocumentSave(documentId)
  const state = useAppStore.getState()
  const document = state.workingDocuments[documentId]
  if (!document?.isDirty) {
    return true
  }
  if (document.revision !== revision) {
    return false
  }
  state.discardWorkingDocument(documentId)
  return true
}
