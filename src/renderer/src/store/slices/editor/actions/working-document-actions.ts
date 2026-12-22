import {
  diskBaselineSignatureLength,
  getDiskBaselineSignature
} from '../../../../../../shared/file-write/disk-baseline-signature'
import type { EditorGet, EditorSet } from '../types/editor-set-get'
import type { WorkingDocument, WorkingDocumentId } from '../working-document'
import { previewEditorTabsOf } from '../tabs/editor-tab-layout-owner'
import {
  openFileIdsOfWorkingDocument,
  openFilesWithDirtyBadges,
  type FrameEditorDraftBaseline,
  type WorkingDocumentState,
  type WorkingDocumentViewState
} from '../working-document-state'
import { createWorkingDocumentMembershipActions } from './working-document-membership-actions'

/** An edit keeps the preview tabs showing the document, as a double click would. */
function keepEditedPreviews(get: EditorGet, id: WorkingDocumentId, becameDirty: boolean): void {
  for (const fileId of openFileIdsOfWorkingDocument(get(), id)) {
    // The first edit also keeps a preview main has yet to draw.
    if (becameDirty || previewEditorTabsOf(get().unifiedTabsByWorktree, fileId).length > 0) {
      get().makePreviewFilePermanent(fileId)
    }
  }
}

/** Marks the frame baselines of every view of `id` as edited here, so a late frame can't undo it. */
function frameBaselinesEditedHere(
  state: WorkingDocumentViewState & Pick<WorkingDocumentState, 'frameEditorDraftsByFileId'>,
  id: WorkingDocumentId
): Partial<Pick<WorkingDocumentState, 'frameEditorDraftsByFileId'>> {
  const baselines = state.frameEditorDraftsByFileId
  if (!Object.values(baselines).some((baseline) => !baseline.locallyEdited)) {
    return {}
  }
  let next: Record<string, FrameEditorDraftBaseline> | null = null
  for (const fileId of openFileIdsOfWorkingDocument(state, id)) {
    const baseline = baselines[fileId]
    if (baseline && !baseline.locallyEdited) {
      next ??= { ...baselines }
      next[fileId] = { draft: baseline.draft, locallyEdited: true }
    }
  }
  return next ? { frameEditorDraftsByFileId: next } : {}
}

