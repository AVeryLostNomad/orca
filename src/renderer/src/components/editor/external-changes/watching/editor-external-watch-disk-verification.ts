import { useAppStore } from '@/store'
import { notifyEditorExternalFileChange } from '@/components/editor/autosave/editor-autosave'
import { getDiskBaselineSignature } from '../../../../../../shared/file-write/disk-baseline-signature'
import {
  clearSelfWrite,
  getRecentSelfWrite,
  type RecentSelfWrite
} from '@/components/editor/external-changes/editor-self-write-registry'
import { readRuntimeFileContent } from '@/runtime/files/reads/runtime-file-read-client'
import type { FileContent } from '../../loading/editor-panel-content-types'
import type { EditorExternalWatchTarget } from './editor-external-watch-targets'
import { runtimeTargetForOwnerEnvironment } from '@/runtime/rpc/targets/runtime-client-target'
import type { WorkingDocument, WorkingDocumentId } from '@/store/slices/editor/working-document'
import { markWorkingDocumentChangedOnDisk } from '@/components/editor/external-changes/editor-changed-on-disk-mark'

export type EditorExternalWatchNotification = {
  worktreeId: string
  worktreePath: string
  relativePath: string
  runtimeEnvironmentId: string | null
  allowLocalWindowsWslAliases?: true
  /** Set when a single-file watch reported this change; `worktreePath` is then the file's folder. */
  documentPath?: string
}

// Coalesce atomic-write reload bursts per owner/path to prevent EditorPanel fan-out (#826); never postpone an armed dispatch under sustained writes.
const EXTERNAL_RELOAD_DEBOUNCE_MS = 75
const pendingExternalReloads = new Map<string, EditorExternalWatchNotification>()

export function scheduleDebouncedEditorExternalReload(
  notification: EditorExternalWatchNotification
): void {
  // Why the whole path for a file watch: its relative path is a bare name that same-named files share.
  const key = `${notification.worktreeId}::${notification.runtimeEnvironmentId ?? 'client'}::${notification.documentPath ?? notification.relativePath}`
  const armed = pendingExternalReloads.has(key)
  pendingExternalReloads.set(key, notification)
  if (armed) {
    return
  }
  globalThis.setTimeout(() => {
    const latest = pendingExternalReloads.get(key)
    pendingExternalReloads.delete(key)
    if (latest) {
      notifyEditorExternalFileChange(latest)
    }
  }, EXTERNAL_RELOAD_DEBOUNCE_MS)
}

type EchoVerificationSource = Pick<EditorExternalWatchTarget, 'connectionId' | 'access'>
type EchoVerificationRead = ReturnType<typeof readRuntimeFileContent>
type EchoVerificationSlot = {
  current: EchoVerificationRead
  /** Payloads in the task that issued `current` were emitted before the read reached disk. */
  joinable: boolean
  next: EchoVerificationRead | null
}
const echoVerificationReads = new Map<string, EchoVerificationSlot>()

function beginEchoVerificationRead(
  key: string,
  read: () => EchoVerificationRead
): EchoVerificationRead {
  const current = read()
  const slot: EchoVerificationSlot = { current, joinable: true, next: null }
  echoVerificationReads.set(key, slot)
  queueMicrotask(() => {
    slot.joinable = false
  })
  const release = (): void => {
    if (echoVerificationReads.get(key) === slot && !slot.next) {
      echoVerificationReads.delete(key)
    }
  }
  current.then(release, release)
  return current
}

// Share burst echo reads, but queue one fresh read for later-task events that the in-flight disk snapshot may have missed.
// A shared document reads its own absolute path; a file outside every workspace keeps its tab's access.
export function readDocumentForEchoVerification(
  document: WorkingDocument,
  { connectionId, access }: EchoVerificationSource
): EchoVerificationRead {
  const key = [document.id, connectionId ?? '', access?.kind ?? ''].join('::')
  const read = (): EchoVerificationRead =>
    readRuntimeFileContent({
      target: runtimeTargetForOwnerEnvironment(document.target.owner.runtimeEnvironmentId),
      filePath: document.target.filePath,
      relativePath: document.target.relativePath,
      worktreeId: document.target.worktreeId,
      connectionId,
      expectedExternalSshTargetId: document.target.externalSshTargetId,
      access,
      // Why: echo checks compare an open notebook tab's disk text; they never show it raw.
      notebookLimit: true
    })
  const slot = echoVerificationReads.get(key)
  if (!slot) {
    return beginEchoVerificationRead(key, read)
  }
  if (slot.joinable) {
    return slot.current
  }
  slot.next ??= slot.current.then(
    () => beginEchoVerificationRead(key, read),
    () => beginEchoVerificationRead(key, read)
  )
  return slot.next
}

// Per-document generation so a newer disk-verification read supersedes an older one across live updates and self-move checks.
const liveDiskVerifyGeneration = new Map<WorkingDocumentId, number>()
let liveDiskVerifyCounter = 0

type LiveDiskVerifyCandidate = {
  documentId: WorkingDocumentId
  baseline: string | undefined
  generation: number
  /** Present for self-move verification; a newer move re-homing the document supersedes this verification. */
  operationId?: string
}

