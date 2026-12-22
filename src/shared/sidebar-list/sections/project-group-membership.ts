import type { ExecutionHostId } from '../../execution-host/execution-host'
import {
  getProjectGroupExecutionHostId,
  getProjectGroupHostIdentity
} from '../../project/groups/project-group-host-identity'
import type { ProjectGroup } from '../../project/groups/project-group-types'
import { getRepoHostIdentityForParts } from '../../repository/repo-host-identity'

export type ProjectGroupLookup = (
  groupId: string,
  hostId: ExecutionHostId
) => ProjectGroup | undefined

/** One group per host and id. The same id can be registered on several hosts. */
export function getHostDistinctProjectGroups(
  projectGroups: readonly ProjectGroup[]
): ProjectGroup[] {
  const groups = new Map<string, ProjectGroup>()
  for (const group of projectGroups) {
    const identity = getProjectGroupHostIdentity(group)
    if (!groups.has(identity)) {
      groups.set(identity, group)
    }
  }
  return [...groups.values()]
}

/** A member's group: its own host's copy, else the copy an id-only lookup finds (#30045). */
export function createProjectGroupLookup(
  projectGroups: readonly ProjectGroup[]
): ProjectGroupLookup {
  const byIdentity = new Map<string, ProjectGroup>()
  const byId = new Map<string, ProjectGroup>()
  for (const group of getHostDistinctProjectGroups(projectGroups)) {
    byIdentity.set(getProjectGroupHostIdentity(group), group)
    byId.set(group.id, group)
  }
  return (groupId, hostId) =>
    byIdentity.get(getRepoHostIdentityForParts(groupId, hostId)) ?? byId.get(groupId)
}

/** Each group's listed parent; a missing parent or a parent cycle leaves the group at the root. */
export function resolveProjectGroupParents(
  projectGroups: readonly ProjectGroup[],
  lookup: ProjectGroupLookup
): Map<ProjectGroup, ProjectGroup | null> {
  const parentOf = new Map<ProjectGroup, ProjectGroup | null>()
  for (const group of projectGroups) {
    const parent = group.parentGroupId
      ? lookup(group.parentGroupId, getProjectGroupExecutionHostId(group))
      : undefined
    parentOf.set(group, parent && parent !== group ? parent : null)
  }
  for (const group of projectGroups) {
    const chain: ProjectGroup[] = []
    const chainIndex = new Map<ProjectGroup, number>()
    let current: ProjectGroup | null = group
    while (current) {
      const cycleStart = chainIndex.get(current)
      if (cycleStart !== undefined) {
        chain.slice(cycleStart).forEach((member) => parentOf.set(member, null))
        break
      }
      chainIndex.set(current, chain.length)
      chain.push(current)
      current = parentOf.get(current) ?? null
    }
  }
  return parentOf
}

/** A member's groups, outermost first. */
export function getProjectGroupPath(
  projectGroups: readonly ProjectGroup[],
  groupId: string | null | undefined,
  hostId: ExecutionHostId
): ProjectGroup[] {
  if (!groupId) {
    return []
  }
  const groups = getHostDistinctProjectGroups(projectGroups)
  const lookup = createProjectGroupLookup(groups)
  const parentOf = resolveProjectGroupParents(groups, lookup)
  const path: ProjectGroup[] = []
  for (let group = lookup(groupId, hostId) ?? null; group; group = parentOf.get(group) ?? null) {
    path.unshift(group)
  }
  return path
}
