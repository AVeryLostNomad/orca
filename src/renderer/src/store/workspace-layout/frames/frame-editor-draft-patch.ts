// Hydrate editor drafts and disk signatures carried on layout frames into working documents, clearing dropped workspaces and adopting late main updates without clobbering local typing (REVIEW-55988 H1-H4).

import type { EditorDraft } from '../../../../../shared/workspace-layout/persistence/workspace-layout-beside'
import {
  buildHydratedWorkingDocument,
  type HydratedWorkingDocumentResolver
} from '../../slices/editor/actions/hydrated-working-document'
import type { OpenFile } from '../../slices/editor/types/open-file'
import type { WorkingDocument } from '../../slices/editor/working-document'
import {
  openFilesWithDirtyBadges,
  workingDocumentViewIdsOfFile
} from '../../slices/editor/working-document-state'
import type { AppState } from '../../types'
import type { LayoutFrameSlices } from './workspace-layout-frame-slices'

type DocumentRecords = Pick<AppState, 'workingDocuments' | 'workingDocumentIdsByTab'>

export type FrameEditorDraftStoreState = Pick<AppState, 'openFiles' | 'unifiedTabsByWorktree'> &
  Partial<DocumentRecords & Pick<AppState, 'frameEditorDraftsByFileId'>>

export type FrameEditorDraftPatch = Partial<
  DocumentRecords & Pick<AppState, 'frameEditorDraftsByFileId'>
>

export type FrameEditorDraftResult = {
  readonly files: OpenFile[]
  readonly patch: FrameEditorDraftPatch
}

const resolveWithoutStore: HydratedWorkingDocumentResolver = (file, persisted) =>
  buildHydratedWorkingDocument(undefined, file, persisted)

function takesFrameDrafts(file: OpenFile): boolean {
  return file.readOnly !== true && file.mode === 'edit'
}

function frameDraftBaselineOf(
  file: OpenFile,
  editorDrafts: Readonly<Record<string, EditorDraft>>
): EditorDraft | null {
  const draft = takesFrameDrafts(file) ? editorDrafts[file.id] : undefined
  return draft?.dirtyDraftContent === undefined ? null : draft
}

function localDraftBaselineOf(document: WorkingDocument | undefined): EditorDraft | null {
  if (!document?.isDirty || document.content === undefined) {
    return null
  }
  return {
    dirtyDraftContent: document.content,
    ...(document.lastKnownDiskSignature !== undefined
      ? { lastKnownDiskSignature: document.lastKnownDiskSignature }
      : {})
  }
}

function sameDraftBaseline(a: EditorDraft | null, b: EditorDraft | null): boolean {
  if (a === null || b === null) {
    return a === b
  }
  return (
    a.dirtyDraftContent === b.dirtyDraftContent &&
    a.lastKnownDiskSignature === b.lastKnownDiskSignature
  )
}

/** Copy-on-write edits of the store's document records. */
function documentRecordEdits(before: DocumentRecords) {
  let { workingDocuments, workingDocumentIdsByTab } = before
  return {
    result: (): DocumentRecords => ({ workingDocuments, workingDocumentIdsByTab }),
    documentOf(viewIds: readonly string[]): WorkingDocument | undefined {
      const id = viewIds.map((viewId) => workingDocumentIdsByTab[viewId]?.[0]).find(Boolean)
      return id ? workingDocuments[id] : undefined
    },
    setDocument(document: WorkingDocument): void {
      workingDocuments = { ...workingDocuments, [document.id]: document }
    },
    hold(viewIds: readonly string[], id: WorkingDocument['id']): void {
      workingDocumentIdsByTab = {
        ...workingDocumentIdsByTab,
        ...Object.fromEntries(viewIds.map((viewId) => [viewId, [id]]))
      }
    },
    /** Another window or main holds what these views showed: their documents leave with the last one. */
    release(viewIds: readonly string[]): void {
      const held = viewIds.filter((viewId) => viewId in workingDocumentIdsByTab)
      if (held.length === 0) {
        return
      }
      const released = new Set(held.flatMap((viewId) => workingDocumentIdsByTab[viewId] ?? []))
      const leaving = new Set(held)
      workingDocumentIdsByTab = Object.fromEntries(
        Object.entries(workingDocumentIdsByTab).filter(([viewId]) => !leaving.has(viewId))
      )
      for (const ids of Object.values(workingDocumentIdsByTab)) {
        ids.forEach((id) => released.delete(id))
      }
      if (released.size > 0) {
        workingDocuments = { ...workingDocuments }
        released.forEach((id) => delete workingDocuments[id])
      }
    }
  }
}

