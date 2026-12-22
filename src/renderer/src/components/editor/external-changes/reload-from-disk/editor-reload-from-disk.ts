import { useAppStore } from '@/store/index'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import type { WorkingDocument } from '@/store/slices/editor/working-document'
import { openFileIdsOfWorkingDocument } from '@/store/slices/editor/working-document-state'
import { getDiskBaselineSignature } from '../../../../../../shared/file-write/disk-baseline-signature'
import type { FileContent } from '../../loading/editor-panel-content-types'
import { flushEditorFrames } from '../../save/flush/editor-pending-flush'
import { readWorkingDocumentFromDisk } from '../../working-document-loader'
import { watchEditorConflictReports } from '../editor-conflict-report-count'
import { isPathSpecificMissingFileError } from '../editor-deleted-file-reload'
import { reconcileDirtyDocumentWithDisk } from './editor-reload-dirty-model'
import {
  isEditorReloadEligible,
  reloadDocumentOf,
  reloadEditorFileThroughWatcherPath,
  stillSameTab,
  type EditorReloadDeps,
  type EditorReloadOutcome
} from './editor-reload-tab-state'

/** The document while the tab still shows it; null once the tab closed, moved or changed owner. */
function liveDocument(file: OpenFile, document: WorkingDocument): WorkingDocument | null {
  const live = stillSameTab(file)
  const current = live && reloadDocumentOf(useAppStore.getState(), live)
  return current?.id === document.id ? current : null
}

/** A custom editor frame may still hold a debounced edit; it must reach the document before any dirty check. */
function flushDocumentFrames(document: WorkingDocument): Promise<boolean> {
  const state = useAppStore.getState()
  const fileId = openFileIdsOfWorkingDocument(state, document.id)[0]
  return fileId === undefined ? Promise.resolve(true) : flushEditorFrames(state, fileId)
}

/**
 * Read the disk and reconcile one editor tab with it. Never discards unsaved edits: a differing
 * disk under a dirty document raises the existing conflict banner instead.
 */
export async function reloadEditorFileFromDisk(
  fileId: string,
  shown: FileContent | undefined,
  deps: EditorReloadDeps = {}
): Promise<EditorReloadOutcome> {
  const state = useAppStore.getState()
  const file = state.openFiles.find((candidate) => candidate.id === fileId)
  if (!file || !isEditorReloadEligible(state, file)) {
    return { kind: 'skipped' }
  }
  const document = reloadDocumentOf(state, file)
  if (!document) {
    return reloadUncomparableTab(file, shown, deps)
  }
  // A frame that keeps its edits back means nothing here may be replaced.
  const framesFlushed = await flushDocumentFrames(document)
  if (deps.isSuperseded?.()) {
    return { kind: 'skipped' }
  }
  if (!framesFlushed) {
    return deps.background ? { kind: 'skipped' } : { kind: 'cannot-check-dirty' }
  }
  const flushed = liveDocument(file, document)
  if (!flushed) {
    return { kind: 'skipped' }
  }
  // A save landing during the read moves the baseline the read must be compared with; read again once.
  return (
    (await reconcileWithDisk(file, flushed, shown, deps)) ??
    (await reconcileWithDisk(file, liveDocument(file, document), shown, deps)) ?? {
      kind: 'skipped'
    }
  )
}

/** Content no baseline describes: reload it the way a watcher event would. */
function reloadUncomparableTab(
  file: OpenFile,
  shown: FileContent | undefined,
  deps: EditorReloadDeps
): EditorReloadOutcome {
  if (deps.background) {
    return { kind: 'skipped' }
  }
  if (shown?.loadError && deps.retryFailedLoad) {
    deps.retryFailedLoad(file)
  } else {
    reloadEditorFileThroughWatcherPath(file)
  }
  return { kind: 'reloaded' }
}

/** Null when a save overtook the read of a dirty document, so it must be read again. */
async function reconcileWithDisk(
  file: OpenFile,
  started: WorkingDocument | null,
  shown: FileContent | undefined,
  deps: EditorReloadDeps
): Promise<EditorReloadOutcome | null> {
  if (!started) {
    return { kind: 'skipped' }
  }
  const baseline = started.lastKnownDiskSignature
  if (started.isDirty) {
    // Edits held as bytes, or typed over an unknown version, have nothing to compare the disk with.
    if (baseline === undefined || started.content === undefined) {
      return { kind: 'cannot-check-dirty' }
    }
  } else if (
    baseline === undefined ||
    !shown ||
    shown.loadError ||
    shown.isStale ||
    shown.isBinary ||
    shown.csvPreview
  ) {
    return reloadUncomparableTab(file, shown, deps)
  }
  const reports = watchEditorConflictReports(started.target.filePath)
  let disk: FileContent
  try {
    disk = await readWorkingDocumentFromDisk(started, {
      // Only an explicit reload is a user act that may start a stopped WSL distro.
      wakeWslDistro: !deps.background
    })
  } catch (error) {
    return await settleFailedRead(file, started, error, deps)
  } finally {
    reports.stop()
  }
  // An edit typed into a custom editor frame during the read must reach the document before deciding.
  const framesFlushed = await flushDocumentFrames(started)
  const live = liveDocument(file, started)
  if (deps.isSuperseded?.() || !live) {
    return { kind: 'skipped' }
  }
  if (!framesFlushed) {
    return deps.background ? { kind: 'skipped' } : { kind: 'cannot-check-dirty' }
  }
  const unchanged =
    !disk.isBinary && getDiskBaselineSignature(disk.content) === live.lastKnownDiskSignature
  if (live.lastKnownDiskSignature !== baseline) {
    // These bytes may predate the save, so only a match with its new baseline decides anything.
    return !live.isDirty && unchanged
      ? { kind: 'unchanged' }
      : started.isDirty
        ? null
        : { kind: 'skipped' }
  }
  if (live.isDirty) {
    return reconcileDirtyDocumentWithDisk(
      live,
      file,
      disk,
      started.isDirty && started.externalMutation === 'changed' && !reports.reported()
    )
  }
  if (unchanged) {
    return { kind: 'unchanged' }
  }
  reloadEditorFileThroughWatcherPath(file)
  return { kind: 'reloaded' }
}

async function settleFailedRead(
  file: OpenFile,
  started: WorkingDocument,
  error: unknown,
  deps: EditorReloadDeps
): Promise<EditorReloadOutcome> {
  // A newer explicit reload owns the outcome, and a closed or re-owned tab turns any error into old news.
  if (deps.isSuperseded?.() || !liveDocument(file, started)) {
    return { kind: 'skipped' }
  }
  const { filePath, relativePath } = started.target
  const missing = isPathSpecificMissingFileError(error, filePath)
  if (started.isDirty || (!missing && relativePath !== filePath)) {
    return { kind: 'read-failed', error }
  }
  // The loader owns deleted tombstones and grant renewal for files outside the workspace, but an
  // edit made during the read must reach the document first, and a dirty one is never reloaded.
  const framesFlushed = await flushDocumentFrames(started)
  const live = liveDocument(file, started)
  if (deps.isSuperseded?.() || !live) {
    return { kind: 'skipped' }
  }
  if (!framesFlushed || live.isDirty) {
    return deps.background ? { kind: 'skipped' } : { kind: 'read-failed', error }
  }
  reloadEditorFileThroughWatcherPath(file)
  return missing ? { kind: 'deleted' } : { kind: 'reloaded' }
}
