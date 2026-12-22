import type { TerminalModes } from '../protocol/terminal-modes'
import { splitAtAlternateScreenEntry } from '../../../shared/terminal/protocol/escape/terminal-alternate-screen-split'
import {
  readSavedCursorRegister,
  serializeWithAbsoluteCursor
} from '../../../shared/terminal/replay/terminal-serialize-absolute-cursor'
import { appendRetainedInlineImages } from '../headless-inline-image-retention'
import type { Terminal } from '@xterm/headless'
import type { SerializeAddon } from '@xterm/addon-serialize'

/** Serialize with absolute cursor restore, split off normal history, and append retained images. */
export function serializeHeadlessSnapshotAnsi(
  serializer: SerializeAddon,
  terminal: Terminal,
  modes: TerminalModes,
  scrollbackRows: number | undefined
): { snapshotAnsi: string; scrollbackAnsi: string } {
  const serializedAnsi = serializeWithAbsoluteCursor(
    serializer,
    terminal,
    { scrollback: scrollbackRows },
    readSavedCursorRegister(terminal)
  )
  return appendRetainedInlineImages(
    terminal,
    splitTerminalSnapshotAnsi(serializedAnsi, modes),
    modes.alternateScreen,
    scrollbackRows
  )
}

export function splitTerminalSnapshotAnsi(
  snapshotAnsi: string,
  modes: TerminalModes
): { snapshotAnsi: string; scrollbackAnsi: string } {
  const split = modes.alternateScreen ? splitAtAlternateScreenEntry(snapshotAnsi) : null
  if (!split) {
    return { snapshotAnsi, scrollbackAnsi: '' }
  }
  // Keep normal-buffer replay separate; rehydrateSequences owns the alternate-screen transition.
  return { scrollbackAnsi: split.normalAnsi, snapshotAnsi: split.alternateAnsi }
}
