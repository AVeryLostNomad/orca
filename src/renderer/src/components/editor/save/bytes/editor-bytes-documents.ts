import type { AppState } from '@/store/types'
import { useAppStore } from '@/store/index'
import type { WorkingDocument, WorkingDocumentId } from '@/store/slices/editor/working-document'
import { getWorkingDocumentForFile } from '@/store/slices/editor/working-document-state'
import { editorTabFileAccess } from '@/lib/files/access/local-file-access'
import type { RuntimeFileOperationArgs } from '@/runtime/files/runtime-file-client-types'
import { writeRuntimeFileBytes } from '@/runtime/files/mutations/runtime-file-bytes-write'
import type { CustomEditorBinaryDocument } from '../../plugin-editors/plugin-custom-editor-host-types'
import { canAutoSaveWorkingDocument } from '../../autosave/editor-autosave'
import type { EditorSaveTrigger } from '../../editor-save-refusal'
import {
  clearSelfWrite,
  recordSelfWrite,
  SELF_WRITE_REMOTE_TTL_MS
} from '../../external-changes/editor-self-write-registry'
import { EditorSaveDiscardedError } from '../flush/editor-discard-epoch'
import { bytesDocumentBoxes, type BytesDocumentBox } from './editor-bytes-document-boxes'

const listeners = new Set<() => void>()
// Per document: the mounted view holding edits it has not yet serialized into the draft.
const editingViews = new Map<WorkingDocumentId, symbol>()
const mountedViews = new Map<WorkingDocumentId, number>()
let unsubscribeStore: (() => void) | null = null
// Why: boxes change outside the store, so a store write that leaves documents alone may still need a sweep.
let boxesChangedSinceSweep = false

function notifyListeners(): void {
  for (const listener of listeners) {
    listener()
  }
}

function notify(): void {
  boxesChangedSinceSweep = true
  notifyListeners()
}

/** Drops a draft once its document is clean (saved, reverted, discarded) and the entry once it closes. */
function dropSettledDrafts(state: AppState, previous: AppState): void {
  if (!boxesChangedSinceSweep && state.workingDocuments === previous.workingDocuments) {
    return
  }
  boxesChangedSinceSweep = false
  let changed = false
  for (const [documentId, box] of bytesDocumentBoxes) {
    const document = state.workingDocuments[documentId]
    if (!document) {
      bytesDocumentBoxes.delete(documentId)
      mountedViews.delete(documentId)
      changed = true
    } else if (box.current.draft && !document.isDirty) {
      box.current = { ...box.current, draft: null }
      changed = true
    }
  }
  for (const documentId of editingViews.keys()) {
    if (!state.workingDocuments[documentId]?.isDirty) {
      editingViews.delete(documentId)
      changed = true
    }
  }
  if (bytesDocumentBoxes.size === 0 && editingViews.size === 0) {
    unsubscribeStore?.()
    unsubscribeStore = null
  }
  if (changed) {
    notifyListeners()
  }
}

