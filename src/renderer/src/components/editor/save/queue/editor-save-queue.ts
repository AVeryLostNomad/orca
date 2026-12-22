import type { WorkingDocument, WorkingDocumentId } from '@/store/slices/editor/working-document'
import {
  isAutosaveSuspendedForWorkingDocument,
  normalizeAutoSaveDelayMs
} from '../../autosave/editor-autosave'
import { releaseNonUtf8PausesWithoutDirtyDocument } from '../../autosave/editor-non-utf8-autosave-pause'
import { waitForDocumentBaselineRestamp, writeWorkingDocument } from '../../editor-document-write'
import { flushPendingEditorChangeAt } from '../../editor-pending-flush-registry'
import { EDITOR_NOT_SAVED_MESSAGE, type EditorSaveTrigger } from '../../editor-save-refusal'
import { isSaveableWorkingDocument } from '../bytes/editor-bytes-documents'
import { captureEditorDiscardGeneration } from '../flush/editor-discard-epoch'
import {
  flushWorkingDocumentForSave,
  hasWorkingDocumentFrameFlush
} from '../flush/editor-pending-flush'
import { savesFinalNewline } from '../transforms/editor-final-newline'
import type { AppStoreApi, EditorSaveQueue } from './editor-save-queue-contract'

const pendingDocumentSaves = new Set<WorkingDocumentId>()
const saveSettledListeners = new Set<(documentId: WorkingDocumentId) => void>()

export function isWorkingDocumentSavePending(documentId: WorkingDocumentId): boolean {
  return pendingDocumentSaves.has(documentId)
}

export function subscribeWorkingDocumentSaveSettled(
  listener: (documentId: WorkingDocumentId) => void
): () => void {
  saveSettledListeners.add(listener)
  return () => saveSettledListeners.delete(listener)
}

function notifyWorkingDocumentSaveSettled(documentId: WorkingDocumentId): void {
  for (const listener of saveSettledListeners) {
    listener(documentId)
  }
}

