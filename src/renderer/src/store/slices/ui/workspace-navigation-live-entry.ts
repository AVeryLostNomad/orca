import { isWorkspaceOwnedByThisWindow } from '@/lib/workspace/ownership/window-ownership-client'
import type { WindowOwnershipSnapshot } from '../../../../../shared/window-ownership/window-claims'
import { findFirstIndexedWorktree } from '../../../lib/workspace/ownership/worktree-runtime-owner-index'
import { parseExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import { parseWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import type { AppState } from '../../types'
import { selectFolderWorkspaceCopies } from '../../folder-workspaces/folder-workspace-record-index'
import { selectWorktreesByRepo } from '../../workspaces/catalog/workspace-record-fields'

export type WorkspaceHistoryCatalog = Pick<
  AppState,
  'folderWorkspaces' | 'projectGroups' | 'repos' | 'worktreesByRepo'
>

/** True when a workspace history entry still exists and is owned by the current window (W28). */
export function isLiveWorkspaceHistoryEntry(
  entry: string,
  state: WorkspaceHistoryCatalog,
  ownershipSnapshot?: WindowOwnershipSnapshot
): boolean {
  const workspaceScope = parseWorkspaceKey(entry)
  if (workspaceScope?.type === 'folder') {
    const folder = selectFolderWorkspaceCopies(state, workspaceScope.folderWorkspaceId)[0]
    const hostId = parseExecutionHostId(folder?.executionHostId)?.id ?? null
    return folder !== undefined && isWorkspaceOwnedByThisWindow(entry, hostId, ownershipSnapshot)
  }
  const worktree = findFirstIndexedWorktree(selectWorktreesByRepo(state), entry)
  return (
    worktree !== undefined &&
    isWorkspaceOwnedByThisWindow(entry, worktree.hostId ?? null, ownershipSnapshot)
  )
}
