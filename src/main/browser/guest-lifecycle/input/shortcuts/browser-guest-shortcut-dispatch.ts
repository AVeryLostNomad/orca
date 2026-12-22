import {
  resolveWindowShortcutAction,
  type WindowShortcutInput
} from '../../../../../shared/keybindings/window-shortcut-policy'
import { keybindingMatchesAction } from '../../../../../shared/keybindings/matching'
import { hasModifier } from '../../../../../shared/keybindings/parser'
import type {
  KeybindingContext,
  KeybindingOverrides
} from '../../../../../shared/keybindings/types'
import { FLOATING_TERMINAL_WORKTREE_ID } from '../../../../../shared/workspace/identity/floating-workspace-id'
import type { BrowserPageZoomDirection } from '../../../../../shared/browser/site-settings/browser-page-zoom'
import { replayableShortcut } from '../../../../../shared/browser/guest-lifecycle/browser-page-command-target'
import { claimChordForPlugin } from '../../../../plugins/commands/plugin-chord-claims'
import type { ResolveRenderer } from '../../browser-guest-renderer-target'
import {
  matchBrowserPageChord,
  sendBrowserPageChord,
  type BrowserPageChord
} from './browser-page-chord'
import {
  matchesGuestTabShortcut,
  matchesGuestReboundWorktreeChord
} from './browser-guest-tab-shortcut'
import {
  shortcutProducesText,
  textInputOwnsComposition
} from '../../../../../shared/keybindings/text-input-shortcut-policy'

export type ShouldForwardDictationShortcut = () => boolean
export type IsMobileEmulatorEnabled = () => boolean
export type GuestShortcutInput = WindowShortcutInput & {
  isAutoRepeat?: boolean
  isComposing?: boolean
  altGraph?: boolean
  getModifierState?: (key: string) => boolean
}

export type GuestShortcutForwardContext = {
  browserTabId: string
  // 'vscode' guests forward only allowInVsCode chords; undefined keeps browser-guest behavior.
  context?: KeybindingContext
  resolveRenderer: ResolveRenderer
  isLocalRenderer?: (renderer: Electron.WebContents) => boolean
  shouldForwardDictationShortcut?: ShouldForwardDictationShortcut
  isMobileEmulatorEnabled?: IsMobileEmulatorEnabled
  getKeybindings?: () => KeybindingOverrides | undefined
  /** Read per key; absent = the floating chords stay with the page. */
  getFloatingWorkspaceShortcutsActive?: () => boolean
  resolveWorktreeId?: (browserTabId: string) => string | null
  resolveWorkspaceId?: (browserTabId: string) => string | null
  forwardBrowserPageZoom: (event: Electron.Event, direction: BrowserPageZoomDirection) => void
  /** False for plugin frames: no address bar, history, find or page zoom, so zoom and the
   *  right sidebar chord go to Orca, and Close closes the active tab rather than a browser source. */
  browserPage?: boolean
  /** True for non-browser-page guests that still zoom themselves (e.g., workspace-doc previews). */
  ownsPageZoom?: boolean
}