// Save serialization, quiescing and debounce timers share owner-qualified
// document keys. Tabs are deliberately absent: a document can outlive every
// visible surface while a combined diff is virtualized or a write settles.
export function createEditorSaveQueue(store: AppStoreApi): EditorSaveQueue {
  const autoSaveTimers = new Map<WorkingDocumentId, number>()
  const autoSaveScheduledRevisions = new Map<WorkingDocumentId, number>()
  const saveQueue = new Map<WorkingDocumentId, Promise<void>>()
  const saveGeneration = new Map<WorkingDocumentId, number>()
  const autoSaveHolds = new Map<WorkingDocumentId, number>()
  // Why the queue's own store: producers flush only against the revision this queue saves.
  const flushStoreDocument = (documentId: WorkingDocumentId, autosave = false): void =>
    flushPendingEditorChangeAt(
      documentId,
      () => store.getState().workingDocuments[documentId]?.revision,
      undefined,
      autosave
    )

  const clearAutoSaveTimer = (documentId: WorkingDocumentId): void => {
    const timerId = autoSaveTimers.get(documentId)
    if (timerId !== undefined) {
      window.clearTimeout(timerId)
      autoSaveTimers.delete(documentId)
    }
    autoSaveScheduledRevisions.delete(documentId)
  }

  const bumpSaveGeneration = (documentId: WorkingDocumentId): void => {
    saveGeneration.set(documentId, (saveGeneration.get(documentId) ?? 0) + 1)
  }

  const isAutoSaveBlocked = (document: WorkingDocument): boolean =>
    isAutosaveSuspendedForWorkingDocument(document) || autoSaveHolds.has(document.id)

  const runSave = async (
    documentId: WorkingDocumentId,
    trigger: EditorSaveTrigger,
    isStillQueued: () => boolean
  ): Promise<void> => {
    if (!isStillQueued()) {
      return
    }
    // Why: a Keep My Edits disk read in flight is about to move the baseline this save guards on.
    await waitForDocumentBaselineRestamp(documentId)
    // Frames hand their edits over in a round trip; a discard meanwhile must still void this save.
    const flushed = await flushWorkingDocumentForSave(
      store.getState,
      documentId,
      trigger === 'autosave'
    )
    if (!isStillQueued()) {
      return
    }
    const state = store.getState()
    const document = state.workingDocuments[documentId]
    if (!document || !isSaveableWorkingDocument(document)) {
      return
    }
    if (document.pendingOwnerMigration === true) {
      if (trigger === 'autosave') {
        return
      }
      throw new Error('This file is still restoring its workspace owner. Try saving again.')
    }
    if (trigger === 'autosave' && isAutoSaveBlocked(document)) {
      return
    }
    if (!flushed) {
      if (trigger === 'autosave') {
        return
      }
      throw new Error(EDITOR_NOT_SAVED_MESSAGE)
    }
    // A clean document has nothing to write; only an explicit Overwrite, Convert or a missing final newline forces one.
    if (
      !document.isDirty &&
      trigger !== 'overwrite' &&
      trigger !== 'convert' &&
      !(
        trigger === 'user' &&
        document.content !== undefined &&
        savesFinalNewline(state, document, document.content)
      )
    ) {
      return
    }
    await writeWorkingDocument(store, document, trigger, isStillQueued)
  }

  const queueSave = (
    documentId: WorkingDocumentId,
    trigger: EditorSaveTrigger = 'user'
  ): Promise<void> => {
    if (trigger === 'autosave') {
      const document = store.getState().workingDocuments[documentId]
      // A suspended or held autosave must not commit pending producer input either.
      if (!document || isAutoSaveBlocked(document)) {
        clearAutoSaveTimer(documentId)
        return Promise.resolve()
      }
    }
    try {
      flushStoreDocument(documentId, trigger === 'autosave')
    } catch (error) {
      // A rejected pending edit (e.g. an invalid CSV cell) blocks this save but keeps the document.
      return Promise.reject(error)
    }
    clearAutoSaveTimer(documentId)
    const queuedGeneration = saveGeneration.get(documentId) ?? 0
    const discardGeneration = captureEditorDiscardGeneration(documentId)
    const isStillQueued = (): boolean =>
      (saveGeneration.get(documentId) ?? 0) === queuedGeneration && !discardGeneration.discarded
    const previousSave = saveQueue.get(documentId) ?? Promise.resolve()
    const queuedSave = previousSave
      .catch(() => undefined)
      .then(() => runSave(documentId, trigger, isStillQueued))

    pendingDocumentSaves.add(documentId)
    const trackedSave: Promise<void> = queuedSave.finally(() => {
      if (saveQueue.get(documentId) === trackedSave) {
        saveQueue.delete(documentId)
        pendingDocumentSaves.delete(documentId)
        notifyWorkingDocumentSaveSettled(documentId)
      }
    })
    saveQueue.set(documentId, trackedSave)
    return trackedSave
  }

  const quiesceDocumentSave = async (documentId: WorkingDocumentId): Promise<void> => {
    flushStoreDocument(documentId)
    if (hasWorkingDocumentFrameFlush(store.getState(), documentId)) {
      await flushWorkingDocumentForSave(store.getState, documentId)
    }
    const pendingSave = saveQueue.get(documentId)
    clearAutoSaveTimer(documentId)
    bumpSaveGeneration(documentId)
    await pendingSave?.catch(() => undefined)
  }

  const isAutoSaveDue = (document: WorkingDocument, autoSaveEnabled: boolean): boolean =>
    (autoSaveEnabled || document.alwaysAutoSave) &&
    document.isDirty &&
    isSaveableWorkingDocument(document) &&
    !isAutoSaveBlocked(document)

  const syncAutoSave = (): void => {
    const state = store.getState()
    // Close, reload or discard ends paused non-UTF-8 edits; later edits must ask the host again.
    releaseNonUtf8PausesWithoutDirtyDocument(state.workingDocuments)
    const autoSaveEnabled = state.settings?.editorAutoSave === true
    for (const documentId of Array.from(autoSaveTimers.keys())) {
      const document = state.workingDocuments[documentId]
      if (
        !document ||
        !isAutoSaveDue(document, autoSaveEnabled) ||
        autoSaveScheduledRevisions.get(documentId) !== document.revision
      ) {
        clearAutoSaveTimer(documentId)
      }
    }

    const autoSaveDelayMs = normalizeAutoSaveDelayMs(state.settings?.editorAutoSaveDelayMs)
    for (const document of Object.values(state.workingDocuments)) {
      if (!isAutoSaveDue(document, autoSaveEnabled) || autoSaveTimers.has(document.id)) {
        continue
      }
      autoSaveScheduledRevisions.set(document.id, document.revision)
      const timerId = window.setTimeout(() => {
        autoSaveTimers.delete(document.id)
        autoSaveScheduledRevisions.delete(document.id)
        void queueSave(document.id, 'autosave').catch((error) =>
          console.error('[editor] autosave failed', error)
        )
      }, autoSaveDelayMs)
      autoSaveTimers.set(document.id, timerId)
    }
  }

  const holdAutoSave = (documentId: WorkingDocumentId): (() => void) => {
    autoSaveHolds.set(documentId, (autoSaveHolds.get(documentId) ?? 0) + 1)
    clearAutoSaveTimer(documentId)
    let released = false
    return () => {
      if (released) {
        return
      }
      released = true
      const remaining = (autoSaveHolds.get(documentId) ?? 1) - 1
      if (remaining > 0) {
        autoSaveHolds.set(documentId, remaining)
      } else {
        autoSaveHolds.delete(documentId)
      }
      syncAutoSave()
    }
  }

  const dispose = (): void => {
    for (const timerId of autoSaveTimers.values()) {
      window.clearTimeout(timerId)
    }
    autoSaveTimers.clear()
    autoSaveScheduledRevisions.clear()
    saveQueue.clear()
    saveGeneration.clear()
    autoSaveHolds.clear()
    pendingDocumentSaves.clear()
  }

  return {
    queueSave,
    quiesceDocumentSave,
    clearAutoSaveTimer,
    bumpSaveGeneration,
    syncAutoSave,
    holdAutoSave,
    dispose
  }
}
