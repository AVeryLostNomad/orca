import type { editor } from 'monaco-editor'
import type { EditorLspStatus } from '@/lib/lsp/use-lsp-for-editor'
import { useLspForEditor } from '@/lib/lsp/use-lsp-for-editor'
import { useUnityInsightForEditor } from '@/lib/unity/use-unity-insight-for-editor'
import type { WorkingDocumentId } from '@/store/slices/editor/working-document'

/** Language server and Unity hints for an editable file; pass a null editor to run neither. */
export function useMonacoLanguageInsight(params: {
  mountedEditor: editor.IStandaloneCodeEditor | null
  filePath: string
  relativePath: string
  language: string
  worktreeId: string | undefined
  documentId: WorkingDocumentId | undefined
}): EditorLspStatus {
  const { mountedEditor, filePath, relativePath, language, worktreeId, documentId } = params
  const lspStatus = useLspForEditor({ mountedEditor, filePath, language, worktreeId, documentId })
  useUnityInsightForEditor({ mountedEditor, filePath, relativePath, language, worktreeId })
  return lspStatus
}
