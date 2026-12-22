import type {
  WorkingDocumentId,
  WorkingDocumentRekey
} from '@/store/slices/editor/working-document'
import type { CustomEditorBinaryDocument } from '../../plugin-editors/plugin-custom-editor-host-types'

/**
 * A binary custom editor's bytes last read or saved, and the unsaved edit. Kept apart from the
 * text drafts so a text save can never write bytes as text; not kept across restarts.
 */
export type BytesDocument = {
  saved: CustomEditorBinaryDocument
  savedSha256: string
  draft: CustomEditorBinaryDocument | null
}

// `edits` counts edits and saves, so a read that started before one can be told apart.
export type BytesDocumentBox = { current: BytesDocument; edits: number }

/** Per working document. Its own module so the store's rename can move entries without importing the store. */
export const bytesDocumentBoxes = new Map<WorkingDocumentId, BytesDocumentBox>()

/** A rename gives documents new ids; their bytes, unsaved edits included, move with them. */
export function rekeyEditorBytesDocuments(rekeys: readonly WorkingDocumentRekey[]): void {
  const moved = rekeys.flatMap(({ oldId, newId }) => {
    const box = bytesDocumentBoxes.get(oldId)
    return box ? [{ oldId, newId, box }] : []
  })
  // Why two passes: a swap of two ids must not delete the entry it just wrote.
  for (const { oldId } of moved) {
    bytesDocumentBoxes.delete(oldId)
  }
  for (const { newId, box } of moved) {
    bytesDocumentBoxes.set(newId, box)
  }
}
