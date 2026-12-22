import type { AppState } from '@/store/types'
import type { WorkingDocument } from '@/store/slices/editor/working-document'
import { openFileIdsOfWorkingDocument } from '@/store/slices/editor/working-document-state'
import { withoutByteOrderMark } from '../../../../../../shared/text/byte-order-mark'
import { workingDocumentModelOf } from '../../working-document-model-uri'
import { isCodeViewTab } from '../queue/editor-code-view-tab'

/** A file that holds only its BOM is empty, which keeps no final newline. */
export function needsFinalNewline(text: string): boolean {
  return withoutByteOrderMark(text) !== '' && !text.endsWith('\n') && !text.endsWith('\r')
}

function finalLineEnding(text: string, modelEol: string | undefined): '\n' | '\r\n' {
  const lastLf = text.lastIndexOf('\n')
  if (lastLf !== -1) {
    return text[lastLf - 1] === '\r' ? '\r\n' : '\n'
  }
  return modelEol === '\r\n' ? '\r\n' : '\n'
}

/** Rich, notebook and CSV views own their file's ending; only a code view asks for a final newline. */
function isShownAsCode(
  state: Pick<
    AppState,
    | 'openFiles'
    | 'activeFileId'
    | 'editorViewMode'
    | 'markdownViewMode'
    | 'settings'
    | 'workingDocuments'
    | 'workingDocumentIdsByTab'
    | 'unifiedTabsByWorktree'
  >,
  document: WorkingDocument
): boolean {
  const viewIds = new Set(openFileIdsOfWorkingDocument(state, document.id))
  const views = state.openFiles.filter((file) => viewIds.has(file.id))
  const active = views.find((file) => file.id === state.activeFileId)
  return active
    ? isCodeViewTab(state, active)
    : views.length > 0 && views.every((file) => isCodeViewTab(state, file))
}

/** Whether saving `text` adds the final newline the setting asks for. */
export function savesFinalNewline(
  state: AppState,
  document: WorkingDocument,
  text: string
): boolean {
  return (
    state.settings?.editorInsertFinalNewline === true &&
    needsFinalNewline(text) &&
    isShownAsCode(state, document)
  )
}

export function withFinalNewline(document: WorkingDocument, text: string): string {
  return `${text}${finalLineEnding(text, workingDocumentModelOf(document)?.getEOL())}`
}
