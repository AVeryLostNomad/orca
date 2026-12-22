import type { EditorDraft } from '../../../../../../shared/workspace-layout/persistence/workspace-layout-beside'
import type { PersistedOpenFile } from '../../../../../../shared/workspace-session/workspace-session-state-types'
import type { AppState } from '../../../types'
import type { HydratedWorkingDocumentResolver } from '../actions/hydrated-working-document'
import type { OpenFile } from '../types/open-file'
import {
  workingDocumentViewIdsOfFile,
  type WorkingDocumentViewState
} from '../working-document-state'

type DocumentRecords = Pick<AppState, 'workingDocuments' | 'workingDocumentIdsByTab'>

/** The documents of `fileIds`' views, and every unsaved one no replaced view holds. */
export function workingDocumentsOfKeptFiles(
  current: WorkingDocumentViewState,
  fileIds: ReadonlySet<string>
): DocumentRecords {
  const keptViewIds = new Set(
    [...fileIds].flatMap((fileId) => workingDocumentViewIdsOfFile(current, fileId))
  )
  const workingDocumentIdsByTab: AppState['workingDocumentIdsByTab'] = {}
  const keptDocumentIds = new Set<string>()
  const replacedDocumentIds = new Set<string>()
  for (const [viewId, documentIds] of Object.entries(current.workingDocumentIdsByTab)) {
    const kept = keptViewIds.has(viewId)
    if (kept) {
      workingDocumentIdsByTab[viewId] = documentIds
    }
    for (const documentId of documentIds) {
      ;(kept ? keptDocumentIds : replacedDocumentIds).add(documentId)
    }
  }
  return {
    workingDocuments: Object.fromEntries(
      Object.entries(current.workingDocuments).filter(
        ([id, document]) =>
          keptDocumentIds.has(id) || (document.isDirty && !replacedDocumentIds.has(id))
      )
    ),
    workingDocumentIdsByTab
  }
}

/** Marks `openFile` dirty with the unsaved text it was saved with, and adds the document holding it. */
export function restoreDirtyDraft(
  openFile: OpenFile,
  persisted: PersistedOpenFile & { dirtyDraftContent: string },
  resolveDirtyDocument: HydratedWorkingDocumentResolver | null,
  restored: DocumentRecords & { restoredDrafts: Record<string, EditorDraft> }
): void {
  openFile.isDirty = true
  restored.restoredDrafts[openFile.id] = {
    dirtyDraftContent: persisted.dirtyDraftContent,
    ...(persisted.lastKnownDiskSignature === undefined
      ? {}
      : { lastKnownDiskSignature: persisted.lastKnownDiskSignature })
  }
  const resolved = resolveDirtyDocument?.(openFile, persisted)
  if (resolved) {
    restored.workingDocuments[resolved.document.id] ??= resolved.document
    restored.workingDocumentIdsByTab[openFile.id] = [resolved.document.id]
    if (resolved.operationProvenance) {
      openFile.operationProvenance = resolved.operationProvenance
    }
  }
}
