import { toggleSidebarFromShortcut } from '@/lib/sidebar-shortcut-toggle'
import { canShowRightSidebarForView } from '@/lib/right-sidebar-visibility'
import { isFloatingWorkspacePanelFocused } from '@/lib/floating-workspace-terminal-actions'
import { hasVisibleOverlay } from '@/lib/visible-overlay'
import { requestScrollToCurrentWorkspaceRevealAndRename } from '@/lib/scroll-to-current-workspace-status'
import { requestVirtualizedScrollAnchorRecord } from '@/hooks/requestVirtualizedScrollAnchorRecord'
import { showTerminalShortcutCaptureNotification } from '@/lib/terminal-shortcut-capture-notification'
import { togglePopupTerminal } from '@/lib/open-popup-terminal'
import { shouldShowWorktreeHistoryControls } from '../lib/titlebar-worktree-history-controls'
import { TOGGLE_WORKSPACE_BOARD_EVENT } from '../components/sidebar/useWorkspaceBoardPanel'
import {
  getRenderedLineageChipKeys,
  resolveChildWorkspacesToggleGroupKey
} from '../components/sidebar/child-workspaces-toggle-target'
import { requestTerminalTabRename } from '../components/tab-bar/terminal-tab-rename-request'
import {
  deleteHoveredWorkspaceImmediately,
  resolveHoveredWorkspaceDeleteTarget
} from '../components/sidebar/hovered-workspace-delete'
import { useAppStore } from '../store'
import { isGitRepoKind } from '../../../shared/repo-kind'
import type { KeybindingActionId, KeybindingContext } from '../../../shared/keybindings'
import { shortcutPlatform } from './app-window-chrome'
import type {
  AppShortcutActions,
  AppShortcutState,
  ShortcutDispatchInput
} from './app-shortcut-state'

/** Terminal rename uses its backing entity ID; structured chat uses its unified tab ID. activeTabId stays on the last terminal, matching TabGroupPanel resolution. */
function resolveRenameTargetTabId(activeWorktreeId: string | null): string | null {
  const store = useAppStore.getState()
  if (store.activeTabType === 'terminal') {
    return store.activeTabId
  }
  if (store.activeTabType !== 'agent-session' || !activeWorktreeId) {
    return null
  }
  const activeTab = store.getActiveTab(activeWorktreeId)
  return activeTab?.contentType === 'agent-session' ? activeTab.id : null
}

