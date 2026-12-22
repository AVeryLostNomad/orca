import { shouldPersistWorkspaceSession } from '@/lib/workspace/persistence/workspace-session'
import {
  hasDocumentBytesDraft,
  isSaveableWorkingDocument
} from '../save/bytes/editor-bytes-documents'
import { flushWorkingDocumentForSave } from '../save/flush/editor-pending-flush'
import { hasPendingEditorChange } from '../editor-pending-flush-registry'
import type { AppStoreApi, EditorSaveQueue } from '../save/queue/editor-save-queue-contract'
import type {
  EditorPrepareHotExitDetail,
  EditorSaveDirtyFilesDetail
} from '../../../../../shared/editor/saving/editor-save-events'

const PENDING_CHANGES_MESSAGE =
  'An editor still has pending changes. Finish editing before restarting.'

const CANNOT_BACK_UP_MESSAGE = 'Some unsaved editor changes cannot be backed up before restart.'

type EditorRestartSaveHandlerOptions = {
  store: AppStoreApi
  queueSave: EditorSaveQueue['queueSave']
  quiesceDocumentSave: EditorSaveQueue['quiesceDocumentSave']
}

export function createEditorRestartSaveHandlers({
  store,
  queueSave,
  quiesceDocumentSave
}: EditorRestartSaveHandlerOptions): {
  handleSaveDirtyFiles: (event: Event) => Promise<void>
  handlePrepareHotExit: (event: Event) => Promise<void>
} {
  const getDirtyDocuments = () =>
    Object.values(store.getState().workingDocuments).filter((document) => document.isDirty)

  /** False when an editor could not hand over its latest edits. */
  const flushAllDocuments = async (): Promise<boolean> => {
    const results = await Promise.all(
      Object.values(store.getState().workingDocuments).map((document) =>
        flushWorkingDocumentForSave(store.getState, document.id)
      )
    )
    return results.every(Boolean)
  }

  const handleSaveDirtyFiles = async (event: Event): Promise<void> => {
    const detail = (event as CustomEvent<EditorSaveDirtyFilesDetail>).detail
    if (!detail) {
      return
    }
    try {
      detail.claim()
      if (!(await flushAllDocuments())) {
        detail.reject(PENDING_CHANGES_MESSAGE)
        return
      }
      const dirtyDocuments = getDirtyDocuments()
      const unsupportedDocument = dirtyDocuments.find(
        (document) => !isSaveableWorkingDocument(document)
      )
      if (unsupportedDocument) {
        detail.reject(
          `Unsaved changes in ${unsupportedDocument.target.relativePath} cannot be saved.`
        )
        return
      }
      await Promise.all(dirtyDocuments.map((document) => queueSave(document.id, 'restart')))
      detail.resolve()
    } catch (error) {
      detail.reject(String((error as Error)?.message ?? error))
    }
  }

  const handlePrepareHotExit = async (event: Event): Promise<void> => {
    const detail = (event as CustomEvent<EditorPrepareHotExitDetail>).detail
    if (!detail) {
      return
    }
    try {
      detail.claim()
      if (!(await flushAllDocuments())) {
        detail.reject(PENDING_CHANGES_MESSAGE)
        return
      }
      await Promise.all(
        Object.values(store.getState().workingDocuments).map((document) =>
          quiesceDocumentSave(document.id)
        )
      )

      if (
        Object.values(store.getState().workingDocuments).some(({ id }) =>
          hasPendingEditorChange(id)
        )
      ) {
        detail.reject(PENDING_CHANGES_MESSAGE)
        return
      }
      // The quiesce dropped their pending autosave.
      await Promise.all(
        getDirtyDocuments().flatMap((document) =>
          document.alwaysAutoSave ? [queueSave(document.id, 'autosave').catch(() => undefined)] : []
        )
      )
      const dirtyDocuments = getDirtyDocuments()
      if (dirtyDocuments.some((document) => hasDocumentBytesDraft(document.id))) {
        detail.reject(CANNOT_BACK_UP_MESSAGE)
        return
      }
      if (dirtyDocuments.some((document) => document.content === undefined)) {
        detail.reject('Unsaved editor changes are still loading and cannot be backed up.')
        return
      }
      if (dirtyDocuments.length > 0 && !shouldPersistWorkspaceSession(store.getState())) {
        detail.reject(
          'Unsaved editor changes cannot be backed up until workspace restore finishes.'
        )
        return
      }
      detail.resolve()
    } catch (error) {
      detail.reject(String((error as Error)?.message ?? error))
    }
  }

  return { handleSaveDirtyFiles, handlePrepareHotExit }
}
