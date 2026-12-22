import { useAppStore } from '@/store/index'
import { persistAgentLaunchTabOrder } from '@/lib/agent-session/launch/pane/launch-agent-tab-order'
import { launchAgentInNewTabWithOutcome } from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab'

import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import {
  flattenTerminalQuickCommand,
  getTerminalQuickCommandMode,
  isTerminalAgentQuickCommand,
  supportsTerminalAgentQuickCommand
} from '../../../../../shared/terminal/quick-commands/terminal-quick-commands'
import type {
  TerminalCommandQuickCommand,
  TerminalQuickCommand
} from '../../../../../shared/terminal/quick-commands/terminal-quick-command-types'
import {
  resolveExecutionHostAgentStartupShell,
  resolveWorktreeExecutionHostPlatform
} from '@/runtime/hosts/platform/execution-host-facts'
import { readRuntimeStatuses } from '@/store/slices/runtime-status/views/runtime-status-owner'
import { CLIENT_PLATFORM } from '@/lib/workspace/creation/new-workspace'
import { buildPopupTaskStartupCommand } from '../../../../../shared/terminal-quick-command-popup-exit'
import type { AgentStartupShell } from '../../../../../shared/agent-launch/startup/tui-agent-startup-shell'

export type RunQuickCommandInNewTabArgs = {
  command: TerminalQuickCommand
  worktreeId: string
  historyId?: string
  /** Tab group the user clicked from. Keeps the spawned terminal in the
   *  pane the user initiated from when available. */
  groupId?: string | null
}

function resolveQuickCommandGroupId(
  worktreeId: string,
  tabId: string,
  fallbackGroupId: string | null | undefined
): string | null {
  const state = useAppStore.getState()
  return (
    state.unifiedTabsByWorktree[worktreeId]?.find(
      (tab) => tab.entityId === tabId && tab.contentType === 'terminal'
    )?.groupId ??
    fallbackGroupId ??
    state.activeGroupIdByWorktree[worktreeId] ??
    null
  )
}

function resolveQuickCommandLaunchGroupId(
  worktreeId: string,
  requestedGroupId: string | null | undefined
): string | null {
  return requestedGroupId ?? useAppStore.getState().activeGroupIdByWorktree[worktreeId] ?? null
}

/** Queue terminal commands until shell readiness and always append Enter (run differs from right-click Insert). Agent prompts use their launch path; OpenCode2 submits after TUI readiness because --prompt can remain unsent. */
export function runQuickCommandInNewTab({
  command,
  worktreeId,
  groupId,
  historyId = command.id
}: RunQuickCommandInNewTabArgs): { tabId: string } | null {
  const targetGroupId = groupId ?? undefined
  if (isTerminalAgentQuickCommand(command)) {
    if (!command.prompt.trim() || !supportsTerminalAgentQuickCommand(command.agent)) {
      return null
    }
    const result = launchAgentInNewTabWithOutcome({
      requestId: createNonSecureContextUuid(),
      agent: command.agent,
      prompt: command.prompt,
      worktreeId,
      groupId: targetGroupId,
      ...(command.agent === 'opencode' || command.agent === 'opencode2'
        ? { promptDelivery: 'submit-after-ready' as const }
        : {}),
      launchSource: 'quick_command',
      quickCommandLabel: command.label
    })
    if (!result || 'refused' in result) {
      return null
    }
    if (result.surface.kind === 'local-terminal') {
      const launchedGroupId = resolveQuickCommandGroupId(worktreeId, result.surface.tabId, groupId)
      if (launchedGroupId) {
        useAppStore.getState().setRecentQuickCommandForGroup(launchedGroupId, historyId)
      }
      return { tabId: result.surface.tabId }
    }
    if (result.surface.kind === 'host-published') {
      const launchedGroupId = resolveQuickCommandLaunchGroupId(worktreeId, groupId)
      if (launchedGroupId) {
        useAppStore.getState().setRecentQuickCommandForGroup(launchedGroupId, historyId)
      }
    }
    return null
  }

  // Reject whitespace-only input before spawning an unexplained empty terminal.
  if (!command.command.trim()) {
    return null
  }
  if (getTerminalQuickCommandMode(command) === 'modal') {
    openQuickCommandModal(command, worktreeId, groupId, historyId)
    return null
  }
  const store = useAppStore.getState()
  const tab = store.createTab(worktreeId, targetGroupId, undefined, {
    quickCommandLabel: command.label,
    pendingStartup: { command: flattenTerminalQuickCommand(command).command }
  })

  // Switch to terminal view like the + button; otherwise an editor keeps the new tab invisible.
  store.setActiveTabType('terminal', worktreeId)

  // Persist appended order or reconciliation’s terminals-first fallback moves the new tab to index zero.
  persistAgentLaunchTabOrder(worktreeId, tab.id)

  const launchedGroupId = resolveQuickCommandGroupId(worktreeId, tab.id, groupId)
  if (launchedGroupId) {
    useAppStore.getState().setRecentQuickCommandForGroup(launchedGroupId, historyId)
  }

  return { tabId: tab.id }
}

/** Run a 'modal' quick command: an ephemeral dialog terminal instead of a tab. */
function openQuickCommandModal(
  command: TerminalCommandQuickCommand,
  worktreeId: string,
  groupId: string | null | undefined,
  historyId: string
): void {
  const state = useAppStore.getState()
  // Why: resolve the workspace root up front — the modal's ephemeral worktree
  // id is synthetic, so the terminal cannot fall back to a workspace lookup.
  const cwd = state.getKnownWorktreeById(worktreeId)?.path ?? null
  const startupCommand = buildPopupTaskStartupCommand(
    flattenTerminalQuickCommand(command).command,
    resolvePopupTaskShell(worktreeId)
  )
  state.openQuickCommandModal({
    requestId: createNonSecureContextUuid(),
    command,
    startupCommand,
    worktreeId,
    cwd
  })
  const recentGroupId = groupId ?? state.activeGroupIdByWorktree[worktreeId] ?? null
  if (recentGroupId) {
    state.setRecentQuickCommandForGroup(recentGroupId, historyId)
  }
}

/** Shell family the popup's default shell runs on, read from the worktree's execution host. */
function resolvePopupTaskShell(worktreeId: string): AgentStartupShell {
  const state = useAppStore.getState()
  const fact = resolveWorktreeExecutionHostPlatform(
    state,
    readRuntimeStatuses(),
    worktreeId,
    state.getKnownWorktreeById(worktreeId)?.path
  )
  const platform = fact.kind === 'known' ? fact.platform : CLIENT_PLATFORM
  return (
    resolveExecutionHostAgentStartupShell(fact, state.settings?.terminalWindowsShell) ??
    (platform === 'win32' ? 'powershell' : 'posix')
  )
}
