import { useEffect } from 'react'
import {
  ORCA_EDITOR_REQUEST_CMD_SAVE_EVENT,
  type EditorRequestCmdSaveDetail
} from '../../autosave/editor-autosave'
import type { WorkingDocumentId } from '@/store/slices/editor/working-document'

type UseEditorCmdSaveRequestParams = {
  /** The tab whose Cmd+S requests this panel answers. */
  ownerTabId: string | null
  /** The shown file; a viewer that knows no tab asks by it. */
  fileId: string | null
  activeDocumentId: WorkingDocumentId | null
  enabled: boolean
  isUntitled: boolean
  handleSave: () => Promise<boolean>
}

export function useEditorCmdSaveRequest({
  ownerTabId,
  fileId,
  activeDocumentId,
  enabled,
  isUntitled,
  handleSave
}: UseEditorCmdSaveRequestParams): void {
  // Why: the controller owns saving; it also writes a clean file that only lacks its final newline.
  useEffect(() => {
    if (!enabled) {
      return
    }
    const handler = (event: Event): void => {
      const detail = (event as CustomEvent<EditorRequestCmdSaveDetail>).detail
      const isOwnRequest =
        detail && ('fileId' in detail ? detail.fileId === fileId : detail.tabId === ownerTabId)
      if (isOwnRequest && (activeDocumentId || isUntitled)) {
        void handleSave()
      }
    }
    window.addEventListener(ORCA_EDITOR_REQUEST_CMD_SAVE_EVENT, handler)
    return () => window.removeEventListener(ORCA_EDITOR_REQUEST_CMD_SAVE_EVENT, handler)
  }, [activeDocumentId, fileId, ownerTabId, enabled, handleSave, isUntitled])
}