export function buildLayoutFrameEditorDraftPatch(params: {
  readonly state: FrameEditorDraftStoreState
  readonly built: Pick<LayoutFrameSlices, 'openFiles' | 'editorDrafts' | 'unifiedTabsByWorktree'>
  readonly keptFiles: readonly OpenFile[]
  readonly addedFiles: readonly OpenFile[]
  readonly droppedFileIds: readonly string[]
  /** Editor tabs the frame removed; their files may still show in another. */
  readonly droppedTabIds: readonly string[]
  readonly resolveDocument?: HydratedWorkingDocumentResolver
}): FrameEditorDraftResult {
  const { state, built, keptFiles, addedFiles, droppedFileIds, droppedTabIds } = params
  const resolveDocument = params.resolveDocument ?? resolveWithoutStore
  let openFiles: OpenFile[] = [...keptFiles, ...addedFiles]
  const before: DocumentRecords = {
    workingDocuments: state.workingDocuments ?? {},
    workingDocumentIdsByTab: state.workingDocumentIdsByTab ?? {}
  }
  const documents = documentRecordEdits(before)
  let baselines = state.frameEditorDraftsByFileId

  const setBaseline = (fileId: string, next: EditorDraft | null, locallyEdited: boolean): void => {
    if (baselines === undefined) {
      return
    }
    const current = baselines[fileId]
    if (
      current !== undefined &&
      current.locallyEdited === locallyEdited &&
      sameDraftBaseline(current.draft, next)
    ) {
      return
    }
    baselines = { ...baselines, [fileId]: { draft: next, locallyEdited } }
  }

  /** Shows a frame's draft in the file's document, which its tabs (or the file until one is drawn) hold. */
  const adoptDraft = (file: OpenFile, draft: EditorDraft): void => {
    const { document } = resolveDocument(file, {
      dirtyDraftContent: draft.dirtyDraftContent ?? '',
      lastKnownDiskSignature: draft.lastKnownDiskSignature,
      runtimeEnvironmentId: file.runtimeEnvironmentId,
      alwaysAutoSave: file.alwaysAutoSave
    })
    // A document another workspace already edits keeps this window's text.
    if (!documents.result().workingDocuments[document.id]?.isDirty) {
      documents.setDocument(document)
    }
    const tabIds = workingDocumentViewIdsOfFile(built, file.id).slice(1)
    documents.hold(tabIds.length > 0 ? tabIds : [file.id], document.id)
  }

  for (const fileId of droppedFileIds) {
    documents.release(workingDocumentViewIdsOfFile(state, fileId))
  }
  documents.release(droppedTabIds)

  if (baselines !== undefined) {
    const survivingIds = new Set(openFiles.map((file) => file.id))
    if (Object.keys(baselines).some((fileId) => !survivingIds.has(fileId))) {
      baselines = Object.fromEntries(
        Object.entries(baselines).filter(([fileId]) => survivingIds.has(fileId))
      )
    }
  }

  for (const file of addedFiles) {
    const nextBaseline = frameDraftBaselineOf(file, built.editorDrafts)
    if (nextBaseline) {
      adoptDraft(file, nextBaseline)
    }
    setBaseline(file.id, nextBaseline, false)
  }

  if (keptFiles.length > 0 && built.openFiles.length > 0) {
    const builtFileById = new Map(built.openFiles.map((file) => [file.id, file]))
    const refetched = new Set<string>()
    for (const file of keptFiles) {
      const builtFile = builtFileById.get(file.id)
      if (!builtFile || !takesFrameDrafts(file)) {
        continue
      }
      const nextBaseline = frameDraftBaselineOf(builtFile, built.editorDrafts)
      const prevBaseline = baselines?.[file.id]
      const document = documents.documentOf(workingDocumentViewIdsOfFile(state, file.id))
      if (
        prevBaseline !== undefined &&
        !prevBaseline.locallyEdited &&
        sameDraftBaseline(localDraftBaselineOf(document), prevBaseline.draft) &&
        !sameDraftBaseline(nextBaseline, prevBaseline.draft)
      ) {
        if (!document) {
          if (nextBaseline) {
            adoptDraft(file, nextBaseline)
          }
        } else if (nextBaseline) {
          documents.setDocument({
            ...document,
            content: nextBaseline.dirtyDraftContent,
            lastKnownDiskSignature: nextBaseline.lastKnownDiskSignature,
            isDirty: true,
            loadState: 'ready',
            writable: true,
            revision: document.revision + 1
          })
        } else {
          // Saved or discarded elsewhere: this window's copy is clean, and rereads the file.
          documents.setDocument({
            ...document,
            lastKnownDiskSignature: undefined,
            isDirty: false,
            revision: document.revision + 1
          })
          refetched.add(file.id)
        }
        setBaseline(file.id, nextBaseline, false)
        continue
      }
      setBaseline(file.id, nextBaseline, prevBaseline?.locallyEdited ?? false)
    }
    if (refetched.size > 0) {
      openFiles = openFiles.map((file) =>
        refetched.has(file.id)
          ? { ...file, fileContentReloadNonce: (file.fileContentReloadNonce ?? 0) + 1 }
          : file
      )
    }
  }

  const patch: FrameEditorDraftPatch = {}
  const after = documents.result()
  const documentsChanged = after.workingDocuments !== before.workingDocuments
  if (documentsChanged) {
    patch.workingDocuments = after.workingDocuments
  }
  if (after.workingDocumentIdsByTab !== before.workingDocumentIdsByTab) {
    patch.workingDocumentIdsByTab = after.workingDocumentIdsByTab
  }
  if (documentsChanged || patch.workingDocumentIdsByTab) {
    // Only read to place the badges; the frame's own patch writes the tabs.
    const unifiedTabsByWorktree = { ...state.unifiedTabsByWorktree, ...built.unifiedTabsByWorktree }
    openFiles = openFilesWithDirtyBadges(
      {
        openFiles,
        workingDocumentIdsByTab: after.workingDocumentIdsByTab,
        unifiedTabsByWorktree
      },
      after.workingDocuments
    )
  }
  if (baselines !== state.frameEditorDraftsByFileId) {
    patch.frameEditorDraftsByFileId = baselines
  }
  return { files: openFiles, patch }
}