export function forwardGuestShortcutInput(
  ctx: GuestShortcutForwardContext,
  event: Electron.Event,
  input: GuestShortcutInput,
  action = resolveWindowShortcutAction(input, process.platform, ctx.getKeybindings?.(), {
    context: ctx.context,
    floatingWorkspaceShortcutsActive: ctx.getFloatingWorkspaceShortcutsActive?.() === true
  })
): boolean {
  const {
    browserTabId,
    resolveRenderer,
    isLocalRenderer,
    shouldForwardDictationShortcut,
    isMobileEmulatorEnabled,
    getKeybindings,
    resolveWorktreeId,
    resolveWorkspaceId,
    forwardBrowserPageZoom
  } = ctx
  const page = ctx.browserPage !== false
  const keybindings = getKeybindings?.()
  const matchOptions = { context: ctx.context }
  // Why lazy: held keys with no Orca action never pay for the page-chord match; the claim check and the chain share one result.
  let pageChord: BrowserPageChord | null | undefined
  const matchPageChord = (): BrowserPageChord | null => {
    if (pageChord === undefined) {
      pageChord = page
        ? matchBrowserPageChord(input, keybindings, matchOptions, () =>
            Boolean(resolveWorkspaceId?.(browserTabId))
          )
        : null
    }
    return pageChord
  }
  // Replay in the renderer for plugin bindings, after the page and its grab shortcut get priority.
  const replayRightSidebar =
    page &&
    action?.type === 'toggleRightSidebar' &&
    matchPageChord() === null &&
    !textInputOwnsComposition(input) &&
    !shortcutProducesText(input, process.platform) &&
    !keybindingMatchesAction(
      'browser.grabElement',
      input,
      process.platform,
      keybindings,
      matchOptions
    )
  // An IME composition keeps the key, as in the main window.
  const forwardsDictation =
    action?.type === 'dictationKeyDown' &&
    !textInputOwnsComposition(input) &&
    shouldForwardDictationShortcut?.() === true
  // Why: Ctrl+Alt can be AltGr on Windows/Linux; leave those chords with the page.
  const mayBeAltGraph =
    process.platform !== 'darwin' && hasModifier(input, 'control') && hasModifier(input, 'alt')
  // Why: non-primary guest chords stay on the page; primary app chords retain guest precedence.
  const primaryModifier = process.platform === 'darwin' ? 'meta' : 'control'
  const primaryDoubleTap = process.platform === 'darwin' ? 'Cmd' : 'Ctrl'
  const matchesPlugins =
    !mayBeAltGraph &&
    (hasModifier(input, primaryModifier) || input.doubleTapModifier === primaryDoubleTap) &&
    !textInputOwnsComposition(input) &&
    keybindingMatchesAction('view.plugins', input, process.platform, keybindings, {
      context: ctx.context ?? 'app'
    }) &&
    (() => {
      const renderer = resolveRenderer(browserTabId)
      return renderer !== null && isLocalRenderer?.(renderer) === true
    })()
  // Why: a key Orca takes from the page as its own action runs a plugin bound to it instead, as in Orca's
  // own UI; keys the page keeps (its zoom, address bar and browser chords, undelivered dictation) stay.
  if (
    action !== null &&
    (action.type !== 'dictationKeyDown' || forwardsDictation) &&
    !(action.type === 'zoom' && (page || ctx.ownsPageZoom)) &&
    !(page && action.type === 'toggleRightSidebar') &&
    matchPageChord() === null &&
    !mayBeAltGraph &&
    claimChordForPlugin({
      action,
      input,
      keybindings,
      matchOptions: { context: ctx.context ?? 'app' },
      isAutoRepeat: Boolean(input.isAutoRepeat),
      target: resolveRenderer(browserTabId)
    })
  ) {
    event.preventDefault()
    return true
  }
  if (action?.type === 'zoom') {
    if (!page && !ctx.ownsPageZoom) {
      // Why: a plugin frame has no page zoom; Orca zooms what it would with focus outside a pane.
      event.preventDefault()
      resolveRenderer(browserTabId)?.send('terminal:zoom', action.direction)
      return true
    }
    forwardBrowserPageZoom(event, action.direction)
    return true
  }
  if (input.isAutoRepeat) {
    if (
      forwardsDictation ||
      replayRightSidebar ||
      matchesPlugins ||
      action?.type === 'toggleLeftSidebar' ||
      // Why: Orca claims a held tab or worktree chord on every repeat but acts once, so repeats never reach the page.
      matchesGuestTabShortcut(
        input,
        process.platform,
        keybindings,
        isMobileEmulatorEnabled?.() ?? true,
        matchOptions
      ) ||
      matchesGuestReboundWorktreeChord(input, process.platform, keybindings, matchOptions)
    ) {
      event.preventDefault()
      return true
    }
    return false
  }
  if (action?.type === 'worktreeHistoryNavigate') {
    // Suppress guest history handling even if no renderer can be resolved.
    event.preventDefault()
    const renderer = resolveRenderer(browserTabId)
    renderer?.send('ui:worktreeHistoryNavigate', action.direction)
    return true
  }

  if (action?.type === 'toggleFloatingTerminal') {
    event.preventDefault()
    const renderer = resolveRenderer(browserTabId)
    renderer?.send('ui:toggleFloatingTerminal')
    return true
  }

  if (action?.type === 'toggleBottomBrowser') {
    event.preventDefault()
    const renderer = resolveRenderer(browserTabId)
    renderer?.send('ui:toggleBottomBrowser')
    return true
  }

  if (
    keybindingMatchesAction(
      'tab.previousRecent',
      input,
      process.platform,
      keybindings,
      matchOptions
    )
  ) {
    event.preventDefault()
    const renderer = resolveRenderer(browserTabId)
    renderer?.send('ui:switchRecentTab')
    return true
  }

  const renderer = resolveRenderer(browserTabId)
  if (!renderer) {
    return false
  }
  // Route floating guests to their own workspace for tab-number shortcuts.
  const isFloatingGuest = resolveWorktreeId?.(browserTabId) === FLOATING_TERMINAL_WORKTREE_ID
  const chord = matchPageChord()
  if (chord) {
    sendBrowserPageChord(renderer, chord, browserTabId, resolveWorkspaceId)
  } else if (
    keybindingMatchesAction('tab.close', input, process.platform, keybindings, matchOptions)
  ) {
    if (page) {
      // Guest focus may leave active-tab state stale in splits; close by source ID.
      renderer.send('ui:closeActiveTab', { sourceId: browserTabId })
    } else {
      renderer.send('ui:closeActiveTab')
    }
  } else if (
    keybindingMatchesAction(
      'sidebar.projects.toggleCollapse',
      input,
      process.platform,
      keybindings,
      matchOptions
    )
  ) {
    renderer.send('ui:toggleProjectsCollapse')
  } else if (action?.type === 'toggleLeftSidebar') {
    // Why: Orca takes Mod+B over page shortcuts, as it does in terminals and editors.
    renderer.send('ui:toggleLeftSidebar')
  } else if (!page && action?.type === 'toggleRightSidebar') {
    renderer.send('ui:toggleRightSidebar')
  } else if (action?.type === 'toggleWorktreePalette') {
    renderer.send('ui:toggleWorktreePalette')
  } else if (action?.type === 'toggleQuickOpen') {
    renderer.send('ui:toggleQuickOpen')
  } else if (action?.type === 'toggleQuickCommandsMenu') {
    renderer.send('ui:toggleQuickCommandsMenu')
  } else if (action?.type === 'togglePopupTerminal') {
    renderer.send('ui:togglePopupTerminal')
  } else if (action?.type === 'openNewWorkspace') {
    renderer.send('ui:openNewWorkspace')
  } else if (action?.type === 'openWorkspaceBoard') {
    renderer.send('ui:openWorkspaceBoard')
  } else if (action?.type === 'openTasks') {
    renderer.send('ui:openTasks')
  } else if (action?.type === 'toggleAgentDashboard') {
    renderer.send('ui:toggleAgentDashboard')
  } else if (action?.type === 'openSettings') {
    renderer.send('ui:openSettings')
  } else if (action?.type === 'forceReload') {
    renderer.reloadIgnoringCache()
  } else if (action?.type === 'jumpToWorktreeIndex') {
    if (isFloatingGuest) {
      renderer.send('ui:selectFloatingIndex', { index: action.index })
    } else {
      renderer.send('ui:jumpToWorktreeIndex', action.index)
    }
  } else if (action?.type === 'jumpToTabIndex') {
    if (isFloatingGuest) {
      renderer.send('ui:selectFloatingIndex', { index: action.index })
    } else {
      renderer.send('ui:jumpToTabIndex', action.index)
    }
  } else if (action?.type === 'dictationKeyDown') {
    if (!forwardsDictation) {
      return false
    }
    renderer.send('ui:dictationKeyDown')
  } else if (
    replayRightSidebar ||
    matchesPlugins ||
    matchesGuestTabShortcut(
      input,
      process.platform,
      keybindings,
      isMobileEmulatorEnabled?.() ?? true,
      matchOptions
    ) ||
    matchesGuestReboundWorktreeChord(input, process.platform, keybindings, matchOptions)
  ) {
    // Why: replay into the renderer's own shortcut owners so a page answers these chords exactly as the rest of Orca does.
    renderer.send('ui:browserPageTabShortcut', replayableShortcut(input))
  } else {
    return false
  }
  // Prevent the guest from also handling the forwarded chord.
  event.preventDefault()
  return true
}
