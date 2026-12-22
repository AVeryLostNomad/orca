import {
  LOCAL_EXECUTION_HOST_ID,
  normalizeExecutionHostId,
  toSshExecutionHostId,
  type ExecutionHostId
} from '../../execution-host/execution-host'
import { getRepoHostIdentityForParts } from '../../repository/repo-host-identity'
import type { ProjectGroup } from './project-group-types'

export function getProjectGroupExecutionHostId(
  group: Pick<ProjectGroup, 'connectionId' | 'executionHostId'>,
  defaultHostId: ExecutionHostId = LOCAL_EXECUTION_HOST_ID
): ExecutionHostId {
  const executionHostId = normalizeExecutionHostId(group.executionHostId)
  if (executionHostId) {
    return executionHostId
  }
  const connectionId = group.connectionId?.trim()
  return connectionId ? toSshExecutionHostId(connectionId) : defaultHostId
}

export function getProjectGroupHostIdentity(
  group: Pick<ProjectGroup, 'id' | 'connectionId' | 'executionHostId'>,
  defaultHostId: ExecutionHostId = LOCAL_EXECUTION_HOST_ID
): string {
  return getRepoHostIdentityForParts(group.id, getProjectGroupExecutionHostId(group, defaultHostId))
}
