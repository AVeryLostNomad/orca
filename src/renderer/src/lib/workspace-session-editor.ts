import type { WorkspaceVisibleTabType } from '../../../shared/workspace-layout/tab-groups/tab-types'
import type {
  PersistedOpenFile,
  WorkspaceSessionState
} from '../../../shared/workspace-session/workspace-session-state-types'
import type { OpenFile } from '../store/slices/editor/types/open-file'
import type { AppState } from '../store/types'
import { getWorkingDocumentForFile } from '../store/slices/editor/working-document-state'
import { filterPersistedActiveTabTypes } from './workspace/persistence/workspace-session-editor-filters'
import {
  withStrandedEditorDrafts,
  type StrandedEditorDrafts
} from './workspace/persistence/stranded-editor-drafts'
import type { WorkingDocument } from '../store/slices/editor/working-document'

type WorkingDocumentPersistenceState = Pick<
  AppState,
  'workingDocuments' | 'workingDocumentIdsByTab' | 'unifiedTabsByWorktree'
>

export function persistedFileFromDocument(document: WorkingDocument): PersistedOpenFile {
  const { target } = document
  return {
    filePath: target.filePath,
    relativePath: target.relativePath,
    worktreeId: target.worktreeId,
    language: target.language,
    executionHostId: target.owner.executionHostId,
    runtimeEnvironmentId: target.owner.runtimeEnvironmentId,
    externalSshTargetId: target.externalSshTargetId,
    ...(document.alwaysAutoSave === true ? { alwaysAutoSave: true } : {}),
    ...(document.isDirty && document.content !== undefined
      ? { dirtyDraftContent: document.content }
      : {}),
    // Why: a restored dirty document verifies the disk state before it can autosave.
    ...(document.isDirty && document.content !== undefined && document.lastKnownDiskSignature
      ? { lastKnownDiskSignature: document.lastKnownDiskSignature }
      : {})
  }
}

function persistedFileFromOpenFile(file: OpenFile): PersistedOpenFile {
  return {
    filePath: file.filePath,
    relativePath: file.relativePath,
    worktreeId: file.worktreeId,
    language: file.language,
    isPreview: file.isPreview || undefined,
    runtimeEnvironmentId: file.runtimeEnvironmentId,
    externalSshTargetId: file.externalSshTargetId,
    isUntitled: file.isUntitled || undefined,
    deleteUntouchedOnClose: file.isUntitled ? file.deleteUntouchedOnClose : undefined,
    ...(file.operationProvenance?.generation.route.executionHostId
      ? { executionHostId: file.operationProvenance.generation.route.executionHostId }
      : {}),
    // Why: persist readOnly only when true; absence is the writable default on restore.
    ...(file.readOnly === true ? { readOnly: true } : {}),
    ...(file.readOnly === true && file.liveTail === true ? { liveTail: true } : {}),
    ...(file.alwaysAutoSave === true ? { alwaysAutoSave: true } : {}),
    ...(file.workspaceNotesOwnerId ? { workspaceNotesOwnerId: file.workspaceNotesOwnerId } : {}),
    ...(file.isScratch === true ? { isScratch: true } : {})
  }
}

function documentForEditFile(
  file: OpenFile,
  persistence: WorkingDocumentPersistenceState
): WorkingDocument | undefined {
  return getWorkingDocumentForFile(persistence, file.id)
}

/** Unsaved documents no edit file shows: their text was edited only in a diff. */
export function unsavedDocumentsWithoutEditFile(
  openFiles: readonly OpenFile[],
  persistence: WorkingDocumentPersistenceState
): WorkingDocument[] {
  const unsaved = Object.values(persistence.workingDocuments).filter(
    (document) => document.isDirty && document.writable && document.content !== undefined
  )
  if (unsaved.length === 0) {
    return unsaved
  }
  const shown = new Set(
    openFiles.flatMap((file) =>
      file.mode === 'edit' ? (documentForEditFile(file, persistence)?.id ?? []) : []
    )
  )
  return unsaved.filter((document) => !shown.has(document.id))
}

