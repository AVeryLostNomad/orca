import { URI } from 'monaco-editor/esm/vs/base/common/uri.js'
import { toEditorModelUriWith } from '@/components/editor/model-lifetime/identity/editor-model-uri-core'
import { workingDocumentIdOfModelUri } from '@/components/editor/working-document-model-uri'

/**
 * The `file:` or owner-tagged `vscode-remote:` URI of a working document's model; other URIs return
 * unchanged. JSON schema lookup needs it: relative `$schema` paths and the same-host rule are
 * defined on those, while a working document's own URI carries its owner in the query.
 */
export function editorUriOfModel(modelUri: string): string {
  const id = workingDocumentIdOfModelUri(URI.parse(modelUri))
  if (id === null) {
    return modelUri
  }
  const [hostId, environmentId, filePath]: [string, string | null, string] = JSON.parse(id)
  // The key resolvedEditorModelOwnerKey gives the same owner.
  const ownerKey =
    hostId === 'local' && !environmentId ? '' : JSON.stringify([environmentId, hostId])
  return toEditorModelUriWith(URI, filePath, ownerKey)
}
