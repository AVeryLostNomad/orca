import { getRepoExecutionHostId, LOCAL_EXECUTION_HOST_ID } from './execution-host/execution-host'
import type { FolderWorkspace } from './folder-workspaces/folder-workspace-types'
import type { FolderHostGroup } from './folder-workspaces/folder-host-group-index'
import {
  buildProjectGroupChildIndex,
  collectProjectGroupSubtreeIds,
  type ProjectGroupChildIndex
} from './project/groups/project-groups'
import { getProjectGroupExecutionHostId } from './project/groups/project-group-host-identity'
import {
  getDeepestCommonRuntimePath,
  getRuntimePathParent
} from './file-access/runtime-path-ancestors'
import { folderWorkspaceKey } from './workspace/identity/workspace-scope'

const PROJECT_GROUP_WORKSPACE_ID_PREFIX = 'project-group:'

/** The fields derivation reads, so a catalog read over the wire derives the same row. */
type GroupWorkspaceRepo = {
  path?: string
  projectGroupId?: string | null
  connectionId?: string | null
  executionHostId?: string | null
}

type GroupWorkspaceCatalog = {
  projectGroups: readonly FolderHostGroup[]
  repos: readonly GroupWorkspaceRepo[]
  childGroupIndex?: ProjectGroupChildIndex
}

export function projectGroupWorkspaceFolderId(projectGroupId: string): string {
  return `${PROJECT_GROUP_WORKSPACE_ID_PREFIX}${projectGroupId}`
}

export function projectGroupWorkspaceKey(projectGroupId: string): string {
  return folderWorkspaceKey(projectGroupWorkspaceFolderId(projectGroupId))
}

export function getProjectGroupIdFromWorkspaceFolderId(folderWorkspaceId: string): string | null {
  if (!folderWorkspaceId.startsWith(PROJECT_GROUP_WORKSPACE_ID_PREFIX)) {
    return null
  }
  const projectGroupId = folderWorkspaceId.slice(PROJECT_GROUP_WORKSPACE_ID_PREFIX.length)
  return projectGroupId || null
}

function groupOwnsRepo(group: FolderHostGroup, repo: GroupWorkspaceRepo): boolean {
  return getRepoExecutionHostId(repo) === getProjectGroupExecutionHostId(group)
}

export function deriveProjectGroupWorkspacePath(
  args: GroupWorkspaceCatalog & { group: FolderHostGroup }
): string | null {
  if (args.group.parentPath) {
    return args.group.parentPath
  }
  const subtreeIds = collectProjectGroupSubtreeIds(
    args.childGroupIndex ?? buildProjectGroupChildIndex(args.projectGroups),
    args.group.id,
    getProjectGroupExecutionHostId(args.group)
  )
  const paths = args.repos.flatMap((repo) =>
    repo.path &&
    typeof repo.projectGroupId === 'string' &&
    subtreeIds.has(repo.projectGroupId) &&
    groupOwnsRepo(args.group, repo)
      ? [repo.path]
      : []
  )
  if (paths.length === 0) {
    return null
  }
  return paths.length === 1 ? getRuntimePathParent(paths[0]) : getDeepestCommonRuntimePath(paths)
}

export function projectGroupToFolderWorkspace(
  args: GroupWorkspaceCatalog & { group: FolderHostGroup }
): FolderWorkspace | null {
  const folderPath = deriveProjectGroupWorkspacePath(args)
  if (!folderPath) {
    return null
  }
  const groupHostId = getProjectGroupExecutionHostId(args.group)
  return {
    id: projectGroupWorkspaceFolderId(args.group.id),
    projectGroupId: args.group.id,
    name: 'Group Wide',
    // Canonical owner so host-stamped and connectionId-only group copies derive the same record.
    executionHostId: groupHostId === LOCAL_EXECUTION_HOST_ID ? null : groupHostId,
    folderPath,
    connectionId: args.group.connectionId ?? null,
    linkedTask: null,
    comment: '',
    isArchived: false,
    isUnread: false,
    isPinned: false,
    sortOrder: 0,
    lastActivityAt: args.group.updatedAt ?? 0,
    createdAt: args.group.createdAt ?? 0,
    updatedAt: args.group.updatedAt ?? 0
  }
}

/** One Group Wide row per host copy of the named group; empty for any stored folder's id. */
export function findProjectGroupWorkspaceFolders(
  folderWorkspaceId: string,
  projectGroups: readonly FolderHostGroup[],
  repos: readonly GroupWorkspaceRepo[]
): FolderWorkspace[] {
  const projectGroupId = getProjectGroupIdFromWorkspaceFolderId(folderWorkspaceId)
  if (!projectGroupId) {
    return []
  }
  return projectGroups.flatMap((group) =>
    group.id === projectGroupId
      ? (projectGroupToFolderWorkspace({ group, projectGroups, repos }) ?? [])
      : []
  )
}

export function findProjectGroupWorkspaceFolder(
  folderWorkspaceId: string,
  projectGroups: readonly FolderHostGroup[],
  repos: readonly GroupWorkspaceRepo[]
): FolderWorkspace | null {
  return findProjectGroupWorkspaceFolders(folderWorkspaceId, projectGroups, repos)[0] ?? null
}
