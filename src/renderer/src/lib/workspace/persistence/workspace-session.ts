import type { WorkspaceSessionState } from '../../../../../shared/workspace-session/workspace-session-state-types'
import { pruneLocalTerminalScrollbackBuffers } from '../../../../../shared/workspace-session/workspace-session-terminal-buffers'
import { normalizeBrowserHistoryEntries } from '../../../../../shared/workspace-session/workspace-session-browser-history'
import { normalizeWorkspaceDocHistoryEntries } from '../../../../../shared/workspace-session/workspace-doc-history'
import type { AppState } from '../../../store/types'
import { getRepoIdFromWorktreeId } from '../../../../../shared/worktree/id'
import { getIndexedRepoMap } from '../../../store/repos/repository-catalog-index'
import { getIndexedLastWorktreeRepoId, hasAnySshRepo } from './workspace-session-terminal-indexes'
import { getRepoSshConnectionId } from '../../../../../shared/execution-host/execution-host'
import { buildPersistedUnifiedTabSessionData } from './workspace-session-unified-tabs'
import { buildLastVisitedAtByWorktreeId } from './workspace-session-focus-recency'
import { buildSleepingAgentSessionData } from './workspace-session-sleeping-agents'
import { buildCodeServerSessionData } from '../../workspace-session-code-server'
import { buildDataStudioSessionData } from '../../workspace-session-data-studio'
import { buildActiveConnectionIdsAtShutdown } from './workspace-session-reconnect-targets'
import { withoutStagedBrowserTabs } from './workspace-session-staged-browser-tabs'
import { savedWorkspaceKey } from './workspace-session-view-routing'
import { buildBrowserSessionData } from './workspace-session-browser-tabs'
import { buildEditorSessionData } from '../../workspace-session-editor'
import { pickCloseIntents, type CloseIntentFields } from './workspace-session-close-intents'
import { buildSanitizedTabsByWorktree } from './workspace-session-sanitized-tabs'

/** Why (issue #1158): require both flags so a hydration failure can't overwrite orca-data.json with empty error-path state. */
export function shouldPersistWorkspaceSession(
  state: Pick<AppState, 'workspaceSessionReady' | 'hydrationSucceeded'>
): boolean {
  return state.workspaceSessionReady && state.hydrationSucceeded
}

export type WorkspaceSessionSnapshot = Pick<
  AppState,
  | 'activeRepoId'
  | 'activeWorkspaceKey'
  | 'activeWorktreeId'
  | 'activeTabId'
  | 'tabsByWorktree'
  | 'ptyIdsByTabId'
  | 'terminalLayoutsByTabId'
  | 'localOnlyScrollbackByTabId'
  | 'activeTabIdByWorktree'
  | 'openFiles'
  | 'workingDocuments'
  | 'workingDocumentIdsByTab'
  | 'markdownFrontmatterVisible'
  | 'activeFileIdByWorktree'
  | 'activeTabTypeByWorktree'
  | 'browserTabsByWorktree'
  | 'browserPagesByWorkspace'
  | 'browserAnnotationsByPageId'
  | 'activeBrowserTabIdByWorktree'
  | 'codeServerTabsByWorktree'
  | 'activeCodeServerTabIdByWorktree'
  | 'dataStudioTabsByWorktree'
  | 'activeDataStudioTabIdByWorktree'
  | 'browserUrlHistory'
  | 'workspaceDocHistory'
  | 'remoteBrowserPageHandlesByPageId'
  | 'unifiedTabsByWorktree'
  | 'groupsByWorktree'
  | 'layoutByWorktree'
  | 'activeGroupIdByWorktree'
  | 'sshConnectionStates'
  | 'repos'
  | 'worktreesByRepo'
  | 'lastKnownRelayPtyIdByTabId'
  | 'lastVisitedAtByWorktreeId'
  | 'defaultTerminalTabsAppliedByWorktreeId'
> &
  CloseIntentFields & {
    activeWorkspaceExecutionHostId?: AppState['activeWorkspaceExecutionHostId']
    sleepingAgentSessionsByPaneKey?: AppState['sleepingAgentSessionsByPaneKey']
    /** Optional so the many partial snapshot fixtures keep type-checking; see buildTerminalSessionData. */
    pendingReconnectPtyIdByTabId?: AppState['pendingReconnectPtyIdByTabId']
    deferredSshSessionIdsByTabId?: AppState['deferredSshSessionIdsByTabId']
    strandedEditorDrafts?: AppState['strandedEditorDrafts']
  }

