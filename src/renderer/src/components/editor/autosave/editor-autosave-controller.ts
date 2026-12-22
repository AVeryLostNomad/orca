import {
  ORCA_EDITOR_EXTERNAL_FILE_CHANGE_EVENT,
  ORCA_EDITOR_QUIESCE_DOCUMENT_SAVE_EVENT,
  ORCA_EDITOR_REQUEST_DOCUMENT_SAVE_EVENT,
  type EditorDocumentSaveDetail,
  type EditorDocumentSaveQuiesceDetail
} from './editor-autosave'
import {
  autosaveSubscriberInputsEqual,
  getAutosaveSubscriberInputs
} from './editor-autosave-state-projections'
import { createEditorSaveQueue } from '../save/queue/editor-save-queue'
import type { AppStoreApi } from '../save/queue/editor-save-queue-contract'
import { createEditorRestartSaveHandlers } from './editor-restart-save-handlers'
import { hasDocumentBytesDraft } from '../save/bytes/editor-bytes-documents'
import {
  ORCA_EDITOR_PREPARE_HOT_EXIT_EVENT,
  ORCA_EDITOR_SAVE_DIRTY_FILES_EVENT
} from '../../../../../shared/editor/saving/editor-save-events'
import { ORCA_RENDERER_SHUTDOWN_CHECKPOINT_ABORTED_EVENT } from '../../../../../shared/app-lifecycle/shutdown/renderer-shutdown-events'
import {
  ORCA_APP_RESTART_ABORTED_EVENT,
  ORCA_UPDATER_QUIT_AND_INSTALL_ABORTED_EVENT
} from '../../../../../shared/updater/updater-renderer-events'
import { createEditorExternalChangeDocumentReset } from '../external-changes/editor-external-change-tab-reset'

// Hot-exit prep clears scheduled autosaves; re-arm them when the restart or reload is abandoned.
const HOT_EXIT_ABORT_EVENTS = [
  ORCA_APP_RESTART_ABORTED_EVENT,
  ORCA_UPDATER_QUIT_AND_INSTALL_ABORTED_EVENT,
  ORCA_RENDERER_SHUTDOWN_CHECKPOINT_ABORTED_EVENT
]

export function attachEditorAutosaveController(store: AppStoreApi): () => void {
  const saveQueue = createEditorSaveQueue(store)
  const {
    queueSave,
    quiesceDocumentSave,
    clearAutoSaveTimer,
    bumpSaveGeneration,
    syncAutoSave,
    holdAutoSave
  } = saveQueue
  const { handleSaveDirtyFiles, handlePrepareHotExit } = createEditorRestartSaveHandlers({
    store,
    queueSave,
    quiesceDocumentSave
  })
  const handleExternalFileChange = createEditorExternalChangeDocumentReset({
    store,
    clearAutoSaveTimer,
    bumpSaveGeneration
  })

  const handleSaveDocument = async (event: Event): Promise<void> => {
    const detail = (event as CustomEvent<EditorDocumentSaveDetail>).detail
    if (!detail) {
      return
    }
    try {
      detail.claim()
      const document = store.getState().workingDocuments[detail.documentId]
      if (!document || (document.content === undefined && !hasDocumentBytesDraft(document.id))) {
        detail.resolve()
        return
      }
      await queueSave(
        detail.documentId,
        detail.overwrite ? 'overwrite' : detail.convertToUtf8 ? 'convert' : 'user'
      )
      detail.resolve()
    } catch (error) {
      // Why pass Errors whole: a plugin's denial must reach the toast with its reason.
      detail.reject(error instanceof Error ? error : String(error))
    }
  }

  const handleQuiesce = async (event: Event): Promise<void> => {
    const detail = (event as CustomEvent<EditorDocumentSaveQuiesceDetail>).detail
    if (!detail) {
      return
    }
    detail.claim()
    // Why: hold before awaiting so a timer can't start a new autosave while the quiesce drains.
    const release = detail.onHold ? holdAutoSave(detail.documentId) : undefined
    try {
      await quiesceDocumentSave(detail.documentId)
    } catch (error) {
      // A refused pending edit fails the caller's operation, so its hold must not linger.
      release?.()
      if (detail.reject) {
        detail.reject(error instanceof Error ? error : String(error))
      } else {
        detail.resolve()
      }
      return
    }
    if (release) {
      detail.onHold?.(release)
    }
    detail.resolve()
  }

  let previousAutosaveInputs = getAutosaveSubscriberInputs(store.getState())
  const unsubscribe = store.subscribe(() => {
    const nextAutosaveInputs = getAutosaveSubscriberInputs(store.getState())
    if (autosaveSubscriberInputsEqual(previousAutosaveInputs, nextAutosaveInputs)) {
      return
    }
    previousAutosaveInputs = nextAutosaveInputs
    syncAutoSave()
  })
  syncAutoSave()

  window.addEventListener(ORCA_EDITOR_SAVE_DIRTY_FILES_EVENT, handleSaveDirtyFiles as EventListener)
  window.addEventListener(ORCA_EDITOR_PREPARE_HOT_EXIT_EVENT, handlePrepareHotExit as EventListener)
  for (const event of HOT_EXIT_ABORT_EVENTS) {
    window.addEventListener(event, syncAutoSave)
  }
  window.addEventListener(
    ORCA_EDITOR_REQUEST_DOCUMENT_SAVE_EVENT,
    handleSaveDocument as EventListener
  )
  window.addEventListener(ORCA_EDITOR_QUIESCE_DOCUMENT_SAVE_EVENT, handleQuiesce as EventListener)
  window.addEventListener(
    ORCA_EDITOR_EXTERNAL_FILE_CHANGE_EVENT,
    handleExternalFileChange as EventListener
  )

  return () => {
    unsubscribe()
    window.removeEventListener(
      ORCA_EDITOR_SAVE_DIRTY_FILES_EVENT,
      handleSaveDirtyFiles as EventListener
    )
    window.removeEventListener(
      ORCA_EDITOR_PREPARE_HOT_EXIT_EVENT,
      handlePrepareHotExit as EventListener
    )
    for (const event of HOT_EXIT_ABORT_EVENTS) {
      window.removeEventListener(event, syncAutoSave)
    }
    window.removeEventListener(
      ORCA_EDITOR_REQUEST_DOCUMENT_SAVE_EVENT,
      handleSaveDocument as EventListener
    )
    window.removeEventListener(
      ORCA_EDITOR_QUIESCE_DOCUMENT_SAVE_EVENT,
      handleQuiesce as EventListener
    )
    window.removeEventListener(
      ORCA_EDITOR_EXTERNAL_FILE_CHANGE_EVENT,
      handleExternalFileChange as EventListener
    )
    saveQueue.dispose()
  }
}