// Fails closed: `false` (anything but a proven match) surfaces the conflict; `null` (unread, on a resync) proves nothing.
function resolveLiveDiskVerification(
  candidate: LiveDiskVerifyCandidate,
  matchesDisk: boolean | null,
  consumeProvenance: boolean
): void {
  const { documentId, baseline, generation, operationId } = candidate
  if (liveDiskVerifyGeneration.get(documentId) !== generation) {
    return
  }
  liveDiskVerifyGeneration.delete(documentId)
  const state = useAppStore.getState()
  const document = state.workingDocuments[documentId]
  if (!document) {
    return
  }
  state.setWorkingDocumentExternalState(documentId, { pendingLiveDiskVerification: undefined })
  if (
    !document.isDirty ||
    document.externalMutation === 'changed' ||
    document.lastKnownDiskSignature !== baseline ||
    (operationId !== undefined && document.pendingSelfMoveEcho?.operationId !== operationId)
  ) {
    return
  }
  if (consumeProvenance) {
    state.setWorkingDocumentExternalState(documentId, { pendingSelfMoveEcho: undefined })
  }
  if (matchesDisk === false) {
    markWorkingDocumentChangedOnDisk(state, document, { origin: 'live' })
  }
}

function scheduleDirtyDocumentDiskVerification(
  source: EchoVerificationSource,
  document: WorkingDocument,
  opts: { operationId?: string; consumeProvenance?: boolean; resync?: boolean } = {}
): void {
  const { operationId, consumeProvenance = false, resync = false } = opts
  const generation = ++liveDiskVerifyCounter
  liveDiskVerifyGeneration.set(document.id, generation)
  const candidate: LiveDiskVerifyCandidate = {
    documentId: document.id,
    baseline: document.lastKnownDiskSignature,
    generation,
    operationId
  }
  const selfWriteBefore = getRecentSelfWrite(document.id)
  void readDocumentForEchoVerification(document, source)
    .then((result) => {
      // Why both stamps: the document's own save can land before it rebaselines, or expire during the read.
      const selfWrites = [selfWriteBefore, getRecentSelfWrite(document.id)]
      const matchesDisk = selfWrites.some((write) => write && isSelfWriteEcho(write, result))
        ? true
        : !result.isBinary &&
          candidate.baseline !== undefined &&
          getDiskBaselineSignature(result.content) === candidate.baseline
      resolveLiveDiskVerification(candidate, matchesDisk, consumeProvenance)
    })
    // Unreadable disk cannot disprove a conflict; keep it visible instead of risking silent overwrite.
    .catch(() => resolveLiveDiskVerification(candidate, resync ? null : false, consumeProvenance))
}

/** A bytes write stamps no text, so its echo is told by recency alone. */
function isSelfWriteEcho(write: RecentSelfWrite, disk: FileContent): boolean {
  return write.content === undefined || (!disk.isBinary && disk.content === write.content)
}

export function scheduleEditorChangedOnDiskMark(
  target: EditorExternalWatchTarget,
  documentIds: readonly WorkingDocumentId[]
): void {
  const state = useAppStore.getState()
  for (const documentId of documentIds) {
    const document = state.workingDocuments[documentId]
    if (!document || !document.isDirty || document.externalMutation === 'changed') {
      continue
    }
    // Verify disk differs from baseline or last save before labeling a metadata/xattr echo an external conflict.
    if (document.lastKnownDiskSignature === undefined && !getRecentSelfWrite(documentId)) {
      liveDiskVerifyGeneration.delete(documentId)
      markWorkingDocumentChangedOnDisk(state, document, { origin: 'live' })
      continue
    }
    scheduleDirtyDocumentDiskVerification(target, document)
  }
}

/** Verifies destination echoes latched before a completed editor path rekey. */
export function verifyLatchedEditorMoveDestinations(
  connectionId: string | undefined,
  documentIds: readonly WorkingDocumentId[]
): void {
  scheduleEditorSelfMoveEchoVerification({ connectionId }, documentIds, false)
}

/** `resync`: a watch reconnect check, where a failed read leaves the document to its guarded save. */
export function scheduleEditorSelfMoveEchoVerification(
  source: EchoVerificationSource,
  documentIds: readonly WorkingDocumentId[],
  consumeProvenance: boolean,
  resync = false
): void {
  const state = useAppStore.getState()
  for (const documentId of documentIds) {
    const document = state.workingDocuments[documentId]
    if (!document || !document.isDirty || document.externalMutation === 'changed') {
      continue
    }
    // Gate autosave until disk is compared so a stale baseline can't overwrite an external write.
    state.setWorkingDocumentExternalState(documentId, { pendingLiveDiskVerification: true })
    scheduleDirtyDocumentDiskVerification(source, document, {
      operationId: document.pendingSelfMoveEcho?.operationId,
      consumeProvenance,
      resync
    })
  }
}

export function scheduleSelfWriteAwareEditorExternalReload(
  target: EditorExternalWatchTarget,
  notification: EditorExternalWatchNotification,
  document: WorkingDocument,
  recentSelfWrite: RecentSelfWrite
): void {
  // Self-write TTL proves recency only; compare content so newer agent writes within it still surface.
  void readDocumentForEchoVerification(document, target)
    .then((result) => {
      if (!isSelfWriteEcho(recentSelfWrite, result)) {
        clearSelfWrite(document.id)
        scheduleDebouncedEditorExternalReload(notification)
      }
    })
    .catch(() => {
      clearSelfWrite(document.id)
      scheduleDebouncedEditorExternalReload(notification)
    })
}
