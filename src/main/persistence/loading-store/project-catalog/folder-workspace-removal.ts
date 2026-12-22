import { dropOrcadTerminalRestoreHintsForWorktrees } from '../../migrating-orcad-catalog/terminal-history/orcad-terminal-restore-hint-store'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { keepsWslMovedFolderSessions } from '../../moving-wsl-projects/desktop-state/wsl-moved-chat-record-lookup'
import type { FolderWorkspacePersistenceOperations } from '../../restoring-sessions/folder-workspace-operations'
import type { StoreRuntimeState } from '../store-runtime-state'

/** Removes the folder and its terminal restore hints; a WSL-moved folder's sessions stay, so their hints do too. */
export function removeFolderWorkspaceAndRestoreHints(
  operations: FolderWorkspacePersistenceOperations,
  restoreHints: StoreRuntimeState['orcadTerminalRestoreHints'],
  id: string
): boolean {
  const keepSessions = keepsWslMovedFolderSessions(operations.getFolderWorkspace(id))
  const removed = operations.removeFolderWorkspace(id)
  if (removed && !keepSessions) {
    const workspaceKey = folderWorkspaceKey(id)
    dropOrcadTerminalRestoreHintsForWorktrees(
      restoreHints,
      (worktreeId) => worktreeId === workspaceKey
    )
  }
  return removed
}
