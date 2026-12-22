import type { WorkingDocument, WorkingDocumentId } from '@/store/slices/editor/working-document'
import { findWorktreeById } from '@/store/github/refresh/worktree-refresh'
import { documentSaveGrant, documentSaveTab, writeDocumentFile } from './editor-document-save-grant'
import { editorTabFileAccess } from '@/lib/files/access/local-file-access'
import { getEditorFileOperationContext } from '@/lib/editor/file-operations/editor-file-operation-owner'
import { EditorSaveDiscardedError } from './save/flush/editor-discard-epoch'
import {
  ORCA_EDITOR_DOCUMENT_SAVED_EVENT,
  type EditorDocumentSavedDetail
} from './autosave/editor-autosave'
import {
  clearSelfWrite,
  recordSelfWrite,
  SELF_WRITE_REMOTE_TTL_MS
} from './external-changes/editor-self-write-registry'
import { getWrittenContentDiskSignature } from '../../../../shared/file-write/disk-baseline-signature'
import {
  EDITOR_NOT_SAVED_MESSAGE,
  EDITOR_NOT_UTF8_SAVE_MESSAGE,
  EDITOR_STALE_SAVE_MESSAGE,
  type EditorSaveTrigger
} from './editor-save-refusal'
import {
  pauseAutosaveForNonUtf8Document,
  resumeAutosaveForNonUtf8Document
} from './autosave/editor-non-utf8-autosave-pause'
import type {
  FileWriteDiskConflict,
  FileWriteDiskPrecondition,
  FileWriteResult
} from '../../../../shared/file-write/file-write-disk-precondition'
import { trackExternalChangeConflictAction } from './external-changes/editor-external-change-telemetry'
import { hasDocumentBytesDraft, saveEditorBytesDraft } from './save/bytes/editor-bytes-documents'
import { savesFinalNewline, withFinalNewline } from './save/transforms/editor-final-newline'
import { editorSaveTransform } from './save/transforms/editor-save-transform-pipeline'
import type { RuntimeFileOperationArgs } from '@/runtime/files/runtime-file-client-types'
import type { AppStoreApi } from './save/queue/editor-save-queue-contract'

// Keep My Edits restamps the baseline from a disk read; saves wait for it, and a newer write wins.
const pendingBaselineRestamps = new Map<WorkingDocumentId, Promise<void>>()
const supersededBaselineRestamps = new Set<WorkingDocumentId>()

/** Registers Keep My Edits' disk read so saves of the document wait for its new baseline. */
export function trackDocumentBaselineRestamp(
  documentId: WorkingDocumentId,
  restamp: Promise<void>
): void {
  const tracked = restamp.catch(() => undefined)
  pendingBaselineRestamps.set(documentId, tracked)
  supersededBaselineRestamps.delete(documentId)
  void tracked.then(() => {
    if (pendingBaselineRestamps.get(documentId) === tracked) {
      pendingBaselineRestamps.delete(documentId)
      supersededBaselineRestamps.delete(documentId)
    }
  })
}

/** True once a write landed after the Keep read started; that read must not restamp over it. */
export function isDocumentBaselineRestampSuperseded(documentId: WorkingDocumentId): boolean {
  return supersededBaselineRestamps.has(documentId)
}

function noteDocumentBaselineWrite(documentId: WorkingDocumentId): void {
  if (pendingBaselineRestamps.has(documentId)) {
    supersededBaselineRestamps.add(documentId)
  }
}

export function waitForDocumentBaselineRestamp(documentId: WorkingDocumentId): Promise<void> {
  return pendingBaselineRestamps.get(documentId) ?? Promise.resolve()
}

/** Only Overwrite skips the disk guard; Convert alone may replace bytes that aren't valid UTF-8. */
function documentSavePrecondition(
  baseline: string | undefined,
  trigger: EditorSaveTrigger
): FileWriteDiskPrecondition | undefined {
  if (trigger === 'overwrite' || baseline === undefined) {
    return undefined
  }
  return {
    expectedSignature: baseline,
    // Autosave must not resurrect deleted files; explicit saves may.
    allowMissing: trigger !== 'autosave',
    ...(trigger === 'convert' ? {} : { requireLosslessUtf8: true })
  }
}

/** Refusals raise the conflict banner or the UTF-8 pause; an explicit save also throws. */
function refuseDocumentWrite(
  store: AppStoreApi,
  document: WorkingDocument,
  trigger: EditorSaveTrigger,
  diskConflict: FileWriteDiskConflict
): void {
  if (diskConflict === 'not-utf8') {
    // Why: an explicit save asks to convert instead; only autosave pauses (and says so once).
    if (trigger !== 'autosave') {
      throw new Error(EDITOR_NOT_UTF8_SAVE_MESSAGE)
    }
    pauseAutosaveForNonUtf8Document(document)
    return
  }
  // Why: disk moved under unsaved edits; surface the conflict banner instead of clobbering it.
  store.getState().setWorkingDocumentExternalState(document.id, {
    externalMutation: diskConflict === 'missing' ? 'deleted' : 'changed'
  })
  if (trigger !== 'autosave') {
    throw new Error(EDITOR_STALE_SAVE_MESSAGE)
  }
}

