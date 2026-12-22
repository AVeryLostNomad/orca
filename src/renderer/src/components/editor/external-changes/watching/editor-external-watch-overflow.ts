import { useAppStore } from '@/store'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import {
  isWorkingDocumentFile,
  type WorkingDocument,
  type WorkingDocumentId
} from '@/store/slices/editor/working-document'
import type { EditorExternalWatchBatchPathIndex } from '@/components/editor/external-changes/editor-external-watch-path-index'
import { isExternalReloadableEditorTab } from '@/components/editor/autosave/editor-autosave'
import { forgetCombinedDiffViewBodiesForWorktree } from '@/components/editor/combined-diff/remember-view/combined-diff-view-cache'
import { isActiveMoveSourcePath } from '@/components/editor/file-ownership/editor-path-move-inflight'
import { getRuntimeTargetForFileOwner } from '@/lib/files/access/file-owner-runtime-target'
import { runtimePathsExist } from '@/runtime/files/metadata/runtime-path-existence-batch'
import {
  PATH_EXISTENCE_BATCH_MAX,
  type PathExistenceResult
} from '../../../../../../shared/file-access/path-existence-batch'
import { getOpenFileRuntimeOwner } from './editor-external-watch-consumers'
import {
  getLocalWindowsWslAliasOption,
  type EditorExternalWatchTarget
} from './editor-external-watch-targets'
import {
  scheduleDebouncedEditorExternalReload,
  scheduleEditorChangedOnDiskMark,
  scheduleEditorSelfMoveEchoVerification,
  type EditorExternalWatchNotification
} from './editor-external-watch-disk-verification'

// Why: an existence answer is stale once a newer probe or watch event for that document arrives.
const probeGenerationByDocumentId = new Map<WorkingDocumentId, number>()
let probeGenerationSeq = 0

function claimProbeGeneration(documentId: WorkingDocumentId): number {
  probeGenerationSeq += 1
  probeGenerationByDocumentId.set(documentId, probeGenerationSeq)
  return probeGenerationSeq
}

/** Drops pending existence answers for documents this watch batch touched. */
export function supersedeOverflowProbesForBatch(
  batchPaths: EditorExternalWatchBatchPathIndex,
  workingDocuments: Readonly<Record<WorkingDocumentId, WorkingDocument>>
): void {
  if (probeGenerationByDocumentId.size === 0) {
    return
  }
  const touched = new Set(batchPaths.deletedWorkingDocuments.map(({ documentId }) => documentId))
  for (const document of batchPaths.caseOnlyRenamedDocuments) {
    touched.add(document.id)
  }
  for (const { documentId } of batchPaths.documentsBelowDeletedFolders) {
    touched.add(documentId)
  }
  for (const change of batchPaths.changes) {
    for (const documentId of batchPaths.matchingDocumentIds(change)) {
      touched.add(documentId)
    }
  }
  for (const documentId of probeGenerationByDocumentId.keys()) {
    const document = workingDocuments[documentId]
    if (document && batchPaths.matchesCreateOrUpdate(document)) {
      touched.add(documentId)
    }
  }
  // Why: the pending probe's generation can never match again, so its completion no longer owns an entry to delete.
  for (const documentId of touched) {
    probeGenerationByDocumentId.delete(documentId)
  }
}

type OverflowTarget = Pick<EditorExternalWatchTarget, 'worktreeId' | 'worktreePath'> &
  Partial<
    Pick<
      EditorExternalWatchTarget,
      'connectionId' | 'runtimeEnvironmentId' | 'allowLocalWindowsWslAliases'
    >
  >

type DocumentProbe = {
  documentId: WorkingDocumentId
  generation: number
  filePath: string
  notification: EditorExternalWatchNotification
}

function notificationFor(
  target: OverflowTarget,
  relativePath: string
): EditorExternalWatchNotification {
  return {
    worktreeId: target.worktreeId,
    worktreePath: target.worktreePath,
    relativePath,
    runtimeEnvironmentId: target.runtimeEnvironmentId ?? null,
    ...getLocalWindowsWslAliasOption(target)
  }
}