/** Builds editor session state from canonical documents. Diff containers remain transient, but a
 * dirty document retained only by one is recovered as one ordinary editable file on restart. */
export function buildEditorSessionData(
  openFiles: OpenFile[],
  persistence: WorkingDocumentPersistenceState,
  markdownFrontmatterVisible: Record<string, boolean>,
  activeFileIdByWorktree: Record<string, string | null>,
  activeTabTypeByWorktree: Record<string, WorkspaceVisibleTabType>,
  strandedEditorDrafts: StrandedEditorDrafts = {}
): Pick<
  WorkspaceSessionState,
  | 'openFilesByWorktree'
  | 'activeFileIdByWorktree'
  | 'activeTabTypeByWorktree'
  | 'markdownFrontmatterVisible'
> {
  const byWorktree: Record<string, PersistedOpenFile[]> = {}
  const editFileIdsByWorktree: Record<string, Set<string>> = {}

  for (const file of openFiles) {
    if (file.mode !== 'edit') {
      continue
    }
    const document = documentForEditFile(file, persistence)
    const persistedFile: PersistedOpenFile = {
      // The tab's own flags (preview, scratch, notes, untitled) live on the file, its text on the document.
      ...persistedFileFromOpenFile(file),
      ...(document
        ? {
            ...persistedFileFromDocument(document),
            // One document can back tabs in several workspaces; each tab restores in its own.
            worktreeId: file.worktreeId,
            relativePath: file.relativePath
          }
        : {}),
      ...(file.mirroredFromRuntimeSession === true ? { mirroredFromRuntimeSession: true } : {})
    }
    const worktreeFiles =
      byWorktree[persistedFile.worktreeId] ?? (byWorktree[persistedFile.worktreeId] = [])
    worktreeFiles.push(persistedFile)
    const fileIds =
      editFileIdsByWorktree[file.worktreeId] ?? (editFileIdsByWorktree[file.worktreeId] = new Set())
    fileIds.add(file.id)
  }

  // A diff or combined tab is intentionally not restored. Its dirty document is, so a crash never
  // drops work merely because the only visible owner was a transient comparison surface.
  for (const document of unsavedDocumentsWithoutEditFile(openFiles, persistence)) {
    const persistedFile = persistedFileFromDocument(document)
    const worktreeFiles =
      byWorktree[persistedFile.worktreeId] ?? (byWorktree[persistedFile.worktreeId] = [])
    worktreeFiles.push(persistedFile)
  }

  const restorablePrFileIds = new Set(
    openFiles.filter((file) => file.mode === 'pull-request').map((file) => file.id)
  )
  const activeFileEntries: [string, string][] = []
  for (const [worktreeId, fileId] of Object.entries(activeFileIdByWorktree)) {
    if (
      fileId &&
      (editFileIdsByWorktree[worktreeId]?.has(fileId) || restorablePrFileIds.has(fileId))
    ) {
      activeFileEntries.push([worktreeId, fileId])
    }
  }
  const persistedActiveFileIdByWorktree = Object.fromEntries(activeFileEntries) as Record<
    string,
    string
  >

  const persistedActiveTabTypeByWorktree = filterPersistedActiveTabTypes(
    activeTabTypeByWorktree,
    persistedActiveFileIdByWorktree
  )
  const allEditFileIds = new Set(Object.values(editFileIdsByWorktree).flatMap((ids) => [...ids]))
  // Why: preserve the value so per-file hide overrides survive restart (map only carries `false`; visible is the default).
  const persistedMarkdownFrontmatterVisible = Object.fromEntries(
    Object.entries(markdownFrontmatterVisible ?? {}).filter(([fileId]) =>
      allEditFileIds.has(fileId)
    )
  )

  return {
    // Why: the window rebuilds this field wholesale, so drafts it could not restore are written back.
    openFilesByWorktree: withStrandedEditorDrafts(byWorktree, strandedEditorDrafts),
    activeFileIdByWorktree: persistedActiveFileIdByWorktree,
    activeTabTypeByWorktree: persistedActiveTabTypeByWorktree,
    markdownFrontmatterVisible: persistedMarkdownFrontmatterVisible
  }
}
