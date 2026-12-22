import { untabbedEditorFiles } from '../../../../../../shared/workspace-layout/persistence/untabbed-editor-drafts'
import type { WorkspaceSessionState } from '../../../../../../shared/workspace-session/workspace-session-state-types'
import type { AppState } from '../../../types'
import { buildHydratedWorkingDocument } from '../actions/hydrated-working-document'

type EditorStore = {
  getState: () => AppState
  setState: (patch: Partial<AppState>) => void
}

/** Whether a diff this window draws may show the file, so the text edited in it moved here with it. */
function drawsDiffOf(state: AppState, workspaceKey: string, filePath: string): boolean {
  return state.openFiles.some(
    (file) =>
      file.mode === 'diff' &&
      file.worktreeId === workspaceKey &&
      (file.filePath === filePath || file.diffSource?.startsWith('combined') === true)
  )
}

/**
 * Frames never carry text edited only in a diff, so a workspace that moves here with its live tabs takes it from the
 * saved session, into a background tab of its file.
 */
export function restoreUntabbedEditorDrafts(
  store: EditorStore,
  session: WorkspaceSessionState,
  workspaceKeys: readonly string[],
  splitWorkspaceKeys: ReadonlySet<string>
): void {
  for (const key of workspaceKeys) {
    const rows = untabbedEditorFiles({
      worktreeId: key,
      tabs: session.unifiedTabs?.[key] ?? [],
      editorFiles: session.openFilesByWorktree?.[key]
    })
    for (const row of rows) {
      const { dirtyDraftContent } = row
      const state = store.getState()
      if (
        dirtyDraftContent === undefined ||
        row.readOnly === true ||
        (splitWorkspaceKeys.has(key) && !drawsDiffOf(state, key, row.filePath))
      ) {
        continue
      }
      const file = {
        filePath: row.filePath,
        relativePath: row.relativePath,
        worktreeId: key,
        language: row.language,
        runtimeEnvironmentId: row.runtimeEnvironmentId,
        externalSshTargetId: row.externalSshTargetId,
        mode: 'edit' as const
      }
      const { document } = buildHydratedWorkingDocument(
        state,
        { ...file, id: row.filePath, isDirty: false },
        { ...row, dirtyDraftContent }
      )
      const current = state.workingDocuments[document.id]
      if (current?.isDirty) {
        continue
      }
      store.setState({
        workingDocuments: {
          ...state.workingDocuments,
          [document.id]: { ...document, revision: (current?.revision ?? 0) + 1 }
        }
      })
      void state.openFile(file, {
        selection: 'none',
        preview: false,
        suppressActiveRuntimeFallback: true
      })
    }
  }
}
