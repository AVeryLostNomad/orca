import type { OpenFile } from '@/store/slices/editor/types/open-file'
import {
  toRuntimeExecutionHostId,
  toSshExecutionHostId
} from '../../../../../../shared/execution-host/execution-host'
import type { WatchConsumer } from './editor-external-sidebar-watch'

export function getOpenFileRuntimeOwner(
  file: Pick<OpenFile, 'runtimeEnvironmentId'>
): string | null {
  return file.runtimeEnvironmentId?.trim() || null
}

/** The host an open file was opened on; never the current selection, which may name another host's same-id workspace. */
export function getOpenFileWatchConsumer(
  file: Pick<OpenFile, 'externalSshTargetId' | 'operationProvenance' | 'runtimeEnvironmentId'>
): WatchConsumer {
  const owner = getOpenFileRuntimeOwner(file)
  const capturedHostId = file.operationProvenance?.generation.route.executionHostId
  return {
    owner,
    hostId:
      capturedHostId ??
      (file.externalSshTargetId
        ? toSshExecutionHostId(file.externalSshTargetId)
        : owner
          ? toRuntimeExecutionHostId(owner)
          : null)
  }
}

export function addWatchConsumer(
  consumersByWorktreeId: Map<string, Map<string, WatchConsumer>>,
  worktreeId: string,
  consumer: WatchConsumer
): void {
  let consumers = consumersByWorktreeId.get(worktreeId)
  if (!consumers) {
    consumers = new Map()
    consumersByWorktreeId.set(worktreeId, consumers)
  }
  consumers.set(`${consumer.owner ?? ''}::${consumer.hostId ?? ''}`, consumer)
}