// Why: shallow-equality gate for the debounced session writer; _exhaustive below keeps it in sync with the snapshot type.
export const SESSION_RELEVANT_FIELDS = [
  'activeRepoId',
  'activeWorkspaceKey',
  'activeWorkspaceExecutionHostId',
  'activeWorktreeId',
  'activeTabId',
  'tabsByWorktree',
  'ptyIdsByTabId',
  'terminalLayoutsByTabId',
  'localOnlyScrollbackByTabId',
  'activeTabIdByWorktree',
  'openFiles',
  'workingDocuments',
  'workingDocumentIdsByTab',
  'markdownFrontmatterVisible',
  'activeFileIdByWorktree',
  'activeTabTypeByWorktree',
  'browserTabsByWorktree',
  'browserPagesByWorkspace',
  'browserAnnotationsByPageId',
  'activeBrowserTabIdByWorktree',
  'codeServerTabsByWorktree',
  'activeCodeServerTabIdByWorktree',
  'dataStudioTabsByWorktree',
  'activeDataStudioTabIdByWorktree',
  'browserUrlHistory',
  'workspaceDocHistory',
  'remoteBrowserPageHandlesByPageId',
  'unifiedTabsByWorktree',
  'groupsByWorktree',
  'layoutByWorktree',
  'activeGroupIdByWorktree',
  'sshConnectionStates',
  'repos',
  'worktreesByRepo',
  'lastKnownRelayPtyIdByTabId',
  'lastVisitedAtByWorktreeId',
  'defaultTerminalTabsAppliedByWorktreeId',
  'sleepingAgentSessionsByPaneKey',
  'clientHostedBrowserCloseIntentsByEnvironment',
  'pairedTerminalTabCloseIntentsByEnvironment',
  'pendingReconnectPtyIdByTabId',
  'deferredSshSessionIdsByTabId',
  'strandedEditorDrafts'
] as const satisfies readonly (keyof WorkspaceSessionSnapshot)[]

export type SessionRelevantField = (typeof SESSION_RELEVANT_FIELDS)[number]

type _MissingSessionField = Exclude<
  keyof WorkspaceSessionSnapshot,
  (typeof SESSION_RELEVANT_FIELDS)[number]
>
void (true satisfies [_MissingSessionField] extends [never] ? true : never)

export function buildTerminalSessionData(
  snapshot: WorkspaceSessionSnapshot
): Pick<WorkspaceSessionState, 'activeWorktreeIdsOnShutdown' | 'remoteSessionIdsByTabId'> {
  const tabsByWorktree = snapshot.tabsByWorktree

  // Why: use ptyIdsByTabId (live PTYs), not tab.ptyId, which sleep preserves as a wake hint and would revive slept worktrees as active.
  const ptyIdsByTabId = snapshot.ptyIdsByTabId
  const hasLivePty = (tabId: string): boolean => (ptyIdsByTabId[tabId]?.length ?? 0) > 0

  // Why: relay reconnect keeps lastKnown but clears tab.ptyId; the !tab.ptyId guard excludes slept tabs (which keep ptyId as a wake hint).
  const lastKnown = snapshot.lastKnownRelayPtyIdByTabId
  // During fresh hydration reconnect maps alone retain relay handles after live/tab bindings clear (#17743); omitting them republishes temporary absence over surviving sessions.
  const pendingReconnect = snapshot.pendingReconnectPtyIdByTabId ?? {}
  const deferredSshSessions = snapshot.deferredSshSessionIdsByTabId ?? {}
  const restoredSessionId = (tabId: string): string | undefined =>
    lastKnown[tabId] || pendingReconnect[tabId] || deferredSshSessions[tabId]
  const hasReconnectableSession = (tab: { id: string; ptyId: string | null }): boolean =>
    hasLivePty(tab.id) || (!tab.ptyId && Boolean(restoredSessionId(tab.id)))

  const activeWorktreeIdsOnShutdown = Object.entries(tabsByWorktree)
    .filter(([, tabs]) => tabs.some(hasReconnectableSession))
    .map(([worktreeId]) => worktreeId)

  if (!hasAnySshRepo(snapshot.repos)) {
    return {
      activeWorktreeIdsOnShutdown,
      remoteSessionIdsByTabId: undefined
    }
  }
  const repoById = getIndexedRepoMap(snapshot.repos)
  const worktreeRepoIdById = getIndexedLastWorktreeRepoId(snapshot.worktreesByRepo)

  // Derive reconnect targets locally with preindexed ownership; fragile synchronous IPC can drop under shutdown pressure, while per-tab catalog rescans delay quit.
  const remoteSessionIdsByTabId: Record<string, string> = {}
  for (const [worktreeId, tabs] of Object.entries(tabsByWorktree)) {
    // Cold-start SSH listings can be absent; the composite worktree id still names its repo.
    const repo = repoById.get(
      worktreeRepoIdById.get(worktreeId) ?? getRepoIdFromWorktreeId(worktreeId)
    )
    // Legacy connectionId and ssh:<target> ownership both name an SSH repo.
    if (!repo || !getRepoSshConnectionId(repo)) {
      continue
    }
    for (const tab of tabs) {
      if (!hasReconnectableSession(tab)) {
        continue
      }
      const sessionId = tab.ptyId || restoredSessionId(tab.id)
      if (sessionId) {
        remoteSessionIdsByTabId[tab.id] = sessionId
      }
    }
  }

  return {
    activeWorktreeIdsOnShutdown,
    remoteSessionIdsByTabId:
      Object.keys(remoteSessionIdsByTabId).length > 0 ? remoteSessionIdsByTabId : undefined
  }
}

