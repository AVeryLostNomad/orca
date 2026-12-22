import type { editor } from 'monaco-editor'
import { editorModelRegistry } from '@/lib/editor/monaco/editor-model-registry'
import { useAppStore } from '@/store/index'
import { firstOpenFileById } from '@/store/slices/editor/tabs/workspace-editor-files'
import { getWorkingDocumentForFile } from '@/store/slices/editor/working-document-state'
import type { AppState } from '@/store/types'
import {
  hasEditorFrameFlush,
  hasPendingEditorBufferChange
} from '../../save/flush/editor-pending-flush'
import { workingDocumentModelOf } from '../../working-document-model-uri'
import { getEditorModelOwnerKey } from '../identity/editor-model-owner'
import { toEditorModelUriWith } from '../identity/editor-model-uri-core'

/** The model a hidden file's editor left; null while unsaved or unflushed edits still need it. */
function parkedModel(state: AppState, fileId: string): editor.ITextModel | null {
  const file = firstOpenFileById(state.openFiles, fileId)
  if (
    !file ||
    file.isUntitled ||
    hasEditorFrameFlush(state, fileId) ||
    hasPendingEditorBufferChange(state, fileId)
  ) {
    return null
  }
  const document = getWorkingDocumentForFile(state, fileId)
  if (document) {
    return document.isDirty ? null : workingDocumentModelOf(document)
  }
  const registry = editorModelRegistry.get()
  return registry && file.mode === 'edit'
    ? registry.editor.getModel(
        registry.Uri.parse(
          toEditorModelUriWith(registry.Uri, file.filePath, getEditorModelOwnerKey(file, state))
        )
      )
    : null
}

/** Releases clean, unattached models when hidden editors park; the next mount creates them again from the loaded text. */
function disposeParkedEditorModels(fileIds: Iterable<string>): void {
  const state = useAppStore.getState()
  for (const fileId of new Set(fileIds)) {
    const model = parkedModel(state, fileId)
    // Preserve models with undo/redo history: Monaco's closed-model undo retention is size-bounded.
    if (
      model &&
      !model.isDisposed() &&
      !model.isAttachedToEditor() &&
      !model.canUndo() &&
      !model.canRedo()
    ) {
      model.dispose()
    }
  }
}

const queuedDisposals = new Set<{ fileId: string; onSettled: () => void }>()
let parkedBatchTimer: number | null = null

// Wait for the shared disposal sweep before releasing any parked slot's split layout.
export function scheduleParkedEditorModelDisposal(
  fileId: string,
  onSettled: () => void
): () => void {
  const entry = { fileId, onSettled }
  queuedDisposals.add(entry)
  if (parkedBatchTimer === null) {
    parkedBatchTimer = window.setTimeout(() => {
      parkedBatchTimer = null
      const batch = [...queuedDisposals]
      queuedDisposals.clear()
      disposeParkedEditorModels(batch.map((item) => item.fileId))
      for (const item of batch) {
        item.onSettled()
      }
    }, 0)
  }
  return () => {
    queuedDisposals.delete(entry)
    if (queuedDisposals.size === 0 && parkedBatchTimer !== null) {
      window.clearTimeout(parkedBatchTimer)
      parkedBatchTimer = null
    }
  }
}
