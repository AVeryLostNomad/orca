import type { StoreApi } from 'zustand'
import type { editor } from 'monaco-editor'
import {
  liveViewOwnerKey,
  releaseClosedFileViews,
  releaseClosedTabViews,
  type ViewStateStore
} from './editor-view-state-owners'
import { registerEditorViewStateOwnerResolver, scrollTopCache } from './editor-view-state-cache'
import { isWorkingDocumentFile } from '@/store/slices/editor/working-document'
import type { AppState } from '@/store/types'
import { editorModelRegistry } from '@/lib/editor/monaco/editor-model-registry'
import { workspaceOwnerKeys } from '@/lib/workspace/ownership/worktree-runtime-owner-state'
import { disposeRegisteredGitGraphHistory } from '../../git-graph/git-graph-disposer-registry'
import { getEditorModelOwnerKey } from '../identity/editor-model-owner'
import { toEditorModelUriWith } from '../identity/editor-model-uri-core'

type EditorStoreState = ViewStateStore & Pick<AppState, (typeof workspaceOwnerKeys)[number]>
type EditorStore = Pick<StoreApi<EditorStoreState>, 'getState' | 'subscribe'>

type ClosingModel = { uri: string; stopWaiting: () => void }

/**
 * Releases what closed tabs leave behind: view state, reading caches and the models of files without a
 * working document (read-only logs), which Monaco keeps past their editor. Document models follow their document.
 */
export function attachClosedEditorTabCleanup(
  store: EditorStore,
  bridge = editorModelRegistry
): () => void {
  let previous = store.getState()
  let ownedModelUris = fileModelUris(previous)
  const closingModels = new Map<editor.ITextModel, ClosingModel>()
  let active = true
  let scheduled = false

  function fileModelUris(state: EditorStoreState): ReadonlySet<string> {
    const registry = bridge.get()
    return new Set(
      registry
        ? state.openFiles
            .filter((file) => file.mode === 'edit' && !isWorkingDocumentFile(file))
            .map((file) =>
              toEditorModelUriWith(registry.Uri, file.filePath, getEditorModelOwnerKey(file, state))
            )
        : []
    )
  }

  // Why deferred: the editor detaches after the store change that closed its tab.
  const schedule = (): void => {
    if (!active || scheduled) {
      return
    }
    scheduled = true
    queueMicrotask(() => {
      scheduled = false
      if (active) {
        settle()
      }
    })
  }

  const settle = (): void => {
    for (const [model, { uri, stopWaiting }] of closingModels) {
      if (ownedModelUris.has(uri)) {
        stopWaiting()
      } else if (!model.isAttachedToEditor()) {
        stopWaiting()
        model.dispose()
      }
    }
  }

  const closeModel = (uri: string): void => {
    const registry = bridge.get()
    const model = registry?.editor.getModel(registry.Uri.parse(uri))
    if (!model || closingModels.has(model)) {
      return
    }
    const waits = [model.onDidChangeAttached(schedule), model.onWillDispose(() => stopWaiting())]
    const stopWaiting = (): void => {
      closingModels.delete(model)
      for (const wait of waits) {
        wait.dispose()
      }
    }
    closingModels.set(model, { uri, stopWaiting })
    schedule()
  }

  const handleStateChange = (current: EditorStoreState): void => {
    const closedState = previous
    previous = current
    releaseClosedTabViews(closedState.unifiedTabsByWorktree, current)
    const sameFiles = current.openFiles === closedState.openFiles
    if (sameFiles && workspaceOwnerKeys.every((key) => current[key] === closedState[key])) {
      return
    }
    const closedModelUris = ownedModelUris
    ownedModelUris = fileModelUris(current)
    for (const uri of closedModelUris) {
      if (!ownedModelUris.has(uri)) {
        closeModel(uri)
      }
    }
    if (sameFiles) {
      return
    }
    const liveModes = new Map(current.openFiles.map((file) => [file.id, file.mode]))
    for (const { id, mode } of closedState.openFiles) {
      const liveMode = liveModes.get(id)
      if (liveMode === mode) {
        continue
      }
      if (mode === 'git-graph') {
        disposeRegisteredGitGraphHistory(id)
      } else if (mode === 'check-details') {
        forgetCheckDetailsReading(id)
      }
      if (liveMode === undefined) {
        releaseClosedFileViews(id)
      }
    }
  }

  const unregisterOwnerResolver = registerEditorViewStateOwnerResolver((owner) =>
    liveViewOwnerKey(store.getState(), owner)
  )
  const unsubscribe = store.subscribe(() => handleStateChange(store.getState()))
  const unsubscribeRegistry = bridge.subscribe(() => {
    ownedModelUris = fileModelUris(store.getState())
  })
  return () => {
    active = false
    unregisterOwnerResolver()
    unsubscribe()
    unsubscribeRegistry()
    for (const { stopWaiting } of closingModels.values()) {
      stopWaiting()
    }
  }
}

function forgetCheckDetailsReading(fileId: string): void {
  for (const key of scrollTopCache.keys()) {
    if (key.startsWith(`${fileId}::`)) {
      scrollTopCache.delete(key)
    }
  }
}
