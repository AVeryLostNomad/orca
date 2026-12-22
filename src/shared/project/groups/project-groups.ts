import { THREAD_HOME_GROUP_PREFIX } from '../../folder-workspaces/thread-home'
import { getDefaultRepoHookSettings } from '../../workspace-setup/repo-hook-settings-defaults'
import {
  getRepoExecutionHostId,
  LOCAL_EXECUTION_HOST_ID,
  normalizeExecutionHostId,
  type ExecutionHostId
} from '../../execution-host/execution-host'
import {
  getProjectGroupExecutionHostId,
  getProjectGroupHostIdentity
} from './project-group-host-identity'
import { clearBrokenProjectGroupParentLinks } from './project-group-parent-links'
import type { ProjectGroup, ProjectGroupCreatedFrom } from './project-group-types'
import type { Repo } from '../../repository/repo-types'
import { sanitizeRepoIcon } from '../../repository/appearance/repo-icon'
import {
  PROJECT_ACCOUNT_PIN_FIELDS,
  type ProjectAccountPins
} from '../../project-account-pin-types'
import { createNonSecureContextUuid } from '../../identifiers/non-secure-context-uuid'
import { getRepoHostIdentityForParts } from '../../repository/repo-host-identity'

export const UNGROUPED_PROJECT_GROUP_KEY = 'project-group:ungrouped'

export function normalizeProjectGroupName(name: string, fallback = 'Untitled group'): string {
  const trimmed = name.trim()
  return trimmed.length > 0 ? trimmed : fallback
}

export function createProjectGroup(input: {
  name: string
  parentPath?: string | null
  connectionId?: string | null
  parentGroupId?: string | null
  createdFrom: ProjectGroupCreatedFrom
  tabOrder: number
  now?: number
}): ProjectGroup {
  const now = input.now ?? Date.now()
  return {
    id:
      input.createdFrom === 'thread-home'
        ? THREAD_HOME_GROUP_PREFIX + createNonSecureContextUuid()
        : createNonSecureContextUuid(),
    name: normalizeProjectGroupName(input.name),
    parentPath: input.parentPath ?? null,
    connectionId: input.connectionId ?? null,
    parentGroupId: input.parentGroupId ?? null,
    createdFrom: input.createdFrom,
    tabOrder: input.tabOrder,
    isCollapsed: false,
    color: null,
    icon: null,
    createdAt: now,
    updatedAt: now
  }
}

function normalizeProjectGroupAccountPins(raw: Partial<ProjectGroup>): ProjectAccountPins {
  const pins: ProjectAccountPins = {}
  for (const field of PROJECT_ACCOUNT_PIN_FIELDS) {
    const value = raw[field]
    if (typeof value === 'string' && value.trim()) {
      pins[field] = value
    }
  }
  return pins
}

export function normalizeProjectGroups(value: unknown): ProjectGroup[] {
  if (!Array.isArray(value)) {
    return []
  }
  const groups: ProjectGroup[] = []
  const seen = new Set<string>()
  for (const candidate of value) {
    if (!candidate || typeof candidate !== 'object') {
      continue
    }
    const raw = candidate as Partial<ProjectGroup>
    if (typeof raw.id !== 'string') {
      continue
    }
    const now = Date.now()
    const executionHostId = normalizeExecutionHostId(raw.executionHostId)
    const connectionId =
      typeof raw.connectionId === 'string'
        ? raw.connectionId
        : raw.connectionId === null
          ? null
          : null
    const identity = getProjectGroupHostIdentity({
      id: raw.id,
      connectionId,
      executionHostId
    })
    if (seen.has(identity)) {
      continue
    }
    seen.add(identity)
    groups.push({
      id: raw.id,
      name: normalizeProjectGroupName(typeof raw.name === 'string' ? raw.name : ''),
      ...(raw.hookSettings
        ? {
            hookSettings: {
              ...getDefaultRepoHookSettings(),
              ...raw.hookSettings,
              scripts: { ...getDefaultRepoHookSettings().scripts, ...raw.hookSettings.scripts }
            }
          }
        : {}),
      parentPath: typeof raw.parentPath === 'string' ? raw.parentPath : null,
      connectionId,
      parentGroupId: typeof raw.parentGroupId === 'string' ? raw.parentGroupId : null,
      createdFrom:
        raw.createdFrom === 'manual' ||
        raw.createdFrom === 'folder-scan' ||
        raw.createdFrom === 'migration' ||
        raw.createdFrom === 'thread-home'
          ? raw.createdFrom
          : 'manual',
      tabOrder:
        typeof raw.tabOrder === 'number' && Number.isFinite(raw.tabOrder) ? raw.tabOrder : 0,
      ...(typeof raw.rootProjectOrder === 'number' && Number.isFinite(raw.rootProjectOrder)
        ? { rootProjectOrder: raw.rootProjectOrder }
        : {}),
      isCollapsed: raw.isCollapsed === true,
      color: typeof raw.color === 'string' ? raw.color : null,
      // Keep an absent icon absent so normalized rows round-trip byte-identically (orcad catalog).
      ...(raw.icon === undefined ? {} : { icon: sanitizeRepoIcon(raw.icon) ?? null }),
      ...normalizeProjectGroupAccountPins(raw),
      createdAt:
        typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : now,
      updatedAt:
        typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : now,
      ...(executionHostId ? { executionHostId } : {})
    })
  }
  groups.sort(
    (left, right) => left.tabOrder - right.tabOrder || left.name.localeCompare(right.name)
  )
  clearBrokenProjectGroupParentLinks(groups)
  return groups
}