/** Return whether each action claimed the chord so unavailable surfaces fall through. Palette/menu invocations omit input. */
export function createAppCommandHandlers(
  state: AppShortcutState,
  input?: ShortcutDispatchInput,
  keybindingContext: KeybindingContext = 'app'
): Map<KeybindingActionId, () => boolean> {
  const {
    activeView,
    activeWorktreeId,
    actions,
    creationLayoutActive,
    floatingTerminalEnabled,
    floatingTerminalOpen,
    keybindings,
    openFloatingWorkspaceMaximized,
    terminalShortcutPolicy,
    workspaceChromeActive
  } = state
  const floatingWorkspaceFocused = isFloatingWorkspacePanelFocused()
  const canRevealRightSidebar = !creationLayoutActive && canShowRightSidebarForView(activeView)
  const claim = (actionId: KeybindingActionId, run: () => void): boolean => {
    input?.preventDefault()
    if (
      input &&
      keybindingContext === 'terminal' &&
      (terminalShortcutPolicy ?? 'orca-first') === 'orca-first'
    ) {
      showTerminalShortcutCaptureNotification({
        actionId,
        platform: shortcutPlatform,
        keybindings
      })
    }
    run()
    return true
  }
  const revealRightSidebarTab = (
    actionId: KeybindingActionId,
    tab: Parameters<AppShortcutActions['setRightSidebarTab']>[0]
  ): boolean =>
    canRevealRightSidebar
      ? claim(actionId, () => {
          actions.setRightSidebarTab(tab)
          actions.setRightSidebarOpen(true)
        })
      : false

  return new Map<KeybindingActionId, () => boolean>([
    [
      'worktree.history.back',
      () => {
        if (creationLayoutActive || !shouldShowWorktreeHistoryControls(activeView)) {
          return false
        }
        return claim('worktree.history.back', () => useAppStore.getState().goBackWorktree())
      }
    ],
    [
      'worktree.history.forward',
      () => {
        if (creationLayoutActive || !shouldShowWorktreeHistoryControls(activeView)) {
          return false
        }
        return claim('worktree.history.forward', () => useAppStore.getState().goForwardWorktree())
      }
    ],
    [
      'sidebar.left.toggle',
      () => claim('sidebar.left.toggle', () => toggleSidebarFromShortcut('left'))
    ],
    [
      'sidebar.sleepingWorkspaces.toggle',
      () =>
        claim('sidebar.sleepingWorkspaces.toggle', () => {
          const store = useAppStore.getState()
          const nextShowSleeping = !store.showSleepingWorkspaces
          store.setShowSleepingWorkspaces(nextShowSleeping)
          if (nextShowSleeping) {
            store.setSidebarOpen(true)
          }
        })
    ],
    [
      'sidebar.childWorkspaces.toggle',
      () => {
        const store = useAppStore.getState()
        // Locally controlled dialogs do not set activeModal.
        if (
          store.activeModal !== 'none' ||
          floatingWorkspaceFocused ||
          hasVisibleOverlay({ ignoreMatches: '[role="listbox"], [role="menu"]' })
        ) {
          return false
        }
        const groupKey = resolveChildWorkspacesToggleGroupKey(
          store,
          getRenderedLineageChipKeys(store)
        )
        if (!groupKey) {
          return false
        }
        return claim('sidebar.childWorkspaces.toggle', () => {
          const expanding = store.collapsedGroups.has(groupKey)
          // Match chip-click scroll anchoring to avoid viewport jumps.
          requestVirtualizedScrollAnchorRecord('[data-worktree-sidebar]')
          store.toggleCollapsedGroup(groupKey)
          if (expanding) {
            store.setSidebarOpen(true)
          }
        })
      }
    ],
    [
      'floatingWorkspace.maximize',
      () => {
        if (floatingTerminalOpen || !floatingTerminalEnabled) {
          return false
        }
        return claim('floatingWorkspace.maximize', openFloatingWorkspaceMaximized)
      }
    ],
    [
      'terminal.togglePopup',
      () =>
        activeWorktreeId && workspaceChromeActive
          ? claim('terminal.togglePopup', () => {
              togglePopupTerminal(activeWorktreeId)
            })
          : false
    ],
    [
      'tab.rename',
      () => {
        if (!workspaceChromeActive || floatingWorkspaceFocused) {
          return false
        }
        // Resolve both terminal and structured-chat rename targets; a terminal-only gate silently ignores chat.
        const tabId = resolveRenameTargetTabId(activeWorktreeId)
        if (!tabId) {
          return false
        }
        return claim('tab.rename', () => requestTerminalTabRename(tabId))
      }
    ],
    [
      'workspace.rename',
      () => {
        if (!workspaceChromeActive || floatingWorkspaceFocused || !activeWorktreeId) {
          return false
        }
        return claim('workspace.rename', () => {
          useAppStore.getState().setSidebarOpen(true)
          requestScrollToCurrentWorkspaceRevealAndRename()
        })
      }
    ],
    [
      'workspace.delete',
      () => {
        if (floatingWorkspaceFocused) {
          return false
        }
        const store = useAppStore.getState()
        const target = resolveHoveredWorkspaceDeleteTarget(store)
        if (!target) {
          return false
        }
        return claim('workspace.delete', () => {
          deleteHoveredWorkspaceImmediately(store, target)
        })
      }
    ],
    [
      'workspace.openBoard',
      () => {
        if (useAppStore.getState().settingsOpen) {
          return false
        }
        return claim('workspace.openBoard', () => {
          useAppStore.getState().setSidebarOpen(true)
          window.dispatchEvent(new CustomEvent(TOGGLE_WORKSPACE_BOARD_EVENT))
        })
      }
    ],
    [
      'view.tasks',
      () => {
        const store = useAppStore.getState()
        if (store.settingsOpen || !store.repos.some((repo) => isGitRepoKind(repo))) {
          return false
        }
        return claim('view.tasks', () => store.openTaskPage())
      }
    ],
    [
      'sidebar.right.toggle',
      () =>
        canRevealRightSidebar
          ? claim('sidebar.right.toggle', () => toggleSidebarFromShortcut('right'))
          : false
    ],
    [
      'sidebar.explorer.toggle',
      () =>
        canRevealRightSidebar
          ? claim('sidebar.explorer.toggle', () => actions.showRightSidebarFiles())
          : false
    ],
    [
      'sidebar.search.toggle',
      () =>
        canRevealRightSidebar
          ? claim('sidebar.search.toggle', () => actions.showRightSidebarSearch())
          : false
    ],
    [
      'sidebar.sourceControl.toggle',
      () =>
        // Why: the terminal's own find bar owns this chord while it is open.
        document.querySelector('[data-terminal-search-root]')
          ? false
          : revealRightSidebarTab('sidebar.sourceControl.toggle', 'source-control')
    ],
    ['sidebar.checks.toggle', () => revealRightSidebarTab('sidebar.checks.toggle', 'checks')],
    ['sidebar.ports.toggle', () => revealRightSidebarTab('sidebar.ports.toggle', 'ports')]
  ])
}
