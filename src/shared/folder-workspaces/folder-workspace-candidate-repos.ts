import type { FolderWorkspace } from './folder-workspace-types'
import {
  buildProjectGroupChildIndex,
  collectProjectGroupSubtreeIds
} from '../project/groups/project-groups'
import {
  findProjectGroupWorkspaceFolders,
  getProjectGroupIdFromWorkspaceFolderId
} from '../project-group-workspace'
import { isPathInsideOrEqual } from '../file-access/cross-platform-path'
import { normalizeFolderHostGroups, type FolderHostGroup } from './folder-host-group-index'
import type {
  FolderHostCatalog,
  FolderHostRepo,
  FolderHostWorkspace,
  QualifiedFolderHostState
} from './folder-workspace-execution-host'
import {
  getRepoExecutionHostId,
  normalizeHostPart,
  parseExecutionHostId,
  type ExecutionHostId
} from '../execution-host/execution-host'

/** Resolve legacy connectionId and unified SSH ownership in both candidate filters and the resolver; raw reads can discard SSH-only rows early.
 * Non-SSH hosts retain raw connectionId for runtime-nested targets, which require the environment to dial. */
export function getRepoScopeConnectionId(repo: FolderHostRepo): string | null {
  const host = parseExecutionHostId(getRepoExecutionHostId(repo))
  return host?.kind === 'ssh' ? host.targetId : normalizeHostPart(repo.connectionId)
}

/** Stored rows win; otherwise a project group's Group Wide workspace, which is derived and never stored. */
export function findFolderWorkspaceRows<W extends FolderHostWorkspace>(
  state: QualifiedFolderHostState<W>,
  folderWorkspaceId: string,
  storedRows: readonly W[] = state.folderWorkspaces?.filter(
    (entry) => entry.id === folderWorkspaceId
  ) ?? []
): readonly (W | FolderWorkspace)[] {
  return storedRows.length > 0 || !state.projectGroups
    ? storedRows
    : findProjectGroupWorkspaceFolders(
        folderWorkspaceId,
        normalizeFolderHostGroups(state.projectGroups),
        state.repos ?? []
      )
}

/** Nested groups are linked within one host, so start from the group copy on the folder's own host. */
function getRootGroupHostId(
  workspace: FolderHostWorkspace,
  groups: readonly FolderHostGroup[]
): ExecutionHostId {
  const workspaceHostId = getRepoExecutionHostId(workspace)
  const groupHostIds = groups.map(getRepoExecutionHostId)
  return groupHostIds.includes(workspaceHostId)
    ? workspaceHostId
    : (groupHostIds[0] ?? workspaceHostId)
}

export function getFolderScopeCandidateRepos<R extends FolderHostRepo>(
  state: FolderHostCatalog<R>,
  workspace: FolderHostWorkspace,
  groups: readonly FolderHostGroup[],
  connectionId: string | null,
  children = buildProjectGroupChildIndex(state.projectGroups)
): R[] {
  const { folderPath } = workspace
  const groupIds = collectProjectGroupSubtreeIds(
    children,
    workspace.projectGroupId,
    getRootGroupHostId(workspace, groups)
  )
  // Classify once rather than reading projectGroupId in two filters before the same path predicate.
  const groupRepos: R[] = []
  const pathRepos: R[] = []
  for (const repo of state.repos) {
    const projectGroupId = repo.projectGroupId
    if (typeof projectGroupId === 'string' && groupIds.has(projectGroupId)) {
      groupRepos.push(repo)
    } else if (folderPath && repo.path && isPathInsideOrEqual(folderPath, repo.path)) {
      pathRepos.push(repo)
    }
  }
  if (connectionId) {
    return [
      ...groupRepos,
      ...pathRepos.filter((repo) => getRepoScopeConnectionId(repo) === connectionId)
    ]
  }
  if (groupRepos.length === 0) {
    return pathRepos
  }
  // Resolve both sides or legacy/unified group comparisons diverge again.
  const groupConnectionIds = new Set(groupRepos.map(getRepoScopeConnectionId))
  return [
    ...groupRepos,
    ...pathRepos.filter((repo) => groupConnectionIds.has(getRepoScopeConnectionId(repo)))
  ]
}

export function findFolderWorkspaceCandidateRepos<R extends FolderHostRepo>(
  state: FolderHostCatalog<R>,
  folderWorkspaceId: string
): R[] {
  const rows = findFolderWorkspaceRows(state, folderWorkspaceId)
  if (rows.length !== 1) {
    return []
  }
  const [row] = rows
  const groups = state.projectGroups.filter((group) => group.id === row.projectGroupId)
  const connectionId = folderScopeConnectionId(row, groups)
  if (!getProjectGroupIdFromWorkspaceFolderId(row.id)) {
    return getFolderScopeCandidateRepos(state, row, groups, connectionId)
  }
  // Group Wide runs on the group's own host; projects the group holds on other hosts are not in it.
  const hostId = getRepoExecutionHostId(row)
  return getFolderScopeCandidateRepos(
    { ...state, repos: state.repos.filter((repo) => getRepoExecutionHostId(repo) === hostId) },
    row,
    groups,
    connectionId
  )
}

export function folderScopeConnectionId(
  workspace: FolderHostWorkspace,
  groups: readonly FolderHostGroup[]
): string | null {
  const connections = new Set(groups.map(getRepoScopeConnectionId))
  return (
    normalizeHostPart(workspace.connectionId) ??
    (connections.size === 1 ? [...connections][0] : null)
  )
}
