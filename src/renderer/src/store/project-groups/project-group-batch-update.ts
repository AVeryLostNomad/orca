import type { StateCreator } from 'zustand'
import type { AppState } from '../types'
import type { RepoSlice } from '../repos/repo-state'
import type {
  ProjectGroup,
  ProjectGroupMutation
} from '../../../../shared/project/groups/project-group-types'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  projectGroupMatchesOwnerHost,
  resolveProjectGroupOwnerHostId,
  runtimeTargetForProjectGroupOwner
} from './project-group-owner-routing'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import { getRuntimeTargetHostId } from '../../runtime/rpc/targets/runtime-client-target'
import { adoptFromEndpoint } from '../host-catalog/endpoint-catalog-adoption'
import { claimHostCatalogFence } from '../host-catalog/host-catalog-fence'
import { getProjectGroupUpdateIdentity } from './project-group-catalog'
import {
  getProjectGroupUpdateCoordinator,
  type ProjectGroupMutationTicket
} from './project-group-update-coordinator'
import { persistProjectGroupUpdates } from './project-group-update-persistence'

type ProjectGroupField = keyof ProjectGroupMutation['updates']
type RoutedGroupMutation = ProjectGroupMutation & { ownerHostId: ExecutionHostId | null }
type PendingGroupWrite = RoutedGroupMutation & {
  identity: string
  ticket: ProjectGroupMutationTicket
}

/** Owner-routed group writes, coordinated so a slower reply cannot revert a newer one. */
export function createProjectGroupBatchUpdateAction(
  set: Parameters<StateCreator<AppState>>[0],
  get: Parameters<StateCreator<AppState>>[1]
): RepoSlice['updateProjectGroups'] {
  return async (mutations) => {
    const state = get()
    const routed: { target: RuntimeClientTarget; mutation: RoutedGroupMutation }[] = []
    for (const { groupId, updates, hostId } of mutations) {
      const target = runtimeTargetForProjectGroupOwner(state, groupId, hostId)
      if (!target) {
        return false
      }
      const ownerHostId = resolveProjectGroupOwnerHostId(state, groupId, hostId)
      routed.push({ target, mutation: { groupId, updates, ownerHostId } })
    }
    const coordinator = getProjectGroupUpdateCoordinator(get)
    const batches = new Map<string, { target: RuntimeClientTarget; writes: PendingGroupWrite[] }>()
    for (const { target, mutation } of routed) {
      const targetHostId = getRuntimeTargetHostId(target)
      let batch = batches.get(targetHostId)
      if (!batch) {
        batch = { target, writes: [] }
        batches.set(targetHostId, batch)
      }
      const identity = getProjectGroupUpdateIdentity(
        mutation.ownerHostId ?? targetHostId,
        mutation.groupId
      )
      const ticket = coordinator.begin(identity, Object.keys(mutation.updates))
      batch.writes.push({ ...mutation, identity, ticket })
    }
    const replies = await Promise.all(
      [...batches.values()].map(async ({ target, writes }) => {
        try {
          const groups = await persistProjectGroupUpdates(
            target,
            writes.map(({ groupId, updates }) => ({ groupId, updates }))
          )
          if (groups.some((group) => group !== null)) {
            // Why: invalidate catalog loads started before this write so they cannot revert it.
            claimHostCatalogFence(get, 'project-groups', target)
          }
          return groups.map((group, index) => ({
            write: writes[index],
            group: group ? adoptFromEndpoint(target, { kind: 'projectGroup', row: group }) : null
          }))
        } catch (err) {
          console.error('Failed to update project groups:', err)
          return writes.map((write) => ({ write, group: null }))
        }
      })
    )
    const settled = replies.flat()
    const patches: {
      write: PendingGroupWrite
      group: ProjectGroup
      fields: ProjectGroupField[]
    }[] = []
    for (const { write, group } of settled) {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the ticket was begun with the keys of this write's updates.
      const fields = coordinator.latestFields(write.identity, write.ticket) as ProjectGroupField[]
      if (
        group &&
        fields.length > 0 &&
        !coordinator.hasLaterDeletion(write.identity, write.ticket)
      ) {
        patches.push({ write, group, fields })
      }
    }
    if (patches.length > 0) {
      set((s) => ({
        projectGroups: s.projectGroups.map((group) => {
          let next = group
          for (const { write, group: saved, fields } of patches) {
            if (projectGroupMatchesOwnerHost(group, write.groupId, write.ownerHostId)) {
              next = mergeSavedFields(next, saved, fields)
            }
          }
          return next
        }),
        folderWorkspacePathStatuses: {}
      }))
    }
    for (const { write } of settled) {
      coordinator.finish(write.identity, write.ticket)
    }
    return settled.every(({ group }) => group !== null)
  }
}

/** Takes only the fields this write still owns, so concurrent edits of other fields survive.
 *  A cleared field is absent from the saved row, so fields are copied by name. */
function mergeSavedFields(
  current: ProjectGroup,
  saved: ProjectGroup,
  fields: readonly ProjectGroupField[]
): ProjectGroup {
  const next = { ...current, updatedAt: Math.max(current.updatedAt, saved.updatedAt) }
  return Object.assign(next, Object.fromEntries(fields.map((field) => [field, saved[field]])))
}
