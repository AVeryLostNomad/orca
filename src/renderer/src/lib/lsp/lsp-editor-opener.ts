import type * as Monaco from 'monaco-editor'
import { openCrossFileDefinition } from '@/lib/editor/navigation/monaco-code-navigation'
import { pathFromLspUri } from './lsp-file-uri'
import { getLspBindingForModel } from './lsp-document-binding'

type MonacoModule = typeof Monaco

let installed = false

function relativeToRoot(filePath: string, rootPath: string): string | null {
  const normalizedRoot = rootPath.replace(/[\\/]+$/, '')
  if (filePath === normalizedRoot) {
    return null
  }
  if (filePath.startsWith(`${normalizedRoot}/`) || filePath.startsWith(`${normalizedRoot}\\`)) {
    return filePath.slice(normalizedRoot.length + 1)
  }
  return null
}

// Standalone Monaco cannot open other files itself, so go-to-definition
// targets outside the current model route through Orca's own tab system.
export function installLspEditorOpener(monaco: MonacoModule): void {
  if (installed) {
    return
  }
  installed = true
  monaco.editor.registerEditorOpener({
    openCodeEditor(source, resource, selectionOrPosition) {
      const sourceModel = source.getModel()
      // Jumps inside one file go to the shared handler, which records them for Back.
      if (!sourceModel || sourceModel.uri.toString() === resource.toString()) {
        return false
      }
      const binding = getLspBindingForModel(sourceModel)
      if (!binding) {
        return false
      }
      // Locations inside open documents point at their working-document model.
      const targetModel = monaco.editor.getModel(resource)
      const targetPath =
        (targetModel && getLspBindingForModel(targetModel)?.filePath) ??
        pathFromLspUri(resource.toString())
      if (!targetPath) {
        return false
      }
      const relativePath = relativeToRoot(targetPath, binding.session.rootPath)
      if (!relativePath) {
        // Outside the workspace (e.g. node_modules outside root or stdlib):
        // still not openable through worktree tabs today.
        return false
      }
      return openCrossFileDefinition(
        source,
        {
          filePath: targetPath,
          relativePath,
          worktreeId: binding.worktreeId,
          runtimeEnvironmentId: null,
          line: 1,
          column: 1,
          matchLength: 0
        },
        selectionOrPosition
      )
    }
  })
}
