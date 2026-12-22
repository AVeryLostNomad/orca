import { getRepoHostIdentityForParts } from '../../repository/repo-host-identity'
import {
  getProjectGroupExecutionHostId,
  getProjectGroupHostIdentity
} from './project-group-host-identity'
import type { ProjectGroup } from './project-group-types'

/** Clears, in place, parent links that name the group itself, a missing group, or close a cycle. */
export function clearBrokenProjectGroupParentLinks(groups: readonly ProjectGroup[]): void {
  const groupByIdentity = new Map(
    groups.map((group) => [getProjectGroupHostIdentity(group), group])
  )
  for (const group of groups) {
    const parentIdentity = group.parentGroupId
      ? getRepoHostIdentityForParts(group.parentGroupId, getProjectGroupExecutionHostId(group))
      : null
    if (
      !parentIdentity ||
      parentIdentity === getProjectGroupHostIdentity(group) ||
      !groupByIdentity.has(parentIdentity)
    ) {
      group.parentGroupId = null
    }
  }
  for (const group of groups) {
    const seenInChain = new Map<string, number>()
    const chain: ProjectGroup[] = []
    let current: ProjectGroup | undefined = group
    while (current) {
      const identity = getProjectGroupHostIdentity(current)
      const cycleStart = seenInChain.get(identity)
      if (cycleStart !== undefined) {
        for (const cycleGroup of chain.slice(cycleStart)) {
          cycleGroup.parentGroupId = null
        }
        break
      }
      seenInChain.set(identity, chain.length)
      chain.push(current)
      current = current.parentGroupId
        ? groupByIdentity.get(
            getRepoHostIdentityForParts(
              current.parentGroupId,
              getProjectGroupExecutionHostId(current)
            )
          )
        : undefined
    }
  }
}