/** The text this save writes: formatters, then plugins, then the final newline. */
async function documentSaveText(
  store: AppStoreApi,
  document: WorkingDocument,
  context: RuntimeFileOperationArgs,
  trigger: EditorSaveTrigger,
  content: string,
  assertStillQueued: () => void
): Promise<string> {
  const text =
    (await editorSaveTransform(store, document, context, trigger, content, assertStillQueued)) ??
    content
  const state = store.getState()
  if (trigger === 'restart' || !savesFinalNewline(state, document, text)) {
    return text
  }
  const withNewline = withFinalNewline(document, text)
  // Edits typed while a formatter ran keep the document; the newline still reaches the file.
  if (state.workingDocuments[document.id]?.content === text) {
    state.setWorkingDocumentContent(document.id, withNewline)
  }
  return withNewline
}

/** Guarded write of a document's text or its editor's own bytes. */
export async function writeWorkingDocument(
  store: AppStoreApi,
  document: WorkingDocument,
  trigger: EditorSaveTrigger,
  /** Checked at the last moment before bytes are sent; false drops the write silently. */
  isStillQueued: () => boolean
): Promise<void> {
  const documentId = document.id
  const { target } = document
  const operationContext = (): ReturnType<typeof getEditorFileOperationContext> => {
    const state = store.getState()
    return getEditorFileOperationContext(
      state,
      {
        worktreeId: target.worktreeId,
        filePath: target.filePath,
        runtimeEnvironmentId: target.owner.runtimeEnvironmentId,
        externalSshTargetId: target.externalSshTargetId,
        operationProvenance: target.operationProvenance
      },
      findWorktreeById(state, target.worktreeId)?.path ?? null
    )
  }
  const fileContext = operationContext()
  // Host checks, formatters and plugins await; a discard, quiesce or host change meanwhile must still prevent the write.
  const assertStillQueued = (): void => {
    if (!isStillQueued()) {
      throw new EditorSaveDiscardedError()
    }
    operationContext()
  }
  // The tab carries the file authority: a user-named path or a host grant outside every workspace.
  const tab = documentSaveTab(store.getState(), document)
  if (hasDocumentBytesDraft(documentId)) {
    const result = await saveEditorBytesDraft(
      store.getState,
      document,
      tab,
      fileContext,
      trigger,
      assertStillQueued
    )
    if (result === 'missing' || result === 'changed') {
      refuseDocumentWrite(store, document, trigger, result)
    } else if (result === 'unserialized' && trigger !== 'autosave') {
      throw new Error(EDITOR_NOT_SAVED_MESSAGE)
    }
    return
  }
  if (document.content === undefined) {
    return
  }
  let contentToSave: string
  try {
    contentToSave = await documentSaveText(
      store,
      document,
      fileContext,
      trigger,
      document.content,
      assertStillQueued
    )
    assertStillQueued()
  } catch (error) {
    if (error instanceof EditorSaveDiscardedError) {
      return
    }
    throw error
  }
  // Read after the transforms' await: a reload or Keep My Edits meanwhile may have moved the baseline.
  const live = store.getState().workingDocuments[documentId] ?? document
  // Why: a document without a known disk version can't be guarded; refuse instead of writing unchecked.
  if (live.lastKnownDiskSignature === undefined && trigger !== 'overwrite') {
    if (trigger === 'autosave') {
      return
    }
    store.getState().setWorkingDocumentExternalState(documentId, { externalMutation: 'changed' })
    throw new Error(EDITOR_STALE_SAVE_MESSAGE)
  }
  const remoteWrite = Boolean(fileContext.connectionId || target.owner.runtimeEnvironmentId)
  recordSelfWrite(documentId, contentToSave, remoteWrite ? SELF_WRITE_REMOTE_TTL_MS : undefined)
  let writeResult: FileWriteResult
  try {
    writeResult = await writeDocumentFile(
      fileContext,
      target.filePath,
      contentToSave,
      editorTabFileAccess(store.getState(), tab),
      documentSavePrecondition(live.lastKnownDiskSignature, trigger),
      assertStillQueued,
      documentSaveGrant(tab, fileContext, () => store.getState())
    )
  } catch (error) {
    clearSelfWrite(documentId)
    if (error instanceof EditorSaveDiscardedError) {
      return
    }
    throw error
  }
  if (!writeResult.ok) {
    clearSelfWrite(documentId)
    refuseDocumentWrite(store, document, trigger, writeResult.diskConflict)
    return
  }

  if (trigger !== 'autosave') {
    // A confirmed explicit write leaves UTF-8 text on disk, lifting any autosave pause.
    resumeAutosaveForNonUtf8Document(documentId)
  }
  noteDocumentBaselineWrite(documentId)
  if (writeResult.unchanged) {
    // The disk already held this text, so no watcher echo will follow.
    clearSelfWrite(documentId)
  }
  const nextState = store.getState()
  const savedDocument = nextState.workingDocuments[documentId]
  if (!savedDocument) {
    return
  }
  if (savedDocument.externalMutation === 'changed') {
    trackExternalChangeConflictAction(savedDocument, 'save_overwrite')
  }
  // Why written-content signature: lone surrogates land on disk as U+FFFD.
  nextState.commitWorkingDocumentSave(
    documentId,
    contentToSave,
    getWrittenContentDiskSignature(contentToSave)
  )
  window.dispatchEvent(
    new CustomEvent<EditorDocumentSavedDetail>(ORCA_EDITOR_DOCUMENT_SAVED_EVENT, {
      detail: {
        documentId,
        owner: savedDocument.target.owner,
        filePath: savedDocument.target.filePath,
        content: contentToSave
      }
    })
  )
}
