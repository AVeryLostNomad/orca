import { session, type Session } from 'electron'
import { loadBrowserHub } from '../../browser/hub/browser-hub-loader'

export type EmbeddedWorkbenchPartition = { id: string; label: string; partition: string }

// Fail-closed: a partition is listed only after its permission and download policies are installed.
const admittedPartitions = new Set<string>()
const admittedSessions = new WeakSet<Session>()

export function isEmbeddedWorkbenchPartition(partition: string): boolean {
  return admittedPartitions.has(partition)
}

export function isEmbeddedWorkbenchSession(candidate: Session): boolean {
  return admittedSessions.has(candidate)
}

/** Lets a VS Code or Data Studio webview attach, with the same hardening as browser sessions. */
export async function admitEmbeddedWorkbenchPartition({
  id,
  label,
  partition
}: EmbeddedWorkbenchPartition): Promise<void> {
  if (admittedPartitions.has(partition)) {
    return
  }
  const hub = await loadBrowserHub()
  const profile = { id, label, partition, scope: 'isolated' as const, source: null }
  admittedSessions.add(hub.installBrowserSessionPartitionPoliciesSync(profile))
  admittedPartitions.add(partition)
  hub.installBrowserSessionPartitionPolicies(profile).catch(() => {
    console.warn(`[embedded-workbench] Failed to apply proxy to ${label}`)
  })
}

export async function retireEmbeddedWorkbenchPartition(partition: string): Promise<void> {
  admittedPartitions.delete(partition)
  const hub = await loadBrowserHub()
  const retired = session.fromPartition(partition)
  admittedSessions.delete(retired)
  hub.clearBrowserSessionPartitionPolicies(partition, retired)
  await retired.clearStorageData()
  await retired.clearCache()
}
