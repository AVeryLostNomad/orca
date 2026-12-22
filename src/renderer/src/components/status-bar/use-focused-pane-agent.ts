import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import type { AppState } from '../../store/types'
import { getActiveTerminalNoteTarget } from '@/lib/agent-session/messaging/terminal/active-agent-note-target'
import { makePaneKey } from '../../../../shared/workspace-layout/stable-pane-id'
import { normalizeAgentProviderSession } from '../../../../shared/agent-session/lifecycle/agent-session-resume'

type FocusedPaneState = Pick<
  AppState,
  | 'activeWorktreeId'
  | 'activeTabType'
  | 'activeTabId'
  | 'activeTabIdByWorktree'
  | 'tabsByWorktree'
  | 'terminalLayoutsByTabId'
>

function selectFocusedPaneKey(state: FocusedPaneState): string | null {
  const worktreeId = state.activeWorktreeId
  if (!worktreeId) {
    return null
  }
  const target = getActiveTerminalNoteTarget(state, worktreeId)
  if (!target) {
    return null
  }
  try {
    return makePaneKey(target.tabId, target.leafId)
  } catch {
    // Why: makePaneKey rejects malformed tab ids; such a pane simply has no usage.
    return null
  }
}

/** The focused terminal pane, the agent it runs, and its transcript; all primitives so selectors stay stable. */
export function useFocusedPaneAgent(): {
  paneKey: string | null
  agent: string | null
  transcriptPath: string | undefined
} {
  const paneKey = useAppStoreFields(
    [
      'activeWorktreeId',
      'activeTabType',
      'activeTabId',
      'activeTabIdByWorktree',
      'tabsByWorktree',
      'terminalLayoutsByTabId'
    ],
    selectFocusedPaneKey
  )
  const agent = useAppStoreFields(
    ['agentStatusByPaneKey', 'paneForegroundAgentByPaneKey'],
    (state) => {
      if (!paneKey) {
        return null
      }
      return (
        state.agentStatusByPaneKey.get(paneKey)?.agentType ??
        state.paneForegroundAgentByPaneKey[paneKey]?.agent ??
        null
      )
    }
  )
  const transcriptPath = useAppStoreKey('agentStatusByPaneKey', (statuses) =>
    paneKey
      ? normalizeAgentProviderSession(statuses.get(paneKey)?.providerSession)?.transcriptPath
      : undefined
  )
  return { paneKey, agent, transcriptPath }
}
