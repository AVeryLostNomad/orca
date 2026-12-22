import type { AppState } from '../../types'
import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import { parseWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { isHostCatalogIdentityCurrent } from '../../host-catalog/host-catalog-fence'
import { worktreeCatalogConfirmsAbsence } from '../../slices/worktrees/listing/worktree-catalog-absence'
import { selectFolderWorkspaceOnHost } from '../../folder-workspaces/folder-workspace-record-index'
import {
  getRuntimeTargetHostId,
  ipcOrRuntimeTargetForHostId
} from '../../../runtime/rpc/targets/runtime-client-target'

export function workspaceCatalogConfirmsAbsence(
  state: AppState,
  workspaceId: string,
  hostId: ExecutionHostId
): boolean {
  const scope = parseWorkspaceKey(workspaceId)
  if (scope?.type !== 'folder') {
    return worktreeCatalogConfirmsAbsence(state, scope?.worktreeId ?? workspaceId, hostId)
  }

  const target = ipcOrRuntimeTargetForHostId(hostId)
  const catalog = target && state.folderWorkspaceCatalogByHost[getRuntimeTargetHostId(target)]
  return Boolean(
    catalog &&
    isHostCatalogIdentityCurrent(state, catalog) &&
    !selectFolderWorkspaceOnHost(state, scope.folderWorkspaceId, hostId)
  )
}
