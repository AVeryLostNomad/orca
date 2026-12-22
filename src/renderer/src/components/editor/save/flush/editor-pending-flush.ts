import { useAppStore } from '@/store/index'
import type { WorkingDocumentId } from '@/store/slices/editor/working-document'
import {
  getWorkingDocumentForFile,
  openFileIdsOfWorkingDocument,
  workingDocumentSiblingFileIds,
  type WorkingDocumentViewState
} from '@/store/slices/editor/working-document-state'
import {
  flushClosingEditorChanges,
  flushPendingEditorChangeAt,
  hasPendingEditorChange
} from '../../editor-pending-flush-registry'

export function flushPendingEditorChange(
  documentId: WorkingDocumentId,
  exceptSurfaceId?: string,
  options?: { autosave?: boolean }
): void {
  flushPendingEditorChangeAt(
    documentId,
    () => useAppStore.getState().workingDocuments[documentId]?.revision,
    exceptSurfaceId,
    options?.autosave === true
  )
}

export function hasPendingEditorBufferChange(
  state: WorkingDocumentViewState,
  fileId: string
): boolean {
  const document = getWorkingDocumentForFile(state, fileId)
  return document !== undefined && hasPendingEditorChange(document.id)
}

/** Before closing, flush all panes showing these files' documents; idle panes no-op and unrelated edits continue. */
export function flushClosingEditorBuffers(
  state: WorkingDocumentViewState,
  fileIds: Iterable<string>
): void {
  const documentIds = new Set<WorkingDocumentId>()
  for (const fileId of fileIds) {
    const document = getWorkingDocumentForFile(state, fileId)
    if (document) {
      documentIds.add(document.id)
    }
  }
  for (const documentId of documentIds) {
    flushClosingEditorChanges(
      documentId,
      () => useAppStore.getState().workingDocuments[documentId]?.revision
    )
  }
}

/** Resolves false when the view still holds edits it could not hand to the document. */
type FrameFlush = () => Promise<boolean>
const frameFlushes = new Map<string, Set<FrameFlush>>()

/** For editors whose pending edits live in another frame, so flushing them is a round trip. */
export function registerEditorFrameFlush(fileId: string, flush: FrameFlush): () => void {
  const entries = frameFlushes.get(fileId) ?? new Set<FrameFlush>()
  entries.add(flush)
  frameFlushes.set(fileId, entries)
  return () => {
    entries.delete(flush)
    if (!entries.size && frameFlushes.get(fileId) === entries) {
      frameFlushes.delete(fileId)
    }
  }
}

function frameFlushesOf(state: WorkingDocumentViewState, fileId: string): FrameFlush[] {
  return frameFlushes.size === 0
    ? []
    : workingDocumentSiblingFileIds(state, fileId).flatMap((id) => [
        ...(frameFlushes.get(id) ?? [])
      ])
}

/** Flushes every frame view of `fileId`'s document; false if any kept edits back, so a save must
 *  not write the document as if it were the latest. */
export async function flushEditorFrames(
  state: WorkingDocumentViewState,
  fileId: string
): Promise<boolean> {
  const flushes = frameFlushesOf(state, fileId)
  if (flushes.length === 0) {
    return true
  }
  const results = await Promise.all(flushes.map((flush) => flush().catch(() => false)))
  return results.every(Boolean)
}

export function hasWorkingDocumentFrameFlush(
  state: WorkingDocumentViewState,
  documentId: WorkingDocumentId
): boolean {
  return (
    frameFlushes.size > 0 &&
    openFileIdsOfWorkingDocument(state, documentId).some((id) => frameFlushes.has(id))
  )
}

/** Every view's pending edits, frames first since they land in the document as text edits. False
 *  when a frame kept edits back: a save must then not write the document as the latest. */
export async function flushWorkingDocumentForSave(
  getState: () => WorkingDocumentViewState,
  documentId: WorkingDocumentId,
  autosave = false
): Promise<boolean> {
  const fileId =
    frameFlushes.size > 0 ? openFileIdsOfWorkingDocument(getState(), documentId)[0] : undefined
  const framesFlushed = fileId === undefined || (await flushEditorFrames(getState(), fileId))
  flushPendingEditorChangeAt(
    documentId,
    () => getState().workingDocuments[documentId]?.revision,
    undefined,
    autosave
  )
  return framesFlushed
}

/** Whether closing `fileId` must first wait on a mounted frame view's flush. */
export function hasEditorFrameFlush(state: WorkingDocumentViewState, fileId: string): boolean {
  return frameFlushesOf(state, fileId).length > 0
}

/** Runs `run` (a close or view switch that unmounts frames) once every frame view of these files
 *  handed over its pending edits, so a dirty check sees them; synchronous when none is mounted, else
 *  `deferred` (re-check what is still open). Each flush has its own deadline, bounding the delay. */
export function runAfterEditorFramesFlush(
  state: WorkingDocumentViewState,
  fileIds: Iterable<string>,
  run: (deferred: boolean) => void
): void {
  const flushes = new Set<FrameFlush>()
  for (const fileId of fileIds) {
    for (const flush of frameFlushesOf(state, fileId)) {
      flushes.add(flush)
    }
  }
  if (flushes.size === 0) {
    run(false)
    return
  }
  void Promise.all([...flushes].map((flush) => flush().catch(() => false))).then(() => run(true))
}
