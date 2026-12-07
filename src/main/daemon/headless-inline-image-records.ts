import type { IMarker, Terminal } from '@xterm/headless'
import type {
  InlineImageRestoreBuffer,
  InlineImageRestoreKind,
  InlineImageRestorePayload
} from '../../shared/terminal-inline-image-restore'

/** Tag object stored in the anchor cell; an overwrite or erase replaces it, retiring the image. */
type AnchorSentinel = { readonly kind: 'orca-inline-image-anchor' }

export type InlineImageAnchor = {
  buffer: InlineImageRestoreBuffer
  /** Normal-buffer anchors follow scrolling and trimming; xterm markers do not track the alternate buffer. */
  marker: IMarker | null
  line: number
  col: number
  sentinel: AnchorSentinel
}

/** An image sequence as observed, before it is compressed for retention. */
export type ObservedInlineImage = {
  kind: InlineImageRestoreKind
  sequence: string
  anchor: InlineImageAnchor | null
  /** Kitty image key (`i=` id or `I=` number) for deletes and placement replacement. */
  kittyImage?: string
  kittyPlacement?: string
  /** Position-independent Kitty transmission that later placements reference. */
  kittyStore?: boolean
}

/** Retained form: the sequence is kept deflated, which every snapshot re-emits as-is. */
export type RetainedInlineImage = Omit<ObservedInlineImage, 'sequence'> & {
  payload: InlineImageRestorePayload
}

type BufferCellWithExtended = {
  extended: { clone(): { payload?: unknown }; payload?: unknown }
  updateExtended(): void
}

type CoreBufferLines = {
  lines: { get(index: number): { setCell(x: number, cell: unknown): void } | undefined }
}

type TerminalWithCoreBuffers = Terminal & {
  _core?: { buffers?: { normal?: CoreBufferLines; alt?: CoreBufferLines } }
}

/** Tags the anchor cell; null when the cell cannot be tagged, so the image could never be validated. */
export function createInlineImageAnchor(
  terminal: Terminal,
  buffer: InlineImageRestoreBuffer,
  line: number,
  requestedCol: number
): InlineImageAnchor | null {
  const col = Math.min(requestedCol, terminal.cols - 1)
  const sentinel: AnchorSentinel = { kind: 'orca-inline-image-anchor' }
  const cell = readCell(terminal, buffer, line, col)
  const buffers = (terminal as TerminalWithCoreBuffers)._core?.buffers
  const coreLine = (buffer === 'alternate' ? buffers?.alt : buffers?.normal)?.lines.get(line)
  if (!cell?.extended || typeof cell.updateExtended !== 'function' || !coreLine) {
    return null
  }
  // Clone: hyperlinked runs share one extended-attribute object across cells.
  const extended = cell.extended.clone()
  extended.payload = sentinel
  // SAFETY: clone() returns xterm's ExtendedAttrs, the same class the cell held.
  cell.extended = extended as BufferCellWithExtended['extended']
  cell.updateExtended()
  coreLine.setCell(col, cell)
  let marker: IMarker | null = null
  if (buffer === 'normal') {
    const active = terminal.buffer.active
    marker = terminal.registerMarker(line - (active.baseY + active.cursorY)) ?? null
    if (!marker) {
      return null
    }
  }
  return { buffer, marker, line, col, sentinel }
}

export function isInlineImageAnchorIntact(terminal: Terminal, anchor: InlineImageAnchor): boolean {
  let line = anchor.line
  if (anchor.buffer === 'normal') {
    if (!anchor.marker || anchor.marker.isDisposed || anchor.marker.line < 0) {
      return false
    }
    line = anchor.marker.line
  }
  return readCell(terminal, anchor.buffer, line, anchor.col)?.extended?.payload === anchor.sentinel
}

function readCell(
  terminal: Terminal,
  buffer: InlineImageRestoreBuffer,
  line: number,
  col: number
): BufferCellWithExtended | undefined {
  const publicBuffer = buffer === 'alternate' ? terminal.buffer.alternate : terminal.buffer.normal
  // SAFETY: xterm's public getCell returns its CellData, which carries extended attributes.
  return publicBuffer.getLine(line)?.getCell(col) as BufferCellWithExtended | undefined
}
