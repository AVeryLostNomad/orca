import { useCallback, useContext } from 'react'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import { ConfirmationDialogContext } from '@/components/dismiss/confirmation/confirmation-dialog-context'
import { attemptEditorDocumentSave, confirmEditorUtf8Conversion } from './editor-file-save-attempt'
import { useAppStore } from '@/store'
import type { WorkingDocumentId } from '@/store/slices/editor/working-document'

type UseEditorPanelSaveParams = {
  activeDocumentId: WorkingDocumentId | null
  activeFile: Pick<OpenFile, 'id' | 'isUntitled'> | null
  requestRenameForFile: (fileId: string) => void
}

// Content is intentionally absent from this API. A rich/Monaco surface may
// invoke Cmd/Ctrl+S with a stale render-time string; the queue flushes producers
// and saves the canonical document that exists at the moment it executes.
export function useEditorDocumentSave(): (
  documentId: WorkingDocumentId | null | undefined
) => Promise<boolean> {
  // Why the bare context: panels rendered outside the provider (tests, isolated surfaces) just refuse.
  const confirm = useContext(ConfirmationDialogContext)
  return useCallback(
    async (documentId) => {
      if (!documentId) {
        return false
      }
      const filePath = useAppStore.getState().workingDocuments[documentId]?.target.filePath
      return attemptEditorDocumentSave(
        { documentId },
        confirm && filePath ? () => confirmEditorUtf8Conversion(confirm, filePath) : undefined
      )
    },
    [confirm]
  )
}

export function useEditorPanelSave({
  activeDocumentId,
  activeFile,
  requestRenameForFile
}: UseEditorPanelSaveParams) {
  const handleSaveForDocument = useEditorDocumentSave()
  const handleSave = useCallback((): Promise<boolean> => {
    if (!activeDocumentId && activeFile?.isUntitled) {
      requestRenameForFile(activeFile.id)
      return Promise.resolve(false)
    }
    return handleSaveForDocument(activeDocumentId)
  }, [activeDocumentId, activeFile, handleSaveForDocument, requestRenameForFile])
  return { handleSave, handleSaveForDocument }
}
