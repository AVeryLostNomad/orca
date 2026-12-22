import type { StoreApi } from 'zustand'
import type { AppState } from '@/store/types'
import type { WorkingDocumentId } from '@/store/slices/editor/working-document'
import type { EditorSaveTrigger } from '../../editor-save-refusal'

export type AppStoreApi = Pick<StoreApi<AppState>, 'getState' | 'subscribe'>

export type EditorSaveQueue = {
  /** Resolves once written or when nothing needed writing; a refused explicit save rejects. */
  queueSave: (documentId: WorkingDocumentId, trigger?: EditorSaveTrigger) => Promise<void>
  /** Flushes pending text, drops the autosave timer and queued saves, then waits for the running one. */
  quiesceDocumentSave: (documentId: WorkingDocumentId) => Promise<void>
  clearAutoSaveTimer: (documentId: WorkingDocumentId) => void
  bumpSaveGeneration: (documentId: WorkingDocumentId) => void
  syncAutoSave: () => void
  /** Blocks autosave of the document until the returned release runs; holds nest. */
  holdAutoSave: (documentId: WorkingDocumentId) => () => void
  dispose: () => void
}
