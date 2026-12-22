import type { AppState } from '@/store/types'
import type {
  WorkingDocumentId,
  WorkingDocumentRekey
} from '@/store/slices/editor/working-document'
import { workingDocumentModelOf } from '../../working-document-model-uri'
import {
  snapshotBufferLineEnding,
  type BufferLineEndingSnapshot
} from '../buffer-text/existing-file-line-ending'

/** New document id → the unsaved buffer's line ending, until that document's model is created or it closes. */
const renamedLineEndingByDocumentId = new Map<WorkingDocumentId, BufferLineEndingSnapshot>()

/**
 * A rename gives a document a new id and path, which remounts its editors on a new model, possibly after
 * the old model is disposed. Snapshot the unsaved buffer's ending now so the new model keeps it.
 */
export function handOffRenamedDocumentModels(
  state: Pick<AppState, 'workingDocuments'>,
  rekeys: readonly WorkingDocumentRekey[]
): void {
  const handoffs = rekeys.flatMap(({ oldId, newId }) => {
    // A document renamed again before its editor mounted keeps its first snapshot.
    const pending = renamedLineEndingByDocumentId.get(oldId)
    if (pending) {
      return [{ oldId, newId, snapshot: pending }]
    }
    const document = state.workingDocuments[oldId]
    // A clean document's text carries its file's ending, so only unsaved text continues the buffer.
    const model = document?.isDirty ? workingDocumentModelOf(document) : null
    return model ? [{ oldId, newId, snapshot: snapshotBufferLineEnding(model) }] : []
  })
  // A document closed before its editor mounted must not lend its ending to a later one with its id.
  for (const id of renamedLineEndingByDocumentId.keys()) {
    if (!state.workingDocuments[id]) {
      renamedLineEndingByDocumentId.delete(id)
    }
  }
  // Why two passes: a swap of two ids must not delete the entry it just wrote.
  for (const { oldId } of handoffs) {
    renamedLineEndingByDocumentId.delete(oldId)
  }
  for (const { newId, snapshot } of handoffs) {
    renamedLineEndingByDocumentId.set(newId, snapshot)
  }
}

export function takeRenamedDocumentLineEnding(
  id: WorkingDocumentId
): BufferLineEndingSnapshot | undefined {
  const snapshot = renamedLineEndingByDocumentId.get(id)
  renamedLineEndingByDocumentId.delete(id)
  return snapshot
}
