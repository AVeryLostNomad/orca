import { isSaveableWorkingDocument } from '../save/bytes/editor-bytes-documents'
import { trackExternalChangeConflictShown } from './editor-external-change-telemetry'
import { noteEditorConflictReport } from './editor-conflict-report-count'
import type { WorkingDocument, WorkingDocumentId } from '@/store/slices/editor/working-document'

type ChangedOnDiskMarkState = {
  setWorkingDocumentExternalState: (
    documentId: WorkingDocumentId,
    patch: Pick<WorkingDocument, 'externalMutation'>
  ) => void
}

export function markWorkingDocumentChangedOnDisk(
  state: ChangedOnDiskMarkState,
  document: WorkingDocument,
  options: { origin: 'live' | 'restore' }
): void {
  noteEditorConflictReport(document.target.filePath)
  if (!document.isDirty || !isSaveableWorkingDocument(document)) {
    return
  }
  if (document.externalMutation !== 'changed') {
    trackExternalChangeConflictShown(document, options)
  }
  state.setWorkingDocumentExternalState(document.id, { externalMutation: 'changed' })
}
