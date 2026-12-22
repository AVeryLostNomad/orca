import { useLayoutEffect } from 'react'
import type { editor } from 'monaco-editor'
import type { WorkingDocumentId } from '@/store/slices/editor/working-document'
import { attachWorkingDocumentEditor } from '../working-document-model'
import { flushPendingEditorChange } from '../save/flush/editor-pending-flush'

/** Attaches the mounted editor to its shared document, taking other surfaces' pending text on focus. */
export function useWorkingDocumentEditorAttachment(
  workingDocumentId: WorkingDocumentId | undefined,
  mountedEditor: editor.IStandaloneCodeEditor | null,
  viewStateKey: string
): void {
  useLayoutEffect(() => {
    if (!workingDocumentId || !mountedEditor) {
      return
    }
    const detach = attachWorkingDocumentEditor(workingDocumentId, viewStateKey)
    const flush = (): void => flushPendingEditorChange(workingDocumentId, viewStateKey)
    const focus = mountedEditor.onDidFocusEditorText(flush)
    if (mountedEditor.hasTextFocus()) {
      flush()
    }
    return () => {
      focus.dispose()
      detach()
    }
  }, [workingDocumentId, mountedEditor, viewStateKey])
}
