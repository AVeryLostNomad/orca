import type { WorkingDocumentId } from '@/store/slices/editor/working-document'
import type { AppStoreApi } from '../queue/editor-save-queue-contract'
import { flushWorkingDocumentForSave } from '../flush/editor-pending-flush'

/** Gives the document the text its save writes, unless edits arrived since `before` was read. */
export async function adoptEditorSaveText(
  store: AppStoreApi,
  documentId: WorkingDocumentId,
  before: string,
  after: string,
  beforeAdopt?: () => void
): Promise<string> {
  if (after === before) {
    return after
  }
  // Flush view-held typing before deciding whether the formatter's input is still current.
  await flushWorkingDocumentForSave(store.getState, documentId)
  beforeAdopt?.()
  if (store.getState().workingDocuments[documentId]?.content === before) {
    store.getState().setWorkingDocumentContent(documentId, after)
  }
  return after
}
