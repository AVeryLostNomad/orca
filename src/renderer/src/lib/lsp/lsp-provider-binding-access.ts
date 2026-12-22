import type * as Monaco from 'monaco-editor'
import type { LspWorkspaceSession } from './lsp-client'
import { getLspBindingForModel, type LspDocumentBinding } from './lsp-document-binding'
import { toLspPosition } from './lsp-monaco-converters'

export function lspBindingFor(model: Monaco.editor.ITextModel): LspDocumentBinding | undefined {
  return getLspBindingForModel(model)
}

export function lspCapability<T>(session: LspWorkspaceSession, key: string): T | undefined {
  return session.capabilities[key] as T | undefined
}

/** True once a language server answers this request for the model; Orca's syntax-based providers
 *  then stay silent, since Monaco would merge both answers. A server still loading its project
 *  answers nothing useful yet. */
export function isServedByLsp(model: Monaco.editor.ITextModel, capabilityKey: string): boolean {
  const session = getLspBindingForModel(model)?.session
  return (
    session !== undefined &&
    session.projectInitializationPending !== true &&
    Boolean(lspCapability(session, capabilityKey))
  )
}

export function lspPositionParams(
  binding: LspDocumentBinding,
  position: Monaco.IPosition
): { textDocument: { uri: string }; position: { line: number; character: number } } {
  return { textDocument: { uri: binding.uri }, position: toLspPosition(position) }
}
