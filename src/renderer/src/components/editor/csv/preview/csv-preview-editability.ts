import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store/index'
import type { WorkingDocumentId } from '@/store/slices/editor/working-document'
import type { FileContent } from '../../loading/editor-panel-content-types'
import { retainEditableTabDocument } from '../../working-document-loader'

/** A paged preview can't hold edits, so one never replaces a draft. */
export function assertCsvPreviewKeepsDraft(
  result: FileContent,
  isDocumentDirty: () => boolean
): void {
  if (result.csvPreview && isDocumentDirty()) {
    throw new Error(
      translate(
        'auto.components.editor.EditorPanel.csvGrewTooLarge',
        'CSV grew too large for editing. Your draft has been kept; reopen the file to preview it.'
      )
    )
  }
}

/** Records whether the tab shows only a preview; returns the document of a tab that just became editable. */
export function applyCsvPreviewOnly(
  id: string,
  documentId: WorkingDocumentId | undefined,
  result: FileContent
): WorkingDocumentId | undefined {
  useAppStore.getState().setCsvPreviewOnly(id, Boolean(result.csvPreview))
  const editable = useAppStore.getState().openFiles.find((file) => file.id === id)
  // Why: a CSV that shrank below the preview limit becomes editable again, so it needs its document.
  return !documentId && !result.csvPreview && editable
    ? retainEditableTabDocument(useAppStore.getState(), editable)
    : undefined
}
