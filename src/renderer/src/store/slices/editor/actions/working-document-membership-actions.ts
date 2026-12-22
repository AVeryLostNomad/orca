import type { EditorSet } from '../types/editor-set-get'
import {
  getWorkingDocumentId,
  type WorkingDocument,
  type WorkingDocumentId
} from '../working-document'
import {
  openFilesWithDirtyBadges,
  workingDocumentViewIdsOfFile,
  type WorkingDocumentState
} from '../working-document-state'

function removeWorkingDocumentIfUnretained(
  documents: Record<WorkingDocumentId, WorkingDocument>,
  memberships: Record<string, readonly WorkingDocumentId[]>,
  id: WorkingDocumentId
): Record<WorkingDocumentId, WorkingDocument> {
  if (Object.values(memberships).some((ids) => ids.includes(id)) || documents[id]?.isDirty) {
    return documents
  }
  const { [id]: _discarded, ...remaining } = documents
  return remaining
}

/** Which tabs hold which documents: a document stays while a tab retains it or it is dirty. */
export function createWorkingDocumentMembershipActions(
  set: EditorSet
): Pick<
  WorkingDocumentState,
  'retainWorkingDocument' | 'releaseWorkingDocumentsForTab' | 'discardWorkingDocument'
> {
  return {
    retainWorkingDocument: (tabId, target) => {
      const id = getWorkingDocumentId(target.owner, target.filePath)
      set((state) => {
        const currentIds = state.workingDocumentIdsByTab[tabId] ?? []
        const hasMembership = currentIds.includes(id)
        const current = state.workingDocuments[id]
        const newlyRetainedAlwaysAutoSave = state.openFiles.some(
          (file) =>
            file.alwaysAutoSave === true &&
            workingDocumentViewIdsOfFile(state, file.id).includes(tabId)
        )
        const workingDocuments = current
          ? {
              ...state.workingDocuments,
              [id]: {
                ...current,
                // Logical identity is owner+path, not workspace/provenance generation. A second
                // retained surface refreshes its operational route without replacing content/undo.
                target,
                alwaysAutoSave: current.alwaysAutoSave || newlyRetainedAlwaysAutoSave
              }
            }
          : {
              ...state.workingDocuments,
              [id]: {
                id,
                target,
                content: undefined,
                revision: 0,
                isDirty: false,
                loadState: 'unloaded',
                writable: false,
                alwaysAutoSave: newlyRetainedAlwaysAutoSave
              }
            }
        const workingDocumentIdsByTab = {
          ...state.workingDocumentIdsByTab,
          [tabId]: hasMembership ? currentIds : [...currentIds, id]
        }
        return {
          workingDocuments,
          workingDocumentIdsByTab,
          openFiles: openFilesWithDirtyBadges(state, workingDocuments, workingDocumentIdsByTab)
        }
      })
      return id
    },
    releaseWorkingDocumentsForTab: (tabId) =>
      set((state) => {
        if (!(tabId in state.workingDocumentIdsByTab)) {
          return state
        }
        const { [tabId]: released, ...workingDocumentIdsByTab } = state.workingDocumentIdsByTab
        let workingDocuments = state.workingDocuments
        for (const id of released) {
          workingDocuments = removeWorkingDocumentIfUnretained(
            workingDocuments,
            workingDocumentIdsByTab,
            id
          )
        }
        return {
          workingDocuments,
          workingDocumentIdsByTab,
          openFiles: openFilesWithDirtyBadges(state, workingDocuments, workingDocumentIdsByTab)
        }
      }),
    discardWorkingDocument: (id) =>
      set((state) => {
        const document = state.workingDocuments[id]
        if (!document) {
          return state
        }
        const workingDocuments = {
          ...state.workingDocuments,
          [id]: { ...document, isDirty: false }
        }
        const pruned = removeWorkingDocumentIfUnretained(
          workingDocuments,
          state.workingDocumentIdsByTab,
          id
        )
        return {
          workingDocuments: pruned,
          openFiles: openFilesWithDirtyBadges(state, pruned)
        }
      })
  }
}
