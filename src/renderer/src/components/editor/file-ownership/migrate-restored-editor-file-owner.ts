import { useAppStore } from '@/store/index'
import { translate } from '@/i18n/i18n'
import {
  findWorkspaceFileRoute,
  type RuntimeWorkspaceFileRoute
} from '@/lib/files/access/runtime-workspace-file-route'
import '@/lib/editor/file-operations/editor-file-operation-owner'
import {
  assertEditorFileOperationCurrent,
  captureEditorFileOperationProvenance
} from '@/lib/editor/file-operations/editor-file-operation-provenance'
import type { EditorFileOperationProvenance } from '@/lib/editor/file-operations/editor-file-operation-provenance'
import type { RestoredEditorOwnerResult as RestoredEditorOwnerMigrationResult } from '@/store/slices/editor/types/restored-editor-owner'
import { contentRekeyOutcome } from '@/runtime/workspace-layout/intents/layout-owner-content-rekeys'
import { afterPendingEntityTabs } from '@/runtime/workspace-layout/intents/layout-owner-pending-tabs'
import { getWorkingDocumentForFile } from '@/store/slices/editor/working-document-state'
import { quiesceDocumentSave } from '../autosave/editor-autosave'

export function restoredOwnerMigrationErrorMessage(
  reason: Extract<RestoredEditorOwnerMigrationResult, { ok: false }>['reason']
): string {
  return reason === 'collision'
    ? translate(
        'auto.components.editor.EditorPanel.siblingFileAlreadyOpen',
        'The sibling file is already open; close one tab before restoring it.'
      )
    : translate(
        'auto.components.editor.EditorPanel.siblingFileOwnerChanged',
        'The sibling file owner changed while the tab was restoring.'
      )
}

/** One migration per file at a time: the editor's load and a server's gate both ask for the same move. */
const inFlight = new Map<string, Promise<RestoredEditorOwnerMigrationResult>>()

export function migrateRestoredEditorFileOwner(
  fileId: string,
  route: RuntimeWorkspaceFileRoute,
  runtimeEnvironmentId: string | null
): Promise<RestoredEditorOwnerMigrationResult> {
  const running = inFlight.get(fileId)
  if (running) {
    return running
  }
  const migration = migrateOnce(fileId, route, runtimeEnvironmentId).finally(() => {
    inFlight.delete(fileId)
  })
  inFlight.set(fileId, migration)
  return migration
}

async function migrateOnce(
  fileId: string,
  route: RuntimeWorkspaceFileRoute,
  runtimeEnvironmentId: string | null
): Promise<RestoredEditorOwnerMigrationResult> {
  const state = useAppStore.getState()
  const source = state.openFiles.find((file) => file.id === fileId)
  const sourceDocument = getWorkingDocumentForFile(state, fileId)
  const initialRoute = source
    ? findWorkspaceFileRoute(state, route.executionHostId, source.filePath)
    : null
  if (!source || !routesMatch(initialRoute, route)) {
    return { ok: false, reason: 'stale' }
  }
  let targetOperationProvenance: EditorFileOperationProvenance
  try {
    targetOperationProvenance = captureEditorFileOperationProvenance(
      state,
      route.worktreeId,
      runtimeEnvironmentId,
      true
    )
  } catch {
    return { ok: false, reason: 'owner-changed' }
  }
  // Why optional: a restored tab re-owns before its first load retains a document; nothing to save then.
  if (sourceDocument?.pendingOwnerMigration) {
    return { ok: false, reason: 'stale' }
  }
  if (sourceDocument) {
    state.setWorkingDocumentExternalState(sourceDocument.id, { pendingOwnerMigration: true })
    try {
      await quiesceDocumentSave(sourceDocument.id)
    } catch (error) {
      useAppStore
        .getState()
        .setWorkingDocumentExternalState(sourceDocument.id, { pendingOwnerMigration: undefined })
      throw error
    }
  }
  // Wait for pending opens so main rekeys every tab instead of leaving undrawn tabs on the old ID.

  await pendingTabsOfFileAnswered(source.worktreeId, fileId)

  const currentState = useAppStore.getState()
  const currentSource = currentState.openFiles.find((file) => file.id === fileId)
  const currentRoute = currentSource
    ? findWorkspaceFileRoute(currentState, route.executionHostId, currentSource.filePath)
    : null
  try {
    if (
      currentSource?.filePath !== source.filePath ||
      !routesMatch(currentRoute, route) ||
      assertEditorFileOperationCurrent(currentState, route.worktreeId, targetOperationProvenance)
        .runtimeEnvironmentId !== runtimeEnvironmentId
    ) {
      throw new Error('stale route')
    }
  } catch {
    if (sourceDocument) {
      currentState.setWorkingDocumentExternalState(sourceDocument.id, {
        pendingOwnerMigration: undefined
      })
    }
    return { ok: false, reason: 'owner-changed' }
  }
  const result = currentState.reparentRestoredEditorFileOwner({
    fileId,
    targetWorktreeId: route.worktreeId,
    targetRelativePath: route.relativePath,
    targetExecutionHostId: route.executionHostId,
    targetRuntimeEnvironmentId: runtimeEnvironmentId,
    targetOperationProvenance
  })
  // A successful main-owned move must arrive in its frame before callers use the rekeyed file.
  if (result.ok && !(await contentRekeyOutcome([result.fileId]))) {
    // Main refused the move, so the document saves to its current owner again.
    if (sourceDocument) {
      useAppStore
        .getState()
        .setWorkingDocumentExternalState(sourceDocument.id, { pendingOwnerMigration: undefined })
    }
    return { ok: false, reason: 'owner-changed' }
  }
  return result
}

/** Resolves once main answered every open or close in flight for the file's tabs and its previews'. */
function pendingTabsOfFileAnswered(worktreeId: string, fileId: string): Promise<void> {
  const entityIds = [
    fileId,
    ...useAppStore
      .getState()
      .openFiles.filter((file) => file.markdownPreviewSourceFileId === fileId)
      .map((file) => file.id)
  ]
  return Promise.all(
    entityIds.map(
      (entityId) =>
        new Promise<void>((resolve) => afterPendingEntityTabs(worktreeId, entityId, resolve))
    )
  ).then(() => {})
}

function routesMatch(
  current: RuntimeWorkspaceFileRoute | null,
  expected: RuntimeWorkspaceFileRoute
): boolean {
  return (
    current?.worktreeId === expected.worktreeId &&
    current.relativePath === expected.relativePath &&
    current.executionHostId === expected.executionHostId
  )
}
