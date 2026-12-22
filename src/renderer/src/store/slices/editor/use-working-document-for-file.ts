import { useAppStoreFields } from '@/store/use-app-store-keys'
import type { WorkingDocument } from './working-document'
import {
  getWorkingDocumentForFile,
  SEAM_WORKING_DOCUMENT_VIEW_FIELDS
} from './working-document-state'

/** A value from the document `fileId` shows, waking only for document and tab writes. */
export function useWorkingDocumentForFile<R>(
  fileId: string | null | undefined,
  selector: (document: WorkingDocument | undefined) => R
): R {
  return useAppStoreFields(SEAM_WORKING_DOCUMENT_VIEW_FIELDS, (state) =>
    selector(fileId ? getWorkingDocumentForFile(state, fileId) : undefined)
  )
}
