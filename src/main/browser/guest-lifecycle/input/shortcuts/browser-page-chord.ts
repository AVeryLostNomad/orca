import type { BrowserFindTarget } from '../../../../../shared/browser/guest-lifecycle/browser-find-source'
import { keybindingMatchesAction } from '../../../../../shared/keybindings/matching'
import type {
  KeybindingMatchOptions,
  KeybindingOverrides
} from '../../../../../shared/keybindings/types'
import type { WindowShortcutInput } from '../../../../../shared/keybindings/window-shortcut-policy'

// In precedence order: the first match wins, for the dispatch chain and the plugin-claim exclusion alike.
const BROWSER_PAGE_CHORDS = [
  'browser.focusAddressBar',
  'browser.showHistory',
  'browser.hardReload',
  'browser.reload',
  'browser.find',
  'browser.annotateElement',
  'browser.back',
  'browser.forward'
] as const

export type BrowserPageChord = (typeof BROWSER_PAGE_CHORDS)[number]

export function matchBrowserPageChord(
  input: WindowShortcutInput,
  keybindings: KeybindingOverrides | undefined,
  matchOptions: KeybindingMatchOptions,
  hasWorkspace: () => boolean
): BrowserPageChord | null {
  return (
    BROWSER_PAGE_CHORDS.find(
      (id) =>
        keybindingMatchesAction(id, input, process.platform, keybindings, matchOptions) &&
        // Client-hosted panes have no workspace or annotation listener; leave the chord to the page.
        (id !== 'browser.annotateElement' || hasWorkspace())
    ) ?? null
  )
}

export function sendBrowserPageChord(
  renderer: Electron.WebContents,
  chord: BrowserPageChord,
  browserTabId: string,
  resolveWorkspaceId: ((browserTabId: string) => string | null) | undefined
): void {
  if (chord === 'browser.focusAddressBar') {
    // Transfer WebContents focus off the guest before the renderer focuses the address bar input.
    if (typeof renderer.focus === 'function') {
      renderer.focus()
    }
    renderer.send('ui:focusBrowserAddressBar', { browserPageId: browserTabId })
  } else if (chord === 'browser.showHistory') {
    renderer.send('ui:showBrowserHistory', { browserPageId: browserTabId })
  } else if (chord === 'browser.hardReload') {
    // The renderer owns the parked webview used for reload.
    renderer.send('ui:hardReloadBrowserPage', { browserPageId: browserTabId })
  } else if (chord === 'browser.reload') {
    // Renderer reload also handles parked-webview eviction.
    renderer.send('ui:reloadBrowserPage', { browserPageId: browserTabId })
  } else if (chord === 'browser.find') {
    // Target the owning split; client-hosted guests can receive Find without a workspace ID.
    const browserWorkspaceId = resolveWorkspaceId?.(browserTabId) || undefined
    const target: BrowserFindTarget = { browserPageId: browserTabId, browserWorkspaceId }
    renderer.send('ui:findInBrowserPage', target)
  } else if (chord === 'browser.annotateElement') {
    renderer.send('browser:grabModeToggle', browserTabId, 'annotate')
  } else if (chord === 'browser.back') {
    // macOS side-button remaps can arrive as history keys instead of mouse events.
    renderer.send('ui:browserHistoryNavigate', { browserPageId: browserTabId, direction: 'back' })
  } else if (chord === 'browser.forward') {
    renderer.send('ui:browserHistoryNavigate', {
      browserPageId: browserTabId,
      direction: 'forward'
    })
  }
}
