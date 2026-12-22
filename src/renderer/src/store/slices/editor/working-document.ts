import type { AppState } from '../../types'
import {
  captureEditorFileOperationProvenance,
  type EditorFileOperationProvenance
} from '@/lib/editor/file-operations/editor-file-operation-provenance'
import { captureEditorFileOperationForOwner } from '@/lib/editor/file-operations/editor-file-child-owner'
import { isLocalWindowsDesktopClient } from '@/app-shell/chrome/desktop-window-chrome'
import { areLocalWindowsWslPathAliases } from '../../../../../shared/file-access/wsl-path-aliases'
import { isWindowsAbsolutePathLike } from '../../../../../shared/file-access/cross-platform-path'
import { editorPathKey } from '@/components/editor/external-change-path-key'
import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import type { OpenFile } from './types/open-file'
export type WorkingDocumentId = string & { readonly __workingDocumentId: unique symbol }

/** One document's move to the id its new path gives it. */
export type WorkingDocumentRekey = { oldId: WorkingDocumentId; newId: WorkingDocumentId }

export type WorkingDocumentOwner = {
  executionHostId: ExecutionHostId
  runtimeEnvironmentId: string | null
}

export type WorkingDocumentTarget = {
  owner: WorkingDocumentOwner
  filePath: string
  worktreeId: string
  relativePath: string
  language: string
  externalSshTargetId?: string
  operationProvenance: EditorFileOperationProvenance
}

export type WorkingDocument = {
  id: WorkingDocumentId
  target: WorkingDocumentTarget
  content: string | undefined
  revision: number
  lastKnownDiskSignature?: string
  isDirty: boolean
  loadState: 'unloaded' | 'loading' | 'ready' | 'error'
  loadError?: string
  writable: boolean
  externalMutation?: 'deleted' | 'renamed' | 'changed'
  pendingDiskBaselineVerification?: boolean
  pendingLiveDiskVerification?: boolean
  pendingOwnerMigration?: boolean
  pendingSelfMoveEcho?: { operationId: string; targetPath: string }
  alwaysAutoSave: boolean
}

export type WorkingDocumentExternalStatePatch = Pick<
  WorkingDocument,
  | 'externalMutation'
  | 'pendingDiskBaselineVerification'
  | 'pendingLiveDiskVerification'
  | 'pendingOwnerMigration'
  | 'pendingSelfMoveEcho'
>

/**
 * File paths have already been admitted by their owning file-operation route. Deliberately retain
 * that spelling: POSIX case, symlinks, and SSH paths must not be normalized as local filesystem
 * paths. Windows spellings and local WSL aliases are resolved before document retention.
 */
export function canonicalWorkingDocumentPath(filePath: string): string {
  return filePath
}

export function getWorkingDocumentId(
  owner: WorkingDocumentOwner,
  filePath: string
): WorkingDocumentId {
  return JSON.stringify([
    owner.executionHostId,
    owner.runtimeEnvironmentId,
    canonicalWorkingDocumentPath(filePath)
  ]) as WorkingDocumentId
}

export function getWorkingDocumentOwner(
  operationProvenance: EditorFileOperationProvenance
): WorkingDocumentOwner {
  const route = operationProvenance.generation.route
  if (!route.executionHostId) {
    throw new Error("Couldn't verify which host owns this file.")
  }
  return {
    executionHostId: route.executionHostId,
    runtimeEnvironmentId: route.runtimeEnvironmentId
  }
}
/**
 * Captures a route at document admission. This is deliberately the only target constructor
 * allowed to infer provenance; it fails closed rather than silently treating an unresolved
 * remote file as local.
 */
export function buildWorkingDocumentTarget(
  state: AppState,
  file: Pick<
    OpenFile,
    | 'filePath'
    | 'worktreeId'
    | 'relativePath'
    | 'language'
    | 'runtimeEnvironmentId'
    | 'externalSshTargetId'
    | 'terminalArtifactGrantId'
    | 'operationProvenance'
  >
): WorkingDocumentTarget {
  // A tab keeps its owner but uses that host's current session, so a reconnect does not strand it.
  const operationProvenance = file.operationProvenance
    ? captureEditorFileOperationForOwner(state, file, file.operationProvenance)
    : captureEditorFileOperationProvenance(
        state,
        file.worktreeId,
        file.runtimeEnvironmentId,
        file.runtimeEnvironmentId !== undefined
      )
  const route = operationProvenance.generation.route
  if (!route.executionHostId) {
    throw new Error("Couldn't verify which host owns this file.")
  }
  const owner: WorkingDocumentOwner = {
    executionHostId: route.executionHostId,
    runtimeEnvironmentId: route.runtimeEnvironmentId
  }
  let filePath = canonicalWorkingDocumentPath(file.filePath)
  const localWindows =
    isLocalWindowsDesktopClient() &&
    route.executionHostId === 'local' &&
    route.runtimeEnvironmentId === null &&
    !file.externalSshTargetId
  // Terminal artifact grants bind an exact canonical path string on the host.
  if (!file.terminalArtifactGrantId && (localWindows || isWindowsAbsolutePathLike(filePath))) {
    const pathKey = editorPathKey(filePath, localWindows)
    const admittedAlias = Object.values(state.workingDocuments).find(
      (document) =>
        document.target.owner.executionHostId === owner.executionHostId &&
        document.target.owner.runtimeEnvironmentId === owner.runtimeEnvironmentId &&
        document.target.externalSshTargetId === file.externalSshTargetId &&
        (editorPathKey(document.target.filePath, localWindows) === pathKey ||
          (localWindows && areLocalWindowsWslPathAliases(document.target.filePath, filePath)))
    )
    if (admittedAlias) {
      filePath = admittedAlias.target.filePath
    }
  }
  return {
    owner,
    filePath,
    worktreeId: file.worktreeId,
    relativePath: file.relativePath,
    language: file.language,
    ...(file.externalSshTargetId ? { externalSshTargetId: file.externalSshTargetId } : {}),
    operationProvenance
  }
}

export function isWorkingDocumentWritableFile(
  file: Pick<OpenFile, 'mode' | 'readOnly' | 'csvPreviewOnly'>
): boolean {
  // Paged CSV previews hold placeholder data that must never become an editable buffer.
  return file.mode === 'edit' && file.readOnly !== true && file.csvPreviewOnly !== true
}

export function isWorkingDocumentDiffFile(
  file: Pick<OpenFile, 'mode' | 'diffSource' | 'readOnly'>
): boolean {
  return file.mode === 'diff' && file.diffSource === 'unstaged' && file.readOnly !== true
}

export function isWorkingDocumentFile(
  file: Pick<OpenFile, 'mode' | 'diffSource' | 'readOnly' | 'csvPreviewOnly'>
): boolean {
  return isWorkingDocumentWritableFile(file) || isWorkingDocumentDiffFile(file)
}