export function createWorkingDocumentState(set: EditorSet, get: EditorGet): WorkingDocumentState {
  return {
    workingDocuments: {},
    workingDocumentIdsByTab: {},
    frameEditorDraftsByFileId: {},
    ...createWorkingDocumentMembershipActions(set),
    setWorkingDocumentLoadState: (id, expectedRevision, loadState, loadError) =>
      set((state) => {
        const document = state.workingDocuments[id]
        if (!document || document.revision !== expectedRevision || document.isDirty) {
          return state
        }
        return {
          workingDocuments: {
            ...state.workingDocuments,
            [id]: {
              ...document,
              loadState,
              writable: false,
              ...(loadState === 'error' && loadError ? { loadError } : {})
            }
          }
        }
      }),
    acceptWorkingDocumentLoad: (id, expectedRevision, content, diskSignature, writable = true) =>
      set((state) => {
        const document = state.workingDocuments[id]
        if (!document || document.revision !== expectedRevision || document.isDirty) {
          return state
        }
        const next: WorkingDocument = {
          ...document,
          content,
          revision: document.revision + 1,
          ...(diskSignature === undefined ? {} : { lastKnownDiskSignature: diskSignature }),
          isDirty: false,
          loadState: 'ready',
          loadError: undefined,
          writable
        }
        return {
          workingDocuments: { ...state.workingDocuments, [id]: next }
        }
      }),
    discardWorkingDocumentEdits: (id, content, diskSignature) =>
      set((state) => {
        const document = state.workingDocuments[id]
        if (!document) {
          return state
        }
        const workingDocuments = {
          ...state.workingDocuments,
          [id]: {
            ...document,
            content,
            revision: document.revision + 1,
            ...(diskSignature === undefined ? {} : { lastKnownDiskSignature: diskSignature }),
            isDirty: false,
            loadState: 'ready' as const,
            loadError: undefined,
            writable: true,
            externalMutation: undefined,
            pendingDiskBaselineVerification: undefined,
            pendingLiveDiskVerification: undefined
          }
        }
        return {
          workingDocuments,
          openFiles: openFilesWithDirtyBadges(state, workingDocuments),
          ...frameBaselinesEditedHere(state, id)
        }
      }),
    restoreWorkingDocumentDraft: (id, content, diskSignature) =>
      set((state) => {
        const document = state.workingDocuments[id]
        if (!document) {
          return state
        }
        const workingDocuments = {
          ...state.workingDocuments,
          [id]: {
            ...document,
            content,
            revision: document.revision + 1,
            lastKnownDiskSignature: diskSignature,
            isDirty: true,
            loadState: 'ready' as const,
            loadError: undefined,
            writable: true
          }
        }
        return {
          workingDocuments,
          openFiles: openFilesWithDirtyBadges(state, workingDocuments)
        }
      }),
    setWorkingDocumentHeldDirty: (id, isDirty) => {
      let endsPreview = false
      set((state) => {
        const document = state.workingDocuments[id]
        if (!document || document.isDirty === isDirty) {
          return state
        }
        endsPreview = isDirty
        const workingDocuments = {
          ...state.workingDocuments,
          [id]: { ...document, isDirty, revision: document.revision + 1 }
        }
        return {
          workingDocuments,
          openFiles: openFilesWithDirtyBadges(state, workingDocuments),
          ...frameBaselinesEditedHere(state, id)
        }
      })
      if (endsPreview) {
        keepEditedPreviews(get, id, true)
      }
    },
    setWorkingDocumentDiskBaseline: (id, diskSignature) =>
      set((state) => {
        const document = state.workingDocuments[id]
        if (!document || document.lastKnownDiskSignature === diskSignature) {
          return state
        }
        return {
          workingDocuments: {
            ...state.workingDocuments,
            [id]: {
              ...document,
              ...(diskSignature === undefined
                ? { lastKnownDiskSignature: undefined }
                : { lastKnownDiskSignature: diskSignature })
            }
          }
        }
      }),
    setWorkingDocumentContent: (id, content) => {
      let dirtyBefore: boolean | null = null
      set((state) => {
        const document = state.workingDocuments[id]
        if (
          !document ||
          !document.writable ||
          document.loadState !== 'ready' ||
          (document.content === content && !document.isDirty)
        ) {
          return state
        }
        // The signature embeds the length: a length change is dirty without hashing the whole file per keystroke.
        const baselineLength =
          document.lastKnownDiskSignature === undefined
            ? null
            : diskBaselineSignatureLength(document.lastKnownDiskSignature)
        const isDirty =
          document.lastKnownDiskSignature === undefined ||
          (baselineLength !== null && baselineLength !== content.length) ||
          getDiskBaselineSignature(content) !== document.lastKnownDiskSignature
        // The same text still settles a dirty mark held for an edit that came to nothing.
        if (document.content === content && document.isDirty === isDirty) {
          return state
        }
        const workingDocuments = {
          ...state.workingDocuments,
          [id]: {
            ...document,
            content,
            revision: document.revision + 1,
            isDirty
          }
        }
        dirtyBefore = isDirty ? document.isDirty : null
        return {
          workingDocuments,
          openFiles: openFilesWithDirtyBadges(state, workingDocuments),
          ...frameBaselinesEditedHere(state, id)
        }
      })
      if (dirtyBefore !== null) {
        keepEditedPreviews(get, id, !dirtyBefore)
      }
    },
    commitWorkingDocumentSave: (id, savedContent, savedSignature) =>
      set((state) => {
        const document = state.workingDocuments[id]
        if (!document) {
          return state
        }
        const hasLaterEdit = document.content !== savedContent
        const next: WorkingDocument = {
          ...document,
          ...(savedSignature === undefined ? {} : { lastKnownDiskSignature: savedSignature }),
          isDirty: hasLaterEdit,
          externalMutation: undefined,
          pendingDiskBaselineVerification: undefined,
          pendingLiveDiskVerification: undefined
        }
        const workingDocuments = { ...state.workingDocuments, [id]: next }
        return {
          workingDocuments,
          openFiles: openFilesWithDirtyBadges(state, workingDocuments),
          ...frameBaselinesEditedHere(state, id)
        }
      }),
    setWorkingDocumentExternalState: (id, patch) =>
      set((state) => {
        const document = state.workingDocuments[id]
        if (!document) {
          return state
        }
        const next = { ...document, ...patch }
        if (
          next.externalMutation === document.externalMutation &&
          next.pendingDiskBaselineVerification === document.pendingDiskBaselineVerification &&
          next.pendingLiveDiskVerification === document.pendingLiveDiskVerification &&
          next.pendingOwnerMigration === document.pendingOwnerMigration &&
          next.pendingSelfMoveEcho === document.pendingSelfMoveEcho
        ) {
          return state
        }
        return { workingDocuments: { ...state.workingDocuments, [id]: next } }
      })
  }
}
