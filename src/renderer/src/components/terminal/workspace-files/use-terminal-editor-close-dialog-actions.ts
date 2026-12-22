import { useCallback, useEffect } from 'react'
import { toast } from 'sonner'
import { useAppStore } from '../../../store/index'
import {
  ORCA_EDITOR_REQUEST_TAB_CLOSE_EVENT,
  type EditorRequestTabCloseDetail,
  requestEditorDocumentSave
} from '../../editor/autosave/editor-autosave'
import { discardUnsavedWorkingDocument } from '../../editor/save/flush/discard-unsaved-working-document'
import { getEditorClosePlan } from '@/store/slices/editor/working-document-state'
import type { WorkingDocumentId } from '@/store/slices/editor/working-document'
import { translate } from '@/i18n/i18n'
import type { TerminalEditorCloseQueueController } from './use-terminal-editor-close-queue'

export type TerminalEditorCloseDialogActionsInput = Pick<
  TerminalEditorCloseQueueController,
  | 'cancelEditorCloseQueue'
  | 'closedReactionsRef'
  | 'completeEditorCloseForDocument'
  | 'inFlightSaveDocumentIdRef'
  | 'isClosingRef'
  | 'pendingEditorCloseState'
  | 'queueEditorCloseRequests'
  | 'releaseCloseDialogGuardAfterDebounce'
>

function showCloseFailure(error: unknown): void {
  toast.error(
    error instanceof Error
      ? error.message
      : translate(
          'auto.components.Terminal.a2a279b32a',
          'Save timed out or failed. Fix errors before closing.'
        )
  )
}

// These sit outside the hook because React Compiler skips a function with try/finally.
/** False when the write failed; the failure is shown. */
async function saveDocumentForClose(
  documentId: WorkingDocumentId,
  inFlightSaveDocumentIdRef: TerminalEditorCloseDialogActionsInput['inFlightSaveDocumentIdRef']
): Promise<boolean> {
  inFlightSaveDocumentIdRef.current = documentId
  try {
    await requestEditorDocumentSave({ documentId })
    return true
  } catch (error) {
    showCloseFailure(error)
    return false
  } finally {
    if (inFlightSaveDocumentIdRef.current === documentId) {
      inFlightSaveDocumentIdRef.current = null
    }
  }
}

/** False when the discard was refused or failed: the text, the views and the open dialog stay. */
async function discardDocumentForClose(documentId: WorkingDocumentId): Promise<boolean> {
  try {
    return await discardUnsavedWorkingDocument(documentId)
  } catch (error) {
    showCloseFailure(error)
    return false
  }
}

export function useTerminalEditorCloseDialogActions(
  controller: TerminalEditorCloseDialogActionsInput
) {
  const {
    cancelEditorCloseQueue,
    closedReactionsRef,
    completeEditorCloseForDocument,
    inFlightSaveDocumentIdRef,
    isClosingRef,
    pendingEditorCloseState,
    queueEditorCloseRequests,
    releaseCloseDialogGuardAfterDebounce
  } = controller

  const handleSaveDialogSave = useCallback(async () => {
    const documentId = pendingEditorCloseState?.currentDocumentId
    if (isClosingRef.current || !documentId) {
      return
    }
    const document = useAppStore.getState().workingDocuments[documentId]
    if (!document) {
      completeEditorCloseForDocument(documentId)
      return
    }

    isClosingRef.current = true
    if (!(await saveDocumentForClose(documentId, inFlightSaveDocumentIdRef))) {
      isClosingRef.current = false
      return
    }

    const state = useAppStore.getState()
    const plan = getEditorClosePlan(state, pendingEditorCloseState.tabIds)
    if (!plan.dirtyDocumentIds.includes(documentId)) {
      completeEditorCloseForDocument(documentId)
    }
    // A new edit during the write stays dirty and leaves the dialog open. The user must make a
    // fresh choice for the canonical revision rather than silently closing it after its save.
    releaseCloseDialogGuardAfterDebounce()
  }, [
    completeEditorCloseForDocument,
    inFlightSaveDocumentIdRef,
    isClosingRef,
    pendingEditorCloseState,
    releaseCloseDialogGuardAfterDebounce
  ])

  const handleSaveDialogDiscard = useCallback(async () => {
    const documentId = pendingEditorCloseState?.currentDocumentId
    if (isClosingRef.current || !documentId) {
      return
    }
    const document = useAppStore.getState().workingDocuments[documentId]
    if (!document) {
      completeEditorCloseForDocument(documentId)
      return
    }

    isClosingRef.current = true
    if (await discardDocumentForClose(documentId)) {
      const { workingDocumentIdsByTab } = useAppStore.getState()
      completeEditorCloseForDocument(
        documentId,
        pendingEditorCloseState.tabIds.filter((tabId) =>
          workingDocumentIdsByTab[tabId]?.includes(documentId)
        )
      )
    }
    releaseCloseDialogGuardAfterDebounce()
  }, [
    completeEditorCloseForDocument,
    isClosingRef,
    pendingEditorCloseState,
    releaseCloseDialogGuardAfterDebounce
  ])

  const handleSaveDialogCancel = useCallback(() => {
    if (isClosingRef.current) {
      return
    }
    isClosingRef.current = true
    cancelEditorCloseQueue()
    releaseCloseDialogGuardAfterDebounce()
  }, [cancelEditorCloseQueue, isClosingRef, releaseCloseDialogGuardAfterDebounce])

  useEffect(() => {
    const onRequestEditorClose = (event: Event): void => {
      const detail = (event as CustomEvent<EditorRequestTabCloseDetail>).detail
      const tabId = detail?.tabId
      if (!tabId) {
        return
      }
      if (detail.onClosed) {
        closedReactionsRef.current.set(tabId, detail.onClosed)
      }
      queueEditorCloseRequests([tabId])
    }
    window.addEventListener(
      ORCA_EDITOR_REQUEST_TAB_CLOSE_EVENT,
      onRequestEditorClose as EventListener
    )
    return () =>
      window.removeEventListener(
        ORCA_EDITOR_REQUEST_TAB_CLOSE_EVENT,
        onRequestEditorClose as EventListener
      )
  }, [closedReactionsRef, queueEditorCloseRequests])

  return { handleSaveDialogSave, handleSaveDialogDiscard, handleSaveDialogCancel }
}

export type TerminalEditorCloseController = TerminalEditorCloseQueueController &
  ReturnType<typeof useTerminalEditorCloseDialogActions>
