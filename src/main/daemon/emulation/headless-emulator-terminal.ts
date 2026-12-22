import type { ITerminalOptions, Terminal } from '@xterm/headless'
import { Unicode11Addon } from '@xterm/addon-unicode11'
import { loadXtermHeadless } from './headless-xterm-lazy'
import { activateOrcaTerminalUnicodeProvider } from '../../../shared/terminal/appearance/terminal-unicode-provider'
import { DESKTOP_TERMINAL_SCROLLBACK_ROWS_DEFAULT } from '../../../shared/terminal/replay/terminal-scrollback-policy'
import { trackModifyOtherKeys, trackProtectedContent } from './headless-emulator-modes'
import { attachHeadlessInlineImageRetention } from '../headless-inline-image-retention'

/** Builds the emulator's xterm with the modes, cell widths and image retention snapshots rely on. */
export function createHeadlessEmulatorTerminal(
  opts: Pick<ITerminalOptions, 'scrollback' | 'windowsPty'> & { cols: number; rows: number }
): Terminal {
  const terminal = new (loadXtermHeadless().Terminal)({
    cols: opts.cols,
    rows: opts.rows,
    scrollback: opts.scrollback ?? DESKTOP_TERMINAL_SCROLLBACK_ROWS_DEFAULT,
    allowProposedApi: true,
    logLevel: 'off',
    // Match renderer kitty flag parsing and query responses.
    vtExtensions: { kittyKeyboard: true },
    windowsPty: opts.windowsPty ?? {}
  })

  trackModifyOtherKeys(terminal)
  trackProtectedContent(terminal)

  // Match renderer cell widths to prevent shifted snapshot rows.
  terminal.loadAddon(new Unicode11Addon())
  activateOrcaTerminalUnicodeProvider(terminal)
  attachHeadlessInlineImageRetention(terminal)
  return terminal
}
