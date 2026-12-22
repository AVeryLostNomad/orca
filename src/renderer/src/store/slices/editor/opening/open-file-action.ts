import { editorPlacementIntent } from '../tabs/editor-placement-intent'
import { openWorkspaceEditorItem } from '../tabs/workspace-editor-item'
import { editorTabContentTypeForMode } from '../tabs/editor-tab-content-type'
import { isLiveLinkOpenGroup as isLiveEditorOpenGroup } from '../../../../lib/links/placement/link-open-intent'
import { EDITOR_FOCUS_REQUEST_TTL_MS } from '../types/pending-editor-reveal'
import { takeNextEditorFocusRequestToken } from '../focus/editor-focus-reveal'
import { applyOpenFileToState } from './open-file-apply'
import type { OpenFileApplyScratch } from './open-file-apply'
import {
  afterPendingTab,
  hasPendingEntityTab,
  isPendingTab,
  pendingTabGroupId
} from '@/runtime/workspace-layout/intents/layout-owner-pending-tabs'
import type { EditorGet, EditorSet } from '../types/editor-set-get'
import type { EditorSlice } from '../types/editor-slice'
import type { OpenFile } from '../types/open-file'
import type { OpenFileOptions } from '../types/editor-files-slice'
import type { EditorOpenLinkIntent, EditorOpenResult } from '../types/editor-open-link-intent'
import { resolveEditorPreviewIntent } from '../tabs/editor-preview-tab-setting'
import { resolveEditorOpenTargetGroupId } from '../tabs/editor-open-target-group'
import { openFileIndex } from '../tabs/workspace-editor-files'
import { editorFileAliasCandidates, findEditorFileAlias } from './local-editor-file-alias'
import { buildWorkingDocumentTarget, isWorkingDocumentFile } from '../working-document'
import { workingDocumentViewIdsOfFile } from '../working-document-state'

