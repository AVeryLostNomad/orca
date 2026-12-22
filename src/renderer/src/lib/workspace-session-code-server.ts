import type { WorkspaceSessionState } from '../../../shared/workspace-session/workspace-session-state-types'
import type { WorkspaceSessionSnapshot } from './workspace/persistence/workspace-session'

export function buildCodeServerSessionData(
  snapshot: WorkspaceSessionSnapshot
): Pick<WorkspaceSessionState, 'codeServerTabsByWorktree' | 'activeCodeServerTabIdByWorktree'> {
  return {
    codeServerTabsByWorktree: snapshot.codeServerTabsByWorktree,
    activeCodeServerTabIdByWorktree: snapshot.activeCodeServerTabIdByWorktree
  }
}
