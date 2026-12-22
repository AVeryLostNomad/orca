import { useEffect } from 'react'
import { editorModelRegistry } from '@/lib/editor/monaco/editor-model-registry'

/** Why: a view with no open tab, such as a conflict review's inline file, has no tab close to
 *  dispose the model its editor keeps, so its unmount does. */
export function useUnownedEditorModelDisposal(modelUri: string, unowned: boolean): void {
  useEffect(() => {
    if (!unowned) {
      return
    }
    return () => {
      // Deferred: the editor detaches after this cleanup, and a remount on the same URI attaches first.
      setTimeout(() => {
        const registry = editorModelRegistry.get()
        const model = registry?.editor.getModel(registry.Uri.parse(modelUri))
        if (model && !model.isAttachedToEditor()) {
          model.dispose()
        }
      }, 0)
    }
  }, [modelUri, unowned])
}