function claimDocumentProbe(target: OverflowTarget, document: WorkingDocument): DocumentProbe {
  return {
    documentId: document.id,
    generation: claimProbeGeneration(document.id),
    filePath: document.target.filePath,
    notification: notificationFor(target, document.target.relativePath)
  }
}

/** Overflow reloads clean workspace documents; reconnect resync also probes deletions, while event-storm overflow avoids per-file probe fan-out. */
export function reconcileEditorTabsAfterOverflow(target: OverflowTarget, resync: boolean): void {
  if (resync) {
    // Invalidate bodies for unmounted combined diffs too, before remount can replay stale cached content.
    forgetCombinedDiffViewBodiesForWorktree(target.worktreeId)
  }
  const state = useAppStore.getState()
  const owner = target.runtimeEnvironmentId ?? null
  const probes: DocumentProbe[] = []
  for (const document of Object.values(state.workingDocuments)) {
    if (
      document.target.worktreeId !== target.worktreeId ||
      document.target.owner.runtimeEnvironmentId !== owner
    ) {
      continue
    }
    // Why: compare dirty documents asynchronously; autosave stays free to run its own guarded check.
    if (document.isDirty) {
      if (resync) {
        scheduleEditorSelfMoveEchoVerification(
          { connectionId: target.connectionId },
          [document.id],
          false,
          true
        )
      }
      continue
    }
    if (resync) {
      probes.push(claimDocumentProbe(target, document))
      continue
    }
    // Why: this reload is newer than any pending resync probe for the document.
    probeGenerationByDocumentId.delete(document.id)
    if (document.externalMutation) {
      state.setWorkingDocumentExternalState(document.id, { externalMutation: undefined })
    }
    scheduleDebouncedEditorExternalReload(notificationFor(target, document.target.relativePath))
  }
  for (const file of state.openFiles) {
    if (readsDiskWithoutDocument(file, target.worktreeId, owner)) {
      scheduleDebouncedEditorExternalReload(notificationFor(target, file.relativePath))
    }
  }
  if (probes.length > 0) {
    void reloadDocumentsUnlessGone(target, probes)
  }
}

/** A staged or combined diff, preview or log: no working document reloads it. */
function readsDiskWithoutDocument(
  file: OpenFile,
  worktreeId: string,
  owner: string | null
): boolean {
  return (
    file.worktreeId === worktreeId &&
    getOpenFileRuntimeOwner(file) === owner &&
    isExternalReloadableEditorTab(file) &&
    !isWorkingDocumentFile(file)
  )
}

async function probeDocuments(
  target: OverflowTarget,
  probes: readonly DocumentProbe[]
): Promise<readonly PathExistenceResult[] | null> {
  const owner = getRuntimeTargetForFileOwner(
    useAppStore.getState(),
    target.worktreeId,
    target.runtimeEnvironmentId ?? null
  )
  if (!owner) {
    return null
  }
  const context = {
    target: owner,
    worktreeId: target.worktreeId,
    worktreePath: target.worktreePath,
    connectionId: target.connectionId
  }
  const paths = probes.map((probe) => probe.filePath)
  // Why: the host rejects a batch above its limit outright, which would reload every document.
  const chunks: string[][] = []
  for (let start = 0; start < paths.length; start += PATH_EXISTENCE_BATCH_MAX) {
    chunks.push(paths.slice(start, start + PATH_EXISTENCE_BATCH_MAX))
  }
  try {
    const results = await Promise.all(
      chunks.map((chunk) =>
        // Why: a whole-request "not found" (worktree re-pairing) must never mark every document deleted.
        runtimePathsExist(context, chunk, undefined, { codedAbsenceOnly: true })
      )
    )
    return results.flat()
  } catch {
    // Why: a failed probe cannot prove absence; reload as before.
    return null
  }
}

