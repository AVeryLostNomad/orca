import { textInputOwnsComposition } from '../../../../../shared/keybindings/text-input-shortcut-policy'
import { isAgentInjectingInput } from '../../../cdp/input/agent-input-injection'
import {
  isRecentTabSwitcherCommitRelease,
  matchesRecentTabSwitcherChord,
  nativeZoomCommandMatchesKeybindings,
  resolveWindowShortcutAction
} from '../../../../../shared/keybindings/window-shortcut-policy'
import type {
  KeybindingContext,
  KeybindingOverrides
} from '../../../../../shared/keybindings/types'
import type { BrowserPageZoomDirection } from '../../../../../shared/browser/site-settings/browser-page-zoom'
import {
  ModifierDoubleTapDetector,
  toModifierDoubleTapEvent
} from '../../../../../shared/keybindings/modifier-double-tap-detector'
import type { ResolveRenderer } from '../../browser-guest-renderer-target'
import { consumeRecentGuestWheelZoom } from '../browser-guest-wheel-zoom'
import {
  forwardGuestShortcutInput,
  type GuestShortcutForwardContext,
  type GuestShortcutInput,
  type IsMobileEmulatorEnabled,
  type ShouldForwardDictationShortcut
} from './browser-guest-shortcut-dispatch'

// Focused guest key events do not reach renderer shortcut handlers.
export function setupGuestShortcutForwarding(args: {
  /** A function for a guest that acts for whichever page it sits beside (extension side panels). */
  browserTabId: string | (() => string | null)
  guest: Electron.WebContents
  resolveRenderer: ResolveRenderer
  // Why: 'vscode' guests forward only allowInVsCode chords; undefined keeps browser-guest behavior.
  context?: KeybindingContext
  isLocalRenderer?: (renderer: Electron.WebContents) => boolean
  shouldForwardDictationShortcut?: ShouldForwardDictationShortcut
  isMobileEmulatorEnabled?: IsMobileEmulatorEnabled
  getKeybindings?: () => KeybindingOverrides | undefined
  getFloatingWorkspaceShortcutsActive?: () => boolean
  resolveWorktreeId?: (browserTabId: string) => string | null
  resolveWorkspaceId?: (browserTabId: string) => string | null
  // Why: guests without renderer-side browser-zoom state (code-server) apply zoom on the guest directly.
  forwardPageZoom?: (event: Electron.Event, direction: BrowserPageZoomDirection) => void
  /** False for plugin frames (see GuestShortcutForwardContext). */
  browserPage?: boolean
  /** Resolves the zoom target id for a non-browser-page guest that still owns page zoom. */
  pageZoomId?: () => string | null
}): () => void {
  const {
    browserTabId: browserTabIdSource,
    guest,
    resolveRenderer,
    context,
    isLocalRenderer,
    shouldForwardDictationShortcut,
    isMobileEmulatorEnabled,
    getKeybindings,
    getFloatingWorkspaceShortcutsActive,
    resolveWorktreeId,
    resolveWorkspaceId,
    browserPage,
    pageZoomId,
    forwardPageZoom
  } = args
  const matchOptions = { context }
  const floatingWorkspaceShortcutsActive = (): boolean =>
    getFloatingWorkspaceShortcutsActive?.() === true
  let ctrlTabSwitching = false
  const doubleTapDetector = new ModifierDoubleTapDetector()
  const resetDoubleTapDetector = (): void => doubleTapDetector.reset()

  const makeForwardContext = (browserTabId: string): GuestShortcutForwardContext => ({
    browserTabId,
    context,
    resolveRenderer,
    isLocalRenderer,
    shouldForwardDictationShortcut,
    isMobileEmulatorEnabled,
    getKeybindings,
    getFloatingWorkspaceShortcutsActive,
    resolveWorktreeId,
    resolveWorkspaceId,
    forwardBrowserPageZoom:
      forwardPageZoom ??
      ((event: Electron.Event, direction: BrowserPageZoomDirection) => {
        event.preventDefault()
        const targetPageId = pageZoomId ? pageZoomId() : browserTabId
        if (!targetPageId) {
          return
        }
        resolveRenderer(browserTabId)?.send('ui:zoomBrowserPage', {
          browserPageId: targetPageId,
          direction
        })
      }),
    browserPage,
    ownsPageZoom: Boolean(pageZoomId)
  })
  const fixedContext =
    typeof browserTabIdSource === 'string' ? makeForwardContext(browserTabIdSource) : null
  const currentContext = (): GuestShortcutForwardContext | null => {
    if (fixedContext) {
      return fixedContext
    }
    const browserTabId = typeof browserTabIdSource === 'function' ? browserTabIdSource() : null
    return browserTabId ? makeForwardContext(browserTabId) : null
  }

  const handler = (event: Electron.Event, input: Electron.Input): void => {
    if (event.defaultPrevented) {
      doubleTapDetector.reset()
      return
    }
    // Agent-injected keys must not trigger Orca actions (#20595).
    if (isAgentInjectingInput(guest)) {
      return
    }
    const forwardContext = currentContext()
    if (!forwardContext) {
      return
    }
    const { browserTabId } = forwardContext
    const keybindings = getKeybindings?.()
    if (
      input.type === 'keyDown' &&
      matchesRecentTabSwitcherChord(input, process.platform, keybindings, matchOptions)
    ) {
      // Preventing Tab keydown suppresses the Control keyup that commits the switcher.
      ctrlTabSwitching = true
      const renderer = resolveRenderer(browserTabId)
      renderer?.send('ui:ctrlTabKeyDown', { shiftKey: input.shift === true })
      return
    }

    if (ctrlTabSwitching && isRecentTabSwitcherCommitRelease(input)) {
      event.preventDefault()
      ctrlTabSwitching = false
      const renderer = resolveRenderer(browserTabId)
      renderer?.send('ui:ctrlTabKeyUp')
      return
    }

    if (textInputOwnsComposition(input)) {
      doubleTapDetector.reset()
    } else if (input.type === 'keyDown' || input.type === 'keyUp') {
      const detected = doubleTapDetector.process(
        toModifierDoubleTapEvent({
          type: input.type,
          code: input.code,
          key: input.key,
          shift: input.shift,
          control: input.control,
          alt: input.alt,
          meta: input.meta,
          isAutoRepeat: input.isAutoRepeat
        }),
        Date.now()
      )
      if (detected) {
        const doubleTapInput: GuestShortcutInput = { doubleTapModifier: detected.modifier }
        forwardGuestShortcutInput(
          forwardContext,
          event,
          doubleTapInput,
          resolveWindowShortcutAction(doubleTapInput, process.platform, keybindings, {
            context: context ?? 'app',
            floatingWorkspaceShortcutsActive: floatingWorkspaceShortcutsActive()
          })
        )
        return
      }
    }

    if (input.type !== 'keyDown') {
      return
    }
    // Resolve Alt+Arrow history shortcuts before dispatch applies its chord gate.
    const action = resolveWindowShortcutAction(input, process.platform, keybindings, {
      ...matchOptions,
      floatingWorkspaceShortcutsActive: floatingWorkspaceShortcutsActive()
    })
    forwardGuestShortcutInput(forwardContext, event, input, action)
  }

  const zoomCommandHandler = (
    event: Electron.Event,
    zoomDirection: 'in' | 'out' | 'reset'
  ): void => {
    if (
      (browserPage === false && !pageZoomId) ||
      (zoomDirection !== 'in' && zoomDirection !== 'out')
    ) {
      return
    }
    // Deduplicate native zoom commands generated by the same modifier-wheel input.
    if (consumeRecentGuestWheelZoom(guest, zoomDirection)) {
      event.preventDefault()
      return
    }
    if (
      !nativeZoomCommandMatchesKeybindings(
        zoomDirection,
        process.platform,
        getKeybindings?.(),
        matchOptions
      )
    ) {
      return
    }
    currentContext()?.forwardBrowserPageZoom(event, zoomDirection)
  }

  guest.on('before-input-event', handler)
  guest.on('zoom-changed', zoomCommandHandler)
  guest.on('blur', resetDoubleTapDetector)
  return () => {
    try {
      guest.off('before-input-event', handler)
      guest.off('zoom-changed', zoomCommandHandler)
      guest.off('blur', resetDoubleTapDetector)
    } catch {
      // The guest may already be destroyed.
    }
  }
}