export function createOpenFileAction(
  set: EditorSet,
  get: EditorGet
): Pick<EditorSlice, 'openFile' | 'openFileForLink'> {
  const retainOpenedWorkingDocument = (viewStateId: string, fileId: string): void => {
    const openedFile = get().openFiles.find((candidate) => candidate.id === fileId)
    const workingFile =
      openedFile && isWorkingDocumentFile(openedFile)
        ? openedFile
        : openedFile?.mode === 'markdown-preview' && openedFile.markdownPreviewSourceFileId
          ? get().openFiles.find(
              (candidate) => candidate.id === openedFile.markdownPreviewSourceFileId
            )
          : undefined
    if (!workingFile || !isWorkingDocumentFile(workingFile)) {
      return
    }
    const retain = (viewId: string): void => {
      try {
        get().retainWorkingDocument(viewId, buildWorkingDocumentTarget(get(), workingFile))
      } catch {
        // Owner resolution failed closed; the normal file loader exposes the existing retry error.
      }
    }
    if (!isPendingTab(viewStateId)) {
      retain(viewStateId)
      return
    }
    // Main has yet to draw the tab, so the file itself holds its document until it does.
    retain(fileId)
    afterPendingTab(viewStateId, (shownId) => {
      if (shownId === fileId) {
        return
      }
      if (shownId !== null) {
        retain(shownId)
      }
      // Why: a refused tab leaves the file open, so its unsaved text must stay reachable from it.
      const state = get()
      const heldByTab = workingDocumentViewIdsOfFile(state, fileId).some(
        (viewId) => viewId !== fileId && viewId in state.workingDocumentIdsByTab
      )
      if (heldByTab && !hasPendingEntityTab(null, fileId)) {
        state.releaseWorkingDocumentsForTab(fileId)
      }
    })
  }
  const open = (
    file: Omit<OpenFile, 'id' | 'isDirty'>,
    options: OpenFileOptions | undefined,
    linkIntent: EditorOpenLinkIntent | null,
    /** The view once it is drawn; null when none was. */
    onShown?: (result: EditorOpenResult | null) => void,
    alias?: OpenFile
  ): { fileId: string; result: EditorOpenResult | null } => {
    const editorItemWorktreeId = options?.placementWorkspaceId ?? file.worktreeId
    const intent = editorPlacementIntent(get, editorItemWorktreeId)
    const scratch: OpenFileApplyScratch = {
      editorItemFileId: file.filePath,
      editorItemTargetGroupId: options?.targetGroupId,
      editorItemIsPreview: false,
      refused: false
    }
    set((s) => {
      const patch = applyOpenFileToState(s, file, options, scratch, linkIntent, alias)
      if (scratch.refused) {
        return patch
      }
      intent.register(scratch.editorItemFileId)
      // Why: a heading anchor belongs to the link open that armed it after this; a later open must not jump to it.
      return { ...patch, pendingMarkdownAnchor: null }
    })
    if (scratch.refused) {
      intent.finish(null)
      return { fileId: scratch.editorItemFileId, result: null }
    }
    // Why: a reentrant update may remove the chosen group after selection; never recreate it.
    if (
      linkIntent &&
      scratch.editorItemTargetGroupId &&
      !isLiveEditorOpenGroup(get(), editorItemWorktreeId, scratch.editorItemTargetGroupId)
    ) {
      intent.finish(null)
      return { fileId: scratch.editorItemFileId, result: null }
    }
    // A suppressed file has no tab strip presence; the caller renders it (workspace notes pane).
    const editorItemViewStateId = options?.suppressUnifiedTab
      ? intent.finish(() => scratch.editorItemFileId)!
      : (intent.finish(() =>
          openWorkspaceEditorItem(
            get(),
            scratch.editorItemFileId,
            editorItemWorktreeId,
            scratch.editorItemRelativePath ?? file.relativePath,
            editorTabContentTypeForMode(file.mode),
            scratch.editorItemIsPreview,
            scratch.editorItemTargetGroupId,
            options?.selection,
            options?.groupIndex
          )
        ) ?? scratch.editorItemFileId)
    retainOpenedWorkingDocument(editorItemViewStateId, scratch.editorItemFileId)
    if (!options?.suppressUnifiedTab) {
      void import('@/runtime/runtime-editor-tab-publish').then(({ publishRuntimeEditorTab }) =>
        publishRuntimeEditorTab(get(), scratch.editorItemFileId)
      )
    }
    const settled: { ran: boolean; result: EditorOpenResult | null } = { ran: false, result: null }
    // Why after: a layout-owner build draws a new tab only with main's frame; today's is drawn already.
    afterPendingTab(editorItemViewStateId, (shownId) => {
      settled.ran = true
      if (shownId === null) {
        onShown?.(null)
        return
      }
      if (options?.focusEditor) {
        set({
          pendingEditorFocusRequest: {
            fileId: scratch.editorItemFileId,
            worktreeId: editorItemWorktreeId,
            viewStateId: shownId,
            focusedAtOpen:
              typeof document === 'undefined' || !document.activeElement
                ? null
                : new WeakRef(document.activeElement),
            expiresAt: Date.now() + EDITOR_FOCUS_REQUEST_TTL_MS,
            token: takeNextEditorFocusRequestToken()
          }
        })
      }
      // Why: openWorkspaceEditorItem falls back to the file id when no tab exists; that is not a view.
      const view = (get().unifiedTabsByWorktree?.[editorItemWorktreeId] ?? []).find(
        (tab) => tab.id === shownId && tab.entityId === scratch.editorItemFileId
      )
      settled.result = view
        ? { fileId: scratch.editorItemFileId, viewStateId: view.id, groupId: view.groupId }
        : null
      onShown?.(settled.result)
    })
    // A tab main has yet to draw: the view the window proposed, shown once its frame is in.
    const proposedGroupId =
      pendingTabGroupId(editorItemViewStateId) ?? scratch.editorItemTargetGroupId
    const proposed = proposedGroupId
      ? {
          fileId: scratch.editorItemFileId,
          viewStateId: editorItemViewStateId,
          groupId: proposedGroupId
        }
      : null
    return { fileId: scratch.editorItemFileId, result: settled.ran ? settled.result : proposed }
  }

  const isStillOpen = (candidate: OpenFile): boolean =>
    openFileIndex(get().openFiles).has(candidate.id)
  const pendingOpens = new Map<string, symbol>()
  return {
    openFile: (file, options) => {
      const workspaceId = options?.placementWorkspaceId ?? file.worktreeId
      const selects = options?.selection !== 'none'
      if (selects) {
        pendingOpens.delete(workspaceId)
      }
      const candidates = editorFileAliasCandidates(get(), file, options)
      if (!candidates) {
        return open(file, options, null).fileId
      }
      const request = Symbol()
      if (selects) {
        pendingOpens.set(workspaceId, request)
      }
      const start = get()
      const preview = resolveEditorPreviewIntent(start, options?.preview)
      const targetGroupId = resolveEditorOpenTargetGroupId(
        start,
        workspaceId,
        options?.targetGroupId
      )
      const group = start.activeGroupIdByWorktree[workspaceId]
      const activeTab = start.getActiveTab(workspaceId)?.id
      const activeFile = start.activeFileIdByWorktree[workspaceId]
      const activeType = start.activeTabTypeByWorktree[workspaceId]
      const activeWorktree = start.activeWorktreeId
      const stillSelecting = () => {
        const current = get()
        return (
          selects &&
          pendingOpens.get(workspaceId) === request &&
          current.activeFileIdByWorktree[workspaceId] === activeFile &&
          current.activeTabTypeByWorktree[workspaceId] === activeType &&
          current.activeGroupIdByWorktree[workspaceId] === group &&
          current.activeWorktreeId === activeWorktree &&
          current.getActiveTab(workspaceId)?.id === activeTab
        )
      }
      const verifying = findEditorFileAlias(
        file,
        candidates,
        () => !preview || stillSelecting(),
        isStillOpen
      )
      return verifying.then((alias) => {
        const background = !stillSelecting()
        if (pendingOpens.get(workspaceId) === request) {
          pendingOpens.delete(workspaceId)
        }
        // A delayed open must not replace the preview or focus the editor after the user moved on.
        if (preview && background) {
          return undefined
        }
        const placement: OpenFileOptions = {
          ...options,
          targetGroupId: get().groupsByWorktree[workspaceId]?.some(
            (group) => group.id === targetGroupId
          )
            ? targetGroupId
            : undefined,
          ...(background ? { selection: 'none', focusEditor: false, preview: false } : {})
        }
        const opened = open(file, placement, null, undefined, alias)
        if (background && !preview) {
          get().makePreviewFilePermanent(opened.fileId, opened.result?.viewStateId)
        }
        return background && options?.requireSelectionForResult ? undefined : opened.fileId
      })
    },
    openFileForLink: (file, options, intent, onShown, isCurrentRequest) => {
      pendingOpens.delete(options?.placementWorkspaceId ?? file.worktreeId)
      const candidates = editorFileAliasCandidates(get(), file, options)
      const show = (alias?: OpenFile) =>
        open(
          file,
          { ...options, focusEditor: true },
          intent,
          (result) => {
            // Why: created and reused views must land identically; creating in another group leaves focus behind.
            if (result) {
              get().focusGroup?.(file.worktreeId, result.groupId)
            }
            onShown?.(result)
          },
          alias
        ).result
      if (!candidates) {
        return show()
      }
      const isCurrent = isCurrentRequest ?? (() => true)
      return findEditorFileAlias(file, candidates, isCurrent, isStillOpen).then((alias) =>
        isCurrent() ? show(alias) : null
      )
    }
  }
}