/** Hands each probe answer to `settle` unless a newer probe or watch event for that document superseded it. */
async function settleDocumentProbes(
  target: OverflowTarget,
  probes: readonly DocumentProbe[],
  settle: (
    live: WorkingDocument,
    row: PathExistenceResult | undefined,
    probe: DocumentProbe
  ) => void
): Promise<void> {
  const results = await probeDocuments(target, probes)
  const { workingDocuments } = useAppStore.getState()
  probes.forEach((probe, index) => {
    if (probeGenerationByDocumentId.get(probe.documentId) !== probe.generation) {
      return
    }
    probeGenerationByDocumentId.delete(probe.documentId)
    const live = workingDocuments[probe.documentId]
    if (live) {
      settle(live, results?.[index], probe)
    }
  })
}

export function hasPendingDocumentProbe(documentId: WorkingDocumentId): boolean {
  return probeGenerationByDocumentId.has(documentId)
}

/** Settles documents below a deleted or created folder from disk: watchers report a moved folder only by its own path. */
export function settleDocumentsBelowChangedFolder(
  target: EditorExternalWatchTarget,
  documents: readonly WorkingDocument[]
): void {
  // Why: without a per-path answer (older runtime, failed probe) the document keeps what its own path's events said.
  settleDocumentsFromDisk(target, documents, (row) =>
    row && 'exists' in row ? row.exists : undefined
  )
}

/** A delete plus a create in another letter case is a rename only where the volume folds case, which the document's own path answers. */
export function settleCaseOnlyRenamedDocuments(
  target: EditorExternalWatchTarget,
  documents: readonly WorkingDocument[]
): void {
  // Why: Orca's own move rekeys the document; its old spelling's answer says nothing about the moved one.
  const settled = documents.filter(
    (document) =>
      !isActiveMoveSourcePath(
        target.worktreeId,
        target.runtimeEnvironmentId,
        document.target.filePath
      )
  )
  // Why: without a per-path answer the document's own delete event stands, as for any other deleted file.
  settleDocumentsFromDisk(
    target,
    settled,
    (row) => row !== undefined && 'exists' in row && row.exists
  )
}

function settleDocumentsFromDisk(
  target: EditorExternalWatchTarget,
  documents: readonly WorkingDocument[],
  existsOnDisk: (row: PathExistenceResult | undefined) => boolean | undefined
): void {
  if (documents.length === 0) {
    return
  }
  const probes = documents.map((document) => claimDocumentProbe(target, document))
  void settleDocumentProbes(target, probes, (live, row, probe) => {
    const exists = existsOnDisk(row)
    if (exists === undefined) {
      return
    }
    const state = useAppStore.getState()
    const isMarkedGone = live.externalMutation === 'deleted' || live.externalMutation === 'renamed'
    if (!exists) {
      if (!isMarkedGone) {
        state.setWorkingDocumentExternalState(live.id, { externalMutation: 'deleted' })
      }
      return
    }
    if (isMarkedGone) {
      state.setWorkingDocumentExternalState(live.id, { externalMutation: undefined })
    }
    // Why: a different version may have moved into place; dirty documents need the same disk check a file create gets.
    if (live.isDirty) {
      scheduleEditorChangedOnDiskMark(target, [live.id])
    } else {
      scheduleDebouncedEditorExternalReload(probe.notification)
    }
  })
}

// Mark confirmed deletions instead of replacing last-known content with read errors.
async function reloadDocumentsUnlessGone(
  target: OverflowTarget,
  probes: readonly DocumentProbe[]
): Promise<void> {
  await settleDocumentProbes(target, probes, (live, row, probe) => {
    if (live.isDirty) {
      return
    }
    const state = useAppStore.getState()
    if (row && 'exists' in row && !row.exists) {
      // Why: keep a rename mark; without watch events a rename and a delete look the same.
      if (live.externalMutation !== 'deleted' && live.externalMutation !== 'renamed') {
        state.setWorkingDocumentExternalState(live.id, { externalMutation: 'deleted' })
      }
      return
    }
    if (live.externalMutation) {
      state.setWorkingDocumentExternalState(live.id, { externalMutation: undefined })
    }
    scheduleDebouncedEditorExternalReload(probe.notification)
  })
}
