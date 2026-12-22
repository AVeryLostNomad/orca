import type { ProjectGroup } from '../../../../../../shared/project/groups/project-group-types'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import {
  getProjectGroupHeaderKey,
  PROJECTS_SECTION_GROUP_KEY
} from '../../../../../../shared/sidebar-list/sections/group-keys'
import type { ProjectGroupingModel } from '../../../../../../shared/sidebar-list/sections/project-section-grouping'
import { getProjectGroupPath } from '../../../../../../shared/sidebar-list/sections/project-group-membership'
import {
  getRepoExecutionHostId,
  type ExecutionHostId
} from '../../../../../../shared/execution-host/execution-host'
import { getProjectGroupExecutionHostId } from '../../../../../../shared/project/groups/project-group-host-identity'

function getProjectIdFromHeaderRowKey(rowKey: string): string | null {
  if (!rowKey.startsWith('project:')) {
    return null
  }
  const withoutPrefix = rowKey.slice('project:'.length)
  const setupSeparator = withoutPrefix.indexOf('::setup:')
  return setupSeparator === -1 ? withoutPrefix : withoutPrefix.slice(0, setupSeparator)
}

function getRepoIdsFromHeaderRowKey(
  rowKey: string,
  repoMap: Map<string, Repo>,
  projectGrouping?: ProjectGroupingModel
): string[] {
  if (rowKey.startsWith('repo:')) {
    return [rowKey.slice('repo:'.length)]
  }
  const setupMarker = '::setup:'
  const setupIndex = rowKey.indexOf(setupMarker)
  if (rowKey.startsWith('project:') && setupIndex !== -1) {
    return [rowKey.slice(setupIndex + setupMarker.length)]
  }
  const projectId = getProjectIdFromHeaderRowKey(rowKey)
  if (!projectId) {
    return []
  }
  const repoIds = new Set<string>()
  for (const setup of projectGrouping?.projectHostSetups ?? []) {
    if (setup.projectId === projectId && repoMap.has(setup.repoId)) {
      repoIds.add(setup.repoId)
    }
  }
  const project = projectGrouping?.projects.find((candidate) => candidate.id === projectId)
  for (const repoId of project?.sourceRepoIds ?? []) {
    if (repoMap.has(repoId)) {
      repoIds.add(repoId)
    }
  }
  return [...repoIds]
}

function getProjectGroupAncestorKeys(
  projectGroupId: string | null | undefined,
  hostId: ExecutionHostId,
  projectGroups: readonly ProjectGroup[]
): string[] {
  return getProjectGroupPath(projectGroups, projectGroupId, hostId).map(getProjectGroupHeaderKey)
}

export function getSidebarRowRevealAncestorKeys(args: {
  rowKey: string
  repoMap: Map<string, Repo>
  projectGroups: readonly ProjectGroup[]
  projectGrouping?: ProjectGroupingModel
}): string[] {
  if (args.rowKey.startsWith('project-group:')) {
    const group = args.projectGroups.find(
      (candidate) => getProjectGroupHeaderKey(candidate) === args.rowKey
    )
    return group
      ? getProjectGroupAncestorKeys(
          group.parentGroupId,
          getProjectGroupExecutionHostId(group),
          args.projectGroups
        )
      : []
  }
  const keys = new Set<string>()
  for (const repoId of getRepoIdsFromHeaderRowKey(
    args.rowKey,
    args.repoMap,
    args.projectGrouping
  )) {
    const repo = args.repoMap.get(repoId)
    if (!repo) {
      continue
    }
    for (const key of getProjectGroupAncestorKeys(
      repo.projectGroupId,
      getRepoExecutionHostId(repo),
      args.projectGroups
    )) {
      keys.add(key)
    }
  }
  return [...keys]
}

/** A found row lives in the Projects list, so a folded Projects section is its outermost collapsed
 * ancestor: unfold it the same way, and let the reveal rerun with real geometry. True when it toggled. */
export function unfoldProjectsSectionForReveal(args: {
  collapsedGroups: ReadonlySet<string>
  toggleGroup: (key: string) => void
}): boolean {
  if (!args.collapsedGroups.has(PROJECTS_SECTION_GROUP_KEY)) {
    return false
  }
  args.toggleGroup(PROJECTS_SECTION_GROUP_KEY)
  return true
}