export function clearMissingProjectGroupMemberships(repos: Repo[], groups: ProjectGroup[]): Repo[] {
  const groupIdentities = new Set(groups.map((group) => getProjectGroupHostIdentity(group)))
  const legacyGroupIds = new Set(
    groups
      .filter((group) => !group.connectionId && !normalizeExecutionHostId(group.executionHostId))
      .map((group) => group.id)
  )
  return repos.map((repo) =>
    repo.projectGroupId &&
    !legacyGroupIds.has(repo.projectGroupId) &&
    !groupIdentities.has(
      getRepoHostIdentityForParts(repo.projectGroupId, getRepoExecutionHostId(repo))
    )
      ? { ...repo, projectGroupId: null }
      : repo
  )
}

export type ProjectGroupChildIndex = ReadonlyMap<string, string[]>

/** Build once and reuse when collecting subtrees for more than one root. */
export function buildProjectGroupChildIndex(
  groups: readonly Pick<ProjectGroup, 'id' | 'parentGroupId' | 'connectionId' | 'executionHostId'>[]
): ProjectGroupChildIndex {
  const childGroupsByParentIdentity = new Map<string, string[]>()
  const identities = new Set(groups.map((group) => getProjectGroupHostIdentity(group)))
  for (const group of groups) {
    if (!group.parentGroupId) {
      continue
    }
    const hostId = getProjectGroupExecutionHostId(group)
    const parentIdentity = getRepoHostIdentityForParts(group.parentGroupId, hostId)
    if (!identities.has(parentIdentity)) {
      continue
    }
    const children = childGroupsByParentIdentity.get(parentIdentity) ?? []
    children.push(group.id)
    childGroupsByParentIdentity.set(parentIdentity, children)
  }
  return childGroupsByParentIdentity
}

/** The host whose copy of a bare group id is meant: the local copy when there is one. */
function resolveRootGroupHostId(
  groups: readonly Pick<ProjectGroup, 'id' | 'connectionId' | 'executionHostId'>[],
  rootGroupId: string
): ExecutionHostId {
  let hostId: ExecutionHostId | null = null
  for (const group of groups) {
    if (group.id !== rootGroupId) {
      continue
    }
    const candidate = getProjectGroupExecutionHostId(group)
    if (candidate === LOCAL_EXECUTION_HOST_ID) {
      return candidate
    }
    hostId ??= candidate
  }
  return hostId ?? LOCAL_EXECUTION_HOST_ID
}

export function getProjectGroupSubtreeIds(
  groups: readonly Pick<
    ProjectGroup,
    'id' | 'parentGroupId' | 'connectionId' | 'executionHostId'
  >[],
  rootGroupId: string,
  rootHostId: ExecutionHostId = resolveRootGroupHostId(groups, rootGroupId)
): Set<string> {
  return collectProjectGroupSubtreeIds(buildProjectGroupChildIndex(groups), rootGroupId, rootHostId)
}

export function collectProjectGroupSubtreeIds(
  childGroupsByParentIdentity: ProjectGroupChildIndex,
  rootGroupId: string,
  rootHostId: ExecutionHostId
): Set<string> {
  const subtreeIds = new Set<string>()
  const pending = [rootGroupId]
  while (pending.length > 0) {
    const groupId = pending.pop()!
    if (subtreeIds.has(groupId)) {
      continue
    }
    subtreeIds.add(groupId)
    // Wide imported trees can exceed V8’s spread argument limit; append children individually.
    for (const childGroupId of childGroupsByParentIdentity.get(
      getRepoHostIdentityForParts(groupId, rootHostId)
    ) ?? []) {
      pending.push(childGroupId)
    }
  }
  return subtreeIds
}

/** Use explicit group rank, else global repo rank, so drag midpoint math and sidebar order agree. */
export function getEffectiveProjectGroupManualRank(
  repo: Pick<Repo, 'id' | 'projectGroupOrder'> | undefined,
  repoOrderRankById?: ReadonlyMap<string, number>,
  siblingFallbackIndex?: number
): number {
  if (!repo) {
    return Number.POSITIVE_INFINITY
  }
  const order = repo.projectGroupOrder
  if (typeof order === 'number' && Number.isFinite(order)) {
    return order
  }
  const repoRank = repoOrderRankById?.get(repo.id)
  if (repoRank !== undefined) {
    return repoRank * 1000
  }
  if (siblingFallbackIndex !== undefined) {
    return siblingFallbackIndex * 1000
  }
  return Number.POSITIVE_INFINITY
}

export function getNextProjectGroupOrder(repos: readonly Repo[], groupId: string | null): number {
  let max = -1
  for (const repo of repos) {
    if ((repo.projectGroupId ?? null) !== groupId) {
      continue
    }
    const order = repo.projectGroupOrder
    if (typeof order === 'number' && Number.isFinite(order)) {
      max = Math.max(max, order)
    }
  }
  return max + 1
}

/** Deduplicate group IDs in first-seen order with last-copy values, matching id-keyed lookup behavior across host copies (#30045). */
export function getDistinctProjectGroups<T extends Pick<ProjectGroup, 'id'>>(
  projectGroups: readonly T[]
): T[] {
  return [...new Map(projectGroups.map((group) => [group.id, group])).values()]
}
