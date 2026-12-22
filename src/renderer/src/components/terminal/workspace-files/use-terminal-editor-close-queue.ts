import { useCallback, useRef } from 'react'
import { useAppStore } from '../../../store/index'
import { runAfterEditorFramesFlush } from '../../editor/save/flush/editor-pending-flush'
import { isPinnedActiveEditorTab } from '../workbench/terminal-workspace-model'
import {
  editorCloseTarget,
  editorTabNeedsSavePrompt,
  needsSavePromptOnClose
} from '@/store/slices/editor/tabs/editor-tab-close-target'
import {
  editorPlacementIndex,
  openFileIndex
} from '@/store/slices/editor/tabs/workspace-editor-files'
import { editorViewTab } from '@/store/slices/editor/tabs/editor-view-placement'
import { selectWorkspaceSurface } from '@/lib/workspace/activation/workspace-surface-reveal'
import type {
  PendingEditorCloseState,
  TerminalEditorCloseFoundation
} from './use-terminal-editor-close-foundation'
import type { WorkingDocumentId } from '@/store/slices/editor/working-document'
import { getEditorClosePlan } from '@/store/slices/editor/working-document-state'

export function useTerminalEditorCloseQueue(controller: TerminalEditorCloseFoundation) {
  const {
    activeWorktreeId,
    closeFile,
    closedReactionsRef,
    pendingEditorCloseState,
    proceedToNativeWindowClose,
    setActiveFile,
    setActiveTabType,
    setPendingEditorCloseState,
    windowCloseAfterDirtyRef
  } = controller
  // Tabs whose edits the user chose not to save; closing one of these may drop its draft and untitled file.
  const discardedTabIdsRef = useRef(new Set<string>())

  const completeWindowCloseIfRequested = useCallback(() => {
    const pendingWindowClose = windowCloseAfterDirtyRef.current
    if (!pendingWindowClose) {
      return
    }
    windowCloseAfterDirtyRef.current = null
    proceedToNativeWindowClose(pendingWindowClose.isQuitting)
  }, [proceedToNativeWindowClose, windowCloseAfterDirtyRef])

  const closeTabs = useCallback(
    (tabIds: readonly string[]) => {
      // Requests may name a file id or a tab id; collect both before the tabs disappear.
      const closedIds = new Set<string>(tabIds)
      for (const tabId of tabIds) {
        const { file } = editorCloseTarget(useAppStore.getState(), tabId)
        if (file) {
          closedIds.add(file.id)
        }
      }
      for (const tabId of tabIds) {
        const state = useAppStore.getState()
        const options = { discardUnsavedDraft: discardedTabIdsRef.current.has(tabId) }
        if (editorPlacementIndex(state.unifiedTabsByWorktree).tabById.has(tabId)) {
          state.closeUnifiedTab(tabId, options)
        } else if (openFileIndex(state.openFiles).has(tabId)) {
          closeFile(tabId, options)
        }
      }
      discardedTabIdsRef.current.clear()
      for (const id of closedIds) {
        const onClosed = closedReactionsRef.current.get(id)
        closedReactionsRef.current.delete(id)
        onClosed?.()
      }
    },
    [closeFile, closedReactionsRef]
  )

  const showUnsavedTab = useCallback(
    (documentId: WorkingDocumentId, tabIds: readonly string[]) => {
      const state = useAppStore.getState()
      const viewId = tabIds.find((tabId) =>
        state.workingDocumentIdsByTab[tabId]?.includes(documentId)
      )
      const { file, tab } = viewId
        ? editorCloseTarget(state, viewId)
        : { file: undefined, tab: undefined }
      if (!file) {
        return
      }
      const workspaceId = tab?.worktreeId ?? file.worktreeId
      if (workspaceId !== state.activeWorktreeId) {
        selectWorkspaceSurface(state, workspaceId)
      }
      if (tab) {
        state.activateTab(tab.id, { preservePreview: true })
      }
      setActiveFile(file.id, workspaceId)
      setActiveTabType('editor', workspaceId)
    },
    [setActiveFile, setActiveTabType]
  )

  const advanceEditorCloseQueue = useCallback(
    (requestedState: PendingEditorCloseState | null = pendingEditorCloseState) => {
      if (!requestedState) {
        completeWindowCloseIfRequested()
        return
      }
      const plan = getEditorClosePlan(useAppStore.getState(), requestedState.tabIds)
      const { currentDocumentId } = requestedState
      if (currentDocumentId && plan.dirtyDocumentIds.includes(currentDocumentId)) {
        setPendingEditorCloseState({
          tabIds: plan.tabIds,
          pendingDocumentIds: plan.dirtyDocumentIds,
          currentDocumentId
        })
        return
      }
      const nextDocumentId = plan.dirtyDocumentIds[0]
      if (!nextDocumentId) {
        closeTabs(plan.tabIds)
        setPendingEditorCloseState(null)
        completeWindowCloseIfRequested()
        return
      }
      showUnsavedTab(nextDocumentId, plan.tabIds)
      setPendingEditorCloseState({
        tabIds: plan.tabIds,
        pendingDocumentIds: plan.dirtyDocumentIds,
        currentDocumentId: nextDocumentId
      })
    },
    [
      closeTabs,
      completeWindowCloseIfRequested,
      pendingEditorCloseState,
      setPendingEditorCloseState,
      showUnsavedTab
    ]
  )

  const queueEditorCloseRequests = useCallback(
    (tabIds: readonly string[], pendingWindowClose?: { isQuitting: boolean }) => {
      if (pendingWindowClose) {
        windowCloseAfterDirtyRef.current = pendingWindowClose
      }
      advanceEditorCloseQueue({
        tabIds: pendingEditorCloseState ? [...pendingEditorCloseState.tabIds, ...tabIds] : tabIds,
        pendingDocumentIds: pendingEditorCloseState?.pendingDocumentIds ?? [],
        currentDocumentId: pendingEditorCloseState?.currentDocumentId ?? null
      })
    },
    [advanceEditorCloseQueue, pendingEditorCloseState, windowCloseAfterDirtyRef]
  )

  const completeEditorCloseForDocument = useCallback(
    (documentId: WorkingDocumentId, discardedTabIds: readonly string[] = []) => {
      if (!pendingEditorCloseState) {
        return
      }
      for (const tabId of discardedTabIds) {
        discardedTabIdsRef.current.add(tabId)
      }
      advanceEditorCloseQueue({
        ...pendingEditorCloseState,
        pendingDocumentIds: pendingEditorCloseState.pendingDocumentIds.filter(
          (pendingDocumentId) => pendingDocumentId !== documentId
        ),
        currentDocumentId: null
      })
    },
    [advanceEditorCloseQueue, pendingEditorCloseState]
  )

  const cancelEditorCloseQueue = useCallback(() => {
    if (windowCloseAfterDirtyRef.current) {
      window.api.ui.cancelWindowClose()
    }
    windowCloseAfterDirtyRef.current = null
    closedReactionsRef.current.clear()
    discardedTabIdsRef.current.clear()
    setPendingEditorCloseState(null)
  }, [closedReactionsRef, setPendingEditorCloseState, windowCloseAfterDirtyRef])

  const handleCloseFile = useCallback(
    (id: string) => {
      const state = useAppStore.getState()
      const requested = editorCloseTarget(state, id)
      const { file } = requested
      if (!file) {
        return
      }
      const tab = requested.tab ?? editorViewTab(state, file.id)
      if (
        tab?.isPinned ||
        (activeWorktreeId && !tab && isPinnedActiveEditorTab(state, activeWorktreeId, file.id))
      ) {
        return
      }
      runAfterEditorFramesFlush(state, [file.id], () => {
        const latest = useAppStore.getState()
        const live = tab ? editorCloseTarget(latest, tab.id).tab : undefined
        if (tab && !live) {
          return
        }
        if (
          live ? editorTabNeedsSavePrompt(latest, live) : needsSavePromptOnClose(latest, file.id)
        ) {
          queueEditorCloseRequests([live?.id ?? file.id])
        } else if (live) {
          latest.closeUnifiedTab(live.id)
        } else {
          closeFile(file.id)
        }
      })
    },
    [activeWorktreeId, closeFile, queueEditorCloseRequests]
  )

  return {
    advanceEditorCloseQueue,
    cancelEditorCloseQueue,
    completeEditorCloseForDocument,
    handleCloseFile,
    queueEditorCloseRequests
  }
}

export type TerminalEditorCloseQueueController = TerminalEditorCloseFoundation &
  ReturnType<typeof useTerminalEditorCloseQueue>
