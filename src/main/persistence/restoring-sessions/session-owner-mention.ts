import type { WorkspaceSessionState } from '../../../shared/workspace-session/workspace-session-state-types'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** Cheap presence check over owner-keyed maps and owner-tagged rows. */
export function sessionMentionsOwnerKey(
  session: WorkspaceSessionState | undefined,
  ownerKey: string
): boolean {
  if (!session) {
    return false
  }
  if (session.activeWorkspaceKey === ownerKey || session.activeWorktreeId === ownerKey) {
    return true
  }
  const values: unknown[] = Object.values(session)
  for (const value of values) {
    if (!value || typeof value !== 'object') {
      continue
    }
    if (Array.isArray(value)) {
      if (value.some((entry: unknown) => entry === ownerKey)) {
        return true
      }
      continue
    }
    if (ownerKey in value) {
      return true
    }
    const rows: unknown[] = Object.values(value)
    if (rows.some((row) => isRecord(row) && row.worktreeId === ownerKey)) {
      return true
    }
  }
  return false
}
