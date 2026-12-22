import type { editor } from 'monaco-editor'
import type { WorkingDocument, WorkingDocumentId } from '@/store/slices/editor/working-document'
import { editorModelRegistry } from '@/lib/editor/monaco/editor-model-registry'

const WORKING_DOCUMENT_SCHEME = 'orca-working-document'

type DocumentModelUriFactory = {
  file(path: string): { path: string }
  from(components: { scheme: string; path: string; query: string }): { toString(): string }
}

/** Why the path: peek and reference UIs label models by it; the id query keeps the URI unique. */
export function workingDocumentModelUri<Factory extends DocumentModelUriFactory>(
  Uri: Factory,
  id: WorkingDocumentId,
  filePath: string
): ReturnType<Factory['from']> {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: `from` returns exactly the factory's own URI type.
  return Uri.from({
    scheme: WORKING_DOCUMENT_SCHEME,
    path: Uri.file(filePath).path,
    query: id
  }) as ReturnType<Factory['from']>
}

/** The working document a model URI belongs to, or null for any other model. */
export function workingDocumentIdOfModelUri(uri: {
  scheme: string
  query: string
}): WorkingDocumentId | null {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only workingDocumentModelUri writes this scheme's query.
  return uri.scheme === WORKING_DOCUMENT_SCHEME ? (uri.query as WorkingDocumentId) : null
}

/** The document's live Monaco model, without loading Monaco into the store's boot graph. */
export function workingDocumentModelOf(
  document: Pick<WorkingDocument, 'id' | 'target'>
): editor.ITextModel | null {
  const registry = editorModelRegistry.get()
  if (!registry) {
    return null
  }
  const uri = workingDocumentModelUri(registry.Uri, document.id, document.target.filePath)
  const model = registry.editor.getModel(registry.Uri.parse(uri.toString()))
  return model && !model.isDisposed() ? model : null
}
