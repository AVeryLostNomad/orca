import { useLayoutEffect, useRef, type MutableRefObject } from 'react'
import type { editor } from 'monaco-editor'
import { syncContentUpdate, type MonacoContentSyncMode } from './monaco-content-sync'
import { getModelText } from './monaco-model-file-text'
import {
  shouldIgnoreMonacoContentChange,
  withProgrammaticContentSync
} from './monaco-programmatic-sync'

export type MonacoContentSyncBridge = {
  contentRef: MutableRefObject<string>
  lastSyncedContentRef: MutableRefObject<string>
  contentSyncModeRef: MutableRefObject<MonacoContentSyncMode>
  isApplyingProgrammaticContentRef: MutableRefObject<boolean>
}

/** Callers update the content/mode refs during render so mount handlers can read current props before commit. */
export function useMonacoContentSyncBridge(params: {
  /** A working document's model follows the document itself, so the editor neither feeds nor syncs it. */
  registryManaged?: boolean
  editorRef: MutableRefObject<editor.IStandaloneCodeEditor | null>
  mountedEditor: editor.IStandaloneCodeEditor | null
  content: string
  contentRef: MutableRefObject<string>
  contentSyncModeRef: MutableRefObject<MonacoContentSyncMode>
  modelKey: string
  onContentChange: (content: string) => void
}): MonacoContentSyncBridge {
  const {
    editorRef,
    mountedEditor,
    content,
    contentRef,
    contentSyncModeRef,
    modelKey,
    onContentChange
  } = params
  const registryManaged = params.registryManaged === true

  const lastSyncedContentRef = useRef<string>(content)

  // Suppress reconciliation’s real edit events so programmatic updates do not mark the file dirty.
  const isApplyingProgrammaticContentRef = useRef(false)

  useLayoutEffect(() => {
    if (!mountedEditor || registryManaged) {
      return
    }
    const subscription = mountedEditor.onDidChangeModelContent(() => {
      const model = mountedEditor.getModel()
      if (editorRef.current !== mountedEditor || !model || model.uri.toString() !== modelKey) {
        return
      }
      if (
        shouldIgnoreMonacoContentChange({
          modelKey,
          isApplyingProgrammaticContent: isApplyingProgrammaticContentRef.current
        })
      ) {
        return
      }
      const value = getModelText(model)
      lastSyncedContentRef.current = value
      onContentChange(value)
    })
    return () => subscription.dispose()
  }, [editorRef, modelKey, mountedEditor, onContentChange, registryManaged])

  // Reconcile external prop changes before paint to avoid stale-text flashes; mount handles retained models separately.
  useLayoutEffect(() => {
    if (registryManaged) {
      return
    }
    const ed = editorRef.current
    if (
      !ed ||
      ed.getModel()?.uri.toString() !== modelKey ||
      lastSyncedContentRef.current === content
    ) {
      return
    }
    withProgrammaticContentSync(modelKey, isApplyingProgrammaticContentRef, () => {
      const mode = contentSyncModeRef.current
      syncContentUpdate(ed, content, mode, { diskText: mode === 'undoable' })
      lastSyncedContentRef.current = content
    })
  }, [content, contentSyncModeRef, editorRef, modelKey, registryManaged])

  return {
    contentRef,
    lastSyncedContentRef,
    contentSyncModeRef,
    isApplyingProgrammaticContentRef
  }
}