export function buildWorkspaceSessionPayload(
  fullSnapshot: WorkspaceSessionSnapshot
): WorkspaceSessionState {
  const snapshot = withoutStagedBrowserTabs(fullSnapshot)
  const terminalSessionData = buildTerminalSessionData(snapshot)

  const payload = {
    activeRepoId: snapshot.activeRepoId,
    activeWorkspaceKey: savedWorkspaceKey(snapshot.activeWorkspaceKey),
    activeWorkspaceExecutionHostId: snapshot.activeWorkspaceExecutionHostId,
    activeWorktreeId: snapshot.activeWorktreeId,
    activeTabId: snapshot.activeTabId,
    tabsByWorktree: buildSanitizedTabsByWorktree(snapshot.tabsByWorktree),
    terminalLayoutsByTabId: snapshot.terminalLayoutsByTabId,
    localOnlyScrollbackByTabId: snapshot.localOnlyScrollbackByTabId,
    // Why: session:set fully replaces the persisted object, so dropping this silently disables eager terminal reconnect on restart.
    activeWorktreeIdsOnShutdown: terminalSessionData.activeWorktreeIdsOnShutdown,
    activeTabIdByWorktree: snapshot.activeTabIdByWorktree,
    ...buildEditorSessionData(
      snapshot.openFiles,
      {
        workingDocuments: snapshot.workingDocuments,
        workingDocumentIdsByTab: snapshot.workingDocumentIdsByTab,
        unifiedTabsByWorktree: snapshot.unifiedTabsByWorktree
      },
      snapshot.markdownFrontmatterVisible,
      snapshot.activeFileIdByWorktree,
      snapshot.activeTabTypeByWorktree,
      snapshot.strandedEditorDrafts
    ),
    ...buildBrowserSessionData(
      snapshot.browserTabsByWorktree,
      snapshot.browserPagesByWorkspace,
      snapshot.activeBrowserTabIdByWorktree,
      snapshot.remoteBrowserPageHandlesByPageId,
      snapshot.browserAnnotationsByPageId
    ),
    ...buildCodeServerSessionData(snapshot),
    ...buildDataStudioSessionData(snapshot),
    browserUrlHistory: normalizeBrowserHistoryEntries(snapshot.browserUrlHistory),
    workspaceDocHistory: normalizeWorkspaceDocHistoryEntries(snapshot.workspaceDocHistory ?? []),
    ...buildPersistedUnifiedTabSessionData(snapshot),
    activeConnectionIdsAtShutdown: buildActiveConnectionIdsAtShutdown(
      snapshot,
      terminalSessionData.remoteSessionIdsByTabId ?? null
    ),
    remoteSessionIdsByTabId: terminalSessionData.remoteSessionIdsByTabId,
    lastVisitedAtByWorktreeId: buildLastVisitedAtByWorktreeId(snapshot),
    defaultTerminalTabsAppliedByWorktreeId:
      snapshot.defaultTerminalTabsAppliedByWorktreeId &&
      Object.keys(snapshot.defaultTerminalTabsAppliedByWorktreeId).length > 0
        ? snapshot.defaultTerminalTabsAppliedByWorktreeId
        : undefined,
    ...buildSleepingAgentSessionData(snapshot),
    ...pickCloseIntents(snapshot)
  }

  return pruneLocalTerminalScrollbackBuffers(payload, snapshot.repos)
}