export async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function subscribeEditorBytes(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function documentIdOf(fileId: string): WorkingDocumentId | undefined {
  return getWorkingDocumentForFile(useAppStore.getState(), fileId)?.id
}

function bytesBoxOf(fileId: string): BytesDocumentBox | undefined {
  const documentId = documentIdOf(fileId)
  return documentId && bytesDocumentBoxes.get(documentId)
}

/** The document the editor shows: the unsaved edit, else the bytes on disk. */
export function editorBytesDocument(fileId: string): CustomEditorBinaryDocument | null {
  const document = bytesBoxOf(fileId)?.current
  return document ? (document.draft ?? document.saved) : null
}

/** The bytes just read from disk; a pending edit survives so a reload never drops it. */
export function loadEditorBytes(
  fileId: string,
  saved: CustomEditorBinaryDocument,
  savedSha256: string,
  /** `editorBytesEdits` when the read started. */
  editsAtRead: number | undefined
): void {
  const documentId = documentIdOf(fileId)
  if (!documentId) {
    return
  }
  unsubscribeStore ??= useAppStore.subscribe(dropSettledDrafts)
  const own = bytesDocumentBoxes.get(documentId)
  if (!own) {
    bytesDocumentBoxes.set(documentId, { current: { saved, savedSha256, draft: null }, edits: 0 })
    notify()
    return
  }
  const existing = own.current
  // Why: an edit, save or other view's read since this read started is newer than what it returns.
  if (own.edits !== editsAtRead) {
    return
  }
  // Why keep the draft's baseline: a later read must not vouch for bytes the edit never saw.
  // Why keep unchanged bytes: a new object resends the document, so an edit in flight conflicts.
  if (
    !existing.draft &&
    (existing.savedSha256 !== savedSha256 || existing.saved.fileType !== saved.fileType)
  ) {
    own.current = { saved, savedSha256, draft: null }
    notify()
  }
}

export function setEditorBytesDraft(fileId: string, draft: CustomEditorBinaryDocument): void {
  const documentId = documentIdOf(fileId)
  const box = documentId && bytesDocumentBoxes.get(documentId)
  if (!box) {
    return
  }
  box.current = { ...box.current, draft }
  box.edits += 1
  useAppStore.getState().setWorkingDocumentHeldDirty(documentId, true)
  notify()
}

/**
 * Marks the document dirty with edits `view` holds and hands over as a draft when flushed; while it
 * holds them no other view of the file may edit. False when another view already holds edits.
 */
export function holdEditorBytesEdits(fileId: string, view: symbol): boolean {
  const documentId = documentIdOf(fileId)
  if (!documentId) {
    return false
  }
  const holder = editingViews.get(documentId)
  if (holder && holder !== view) {
    return false
  }
  unsubscribeStore ??= useAppStore.subscribe(dropSettledDrafts)
  editingViews.set(documentId, view)
  useAppStore.getState().setWorkingDocumentHeldDirty(documentId, true)
  notify()
  return true
}

export function releaseEditorBytesEdits(fileId: string, view: symbol): void {
  const documentId = documentIdOf(fileId)
  if (documentId && editingViews.get(documentId) === view) {
    editingViews.delete(documentId)
    notify()
  }
}

export function editorBytesEditingView(fileId: string): symbol | null {
  const documentId = documentIdOf(fileId)
  return (documentId && editingViews.get(documentId)) ?? null
}

/** Counts a mounted view, so split panes on one file share its bytes until the last one leaves. */
export function retainEditorBytes(fileId: string): void {
  const documentId = documentIdOf(fileId)
  if (documentId) {
    mountedViews.set(documentId, (mountedViews.get(documentId) ?? 0) + 1)
  }
}

/** The last view unmounting with nothing unsaved frees the bytes; the next mount reads them again. */
export function releaseEditorBytes(fileId: string): void {
  const documentId = documentIdOf(fileId)
  if (!documentId) {
    return
  }
  const remaining = (mountedViews.get(documentId) ?? 1) - 1
  if (remaining > 0) {
    mountedViews.set(documentId, remaining)
    return
  }
  mountedViews.delete(documentId)
  const box = bytesDocumentBoxes.get(documentId)
  if (box && box.current.draft === null && !editingViews.has(documentId)) {
    bytesDocumentBoxes.delete(documentId)
    notify()
  }
}

export function editorBytesEdits(fileId: string): number | undefined {
  return bytesBoxOf(fileId)?.edits
}

export function hasEditorBytesDraft(fileId: string): boolean {
  const documentId = documentIdOf(fileId)
  return documentId !== undefined && hasDocumentBytesDraft(documentId)
}

export function hasDocumentBytesDraft(documentId: WorkingDocumentId): boolean {
  return Boolean(bytesDocumentBoxes.get(documentId)?.current.draft) || editingViews.has(documentId)
}

/** Whether the document holds edits a save can write: loaded text, or an editor's own bytes. */
export function isSaveableWorkingDocument(document: WorkingDocument): boolean {
  return canAutoSaveWorkingDocument(document) || hasDocumentBytesDraft(document.id)
}

/** `unserialized`: a view still holds edits it never handed over, so nothing written would be the latest. */
export type EditorBytesSaveResult = 'written' | 'discarded' | 'unserialized' | 'missing' | 'changed'

/** Writes the document's unsaved bytes, guarded by the hash of the bytes the edit started from. */
export async function saveEditorBytesDraft(
  getState: () => AppState,
  document: WorkingDocument,
  file: Parameters<typeof editorTabFileAccess>[1],
  context: RuntimeFileOperationArgs,
  trigger: EditorSaveTrigger,
  /** Checked at the last moment before the write; throws to drop it. */
  assertStillQueued: () => void
): Promise<EditorBytesSaveResult> {
  const documentId = document.id
  const { filePath, owner } = document.target
  const box = bytesDocumentBoxes.get(documentId)
  const bytes = box?.current
  const draft = bytes?.draft
  if (!box || !bytes || !draft) {
    return editingViews.has(documentId) ? 'unserialized' : 'written'
  }
  // Stamp before writing so the watcher's echo of this save is not taken as an outside change.
  recordSelfWrite(
    documentId,
    undefined,
    context.connectionId || owner.runtimeEnvironmentId ? SELF_WRITE_REMOTE_TTL_MS : undefined
  )
  let result
  try {
    result = await writeRuntimeFileBytes(
      context,
      filePath,
      draft.bytes,
      editorTabFileAccess(getState(), file),
      trigger === 'overwrite'
        ? {}
        : { expectedSha256: bytes.savedSha256, allowMissing: trigger !== 'autosave' },
      assertStillQueued
    )
  } catch (error) {
    clearSelfWrite(documentId)
    if (error instanceof EditorSaveDiscardedError) {
      return 'discarded'
    }
    throw error
  }
  if (!result.ok) {
    clearSelfWrite(documentId)
    return result.diskConflict === 'missing' ? 'missing' : 'changed'
  }
  const savedSha256 = await sha256Hex(draft.bytes)
  // Why look the box up again: a rename moves it to the document's new id while the write runs.
  const holder = [...bytesDocumentBoxes].find(([, held]) => held === box)?.[0]
  if (holder !== undefined) {
    // An edit made while the write ran stays unsaved, now against the bytes just written.
    const newer = box.current.draft !== draft ? box.current.draft : null
    box.current = { saved: draft, savedSha256, draft: newer }
    box.edits += 1
    const state = getState()
    state.setWorkingDocumentHeldDirty(holder, newer !== null || editingViews.has(holder))
    state.setWorkingDocumentExternalState(holder, { externalMutation: undefined })
    notify()
  }
  return 'written'
}
