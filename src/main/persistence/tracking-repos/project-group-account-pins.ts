import type { PersistedState } from '../../../shared/orca-profiles/persisted-state-types'
import type {
  ProjectGroup,
  ProjectGroupUpdate
} from '../../../shared/project/groups/project-group-types'
import { getProjectGroupSubtreeIds } from '../../../shared/project/groups/project-groups'
import { getProjectGroupExecutionHostId } from '../../../shared/project/groups/project-group-host-identity'
import { getRepoExecutionHostId } from '../../../shared/execution-host/execution-host'
import {
  PROJECT_ACCOUNT_PIN_FIELDS,
  type ProjectAccountPinField
} from '../../../shared/project-account-pin-types'

export type ClearedAccountPinCounts = { clearedProjects: number; clearedGroups: number }

export function applyProjectGroupAccountPins(
  group: ProjectGroup,
  updates: ProjectGroupUpdate
): void {
  for (const field of PROJECT_ACCOUNT_PIN_FIELDS) {
    if (!(field in updates)) {
      continue
    }
    const value = updates[field]
    if (typeof value === 'string' && value.trim()) {
      group[field] = value
    } else {
      delete group[field]
    }
  }
}

/** Clears `field` on every project and subgroup below `groupId` so they all inherit its value. */
export function clearDescendantAccountPins(
  state: PersistedState,
  groupId: string,
  field: ProjectAccountPinField
): ClearedAccountPinCounts | null {
  const rootGroup = (state.projectGroups ?? []).find((group) => group.id === groupId)
  if (!rootGroup) {
    return null
  }
  const hostId = getProjectGroupExecutionHostId(rootGroup)
  const subtreeIds = getProjectGroupSubtreeIds(state.projectGroups ?? [], groupId, hostId)
  let clearedGroups = 0
  for (const group of state.projectGroups ?? []) {
    if (
      group.id !== groupId &&
      subtreeIds.has(group.id) &&
      getProjectGroupExecutionHostId(group) === hostId &&
      group[field]
    ) {
      delete group[field]
      group.updatedAt = Date.now()
      clearedGroups += 1
    }
  }
  let clearedProjects = 0
  state.repos = state.repos.map((repo) => {
    if (
      !repo.projectGroupId ||
      !subtreeIds.has(repo.projectGroupId) ||
      getRepoExecutionHostId(repo) !== hostId ||
      !repo[field]
    ) {
      return repo
    }
    clearedProjects += 1
    const next = { ...repo }
    delete next[field]
    return next
  })
  return { clearedProjects, clearedGroups }
}
