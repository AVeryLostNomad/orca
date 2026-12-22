import { createRequire } from 'node:module'
import { deflateRawSync } from 'node:zlib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Terminal as XtermTerminal } from '@xterm/xterm'
import {
  encodeInlineImageRestoreOsc,
  plainInlineImageRestorePayload,
  type InlineImageRestoreRecord
} from '../../../../shared/terminal-inline-image-restore'
import { buildInlineImageAddonOptions } from './terminal-rendering/terminal-inline-image-options'
import {
  flushPendingInlineImageRestores,
  installInlineImageRestoreHandler,
  isInlineImageReplayAddon,
  type InlineImageReplayAddon
} from './terminal-inline-image-restore'

const require = createRequire(import.meta.url)
const { Terminal } = require('@xterm/xterm')
const { ImageAddon } = require('@xterm/addon-image')

// 14x12 px: two 7px columns, one 14px row.
const SIXEL = '\x1bP0;1;0q#0;2;100;0;0#0!14~-!14~\x1b\\'
const PNG_1X1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

type TileInfo = { imageId: number; tileId: number }

function stubCanvasGlobals(): void {
  class Bitmap {
    width = 1
    height = 1
    close(): void {}
  }
  vi.stubGlobal('ImageBitmap', Bitmap)
  const decode = async (): Promise<Bitmap> => new Bitmap()
  vi.stubGlobal('window', { ImageBitmap: Bitmap, createImageBitmap: decode })
  vi.stubGlobal('createImageBitmap', decode)
  vi.stubGlobal(
    'ImageData',
    class {
      constructor(
        public data: Uint8ClampedArray,
        public width: number,
        public height: number
      ) {}
    }
  )
  vi.stubGlobal('document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => ({ putImageData() {} }) })
  })
}

function createTerminal(): { terminal: XtermTerminal; addon: InlineImageReplayAddon } {
  stubCanvasGlobals()
  const terminal: XtermTerminal = new Terminal({
    cols: 10,
    rows: 4,
    scrollback: 50,
    allowProposedApi: true
  })
  const addon = new ImageAddon(buildInlineImageAddonOptions())
  terminal.loadAddon(addon)
  vi.spyOn(addon._renderer, 'cellSize', 'get').mockReturnValue({ width: 7, height: 14 })
  if (!isInlineImageReplayAddon(addon)) {
    throw new Error('installed @xterm/addon-image lacks the replay patch')
  }
  return { terminal, addon }
}

function write(terminal: XtermTerminal, data: string): Promise<void> {
  return new Promise((resolve) => terminal.write(data, resolve))
}

function tileAt(terminal: XtermTerminal, line: number, col: number): TileInfo | undefined {
  // SAFETY: test-only read of xterm's private buffer to observe addon tile payloads.
  const core = (
    terminal as unknown as {
      _core: {
        buffer: { lines: { get(i: number): { getExtended(x: number): { payload?: TileInfo } } } }
      }
    }
  )._core
  return core.buffer.lines.get(line).getExtended(col).payload
}

function cursor(terminal: XtermTerminal): [number, number, number] {
  const buffer = terminal.buffer.active
  return [buffer.cursorX, buffer.cursorY, buffer.baseY]
}

function restoreOsc({ sequence, ...header }: InlineImageRestoreRecord, deflated = false): string {
  const payload = deflated
    ? { base64: deflateRawSync(Buffer.from(sequence, 'latin1')).toString('base64'), deflated: true }
    : plainInlineImageRestorePayload(sequence)
  if (!payload) {
    throw new Error('image sequences are ASCII')
  }
  return encodeInlineImageRestoreOsc(header, payload)
}

afterEach(() => vi.unstubAllGlobals())

describe('inline image restore handler', () => {
  it('places a replayed image at its scrollback anchor without moving the cursor or scrolling', async () => {
    const { terminal, addon } = createTerminal()
    installInlineImageRestoreHandler({
      terminal,
      getImageAddon: () => addon,
      isReplaying: () => true
    })
    await write(terminal, `${'row\r\n'.repeat(9)}last\x1b[2;3H`)
    const before = cursor(terminal)
    const baseY = terminal.buffer.active.baseY

    await write(
      terminal,
      restoreOsc(
        { kind: 'sixel', sequence: SIXEL, placement: { buffer: 'normal', row: -3, col: 2 } },
        true
      )
    )

    expect(cursor(terminal)).toEqual(before)
    expect(tileAt(terminal, baseY - 3, 2)).toMatchObject({ tileId: 0 })
    expect(tileAt(terminal, baseY - 3, 3)).toMatchObject({ tileId: 1 })
    expect(tileAt(terminal, baseY - 3, 4)?.imageId ?? -1).toBe(-1)
    expect(tileAt(terminal, baseY - 2, 2)?.imageId ?? -1).toBe(-1)
  })

  it('ignores records outside snapshot replay', async () => {
    const { terminal, addon } = createTerminal()
    installInlineImageRestoreHandler({
      terminal,
      getImageAddon: () => addon,
      isReplaying: () => false
    })
    await write(terminal, 'one\r\ntwo')
    await write(
      terminal,
      restoreOsc({
        kind: 'sixel',
        sequence: SIXEL,
        placement: { buffer: 'normal', row: 0, col: 0 }
      })
    )
    expect(tileAt(terminal, 0, 0)?.imageId ?? -1).toBe(-1)
  })

  it('queues records until the decoder attaches and follows rows that scrolled meanwhile', async () => {
    const { terminal, addon } = createTerminal()
    let attached: InlineImageReplayAddon | null = null
    installInlineImageRestoreHandler({
      terminal,
      getImageAddon: () => attached,
      isReplaying: () => true
    })
    await write(terminal, 'one\r\ntwo\r\nthree')
    await write(
      terminal,
      restoreOsc({
        kind: 'sixel',
        sequence: SIXEL,
        placement: { buffer: 'normal', row: 1, col: 0 }
      })
    )
    await write(terminal, '\r\nfour\r\nfive\r\nsix')
    const anchorLine = 1

    attached = addon
    flushPendingInlineImageRestores(terminal)
    await write(terminal, '')

    expect(terminal.buffer.active.getLine(anchorLine)?.translateToString(true)).toBe('two')
    expect(tileAt(terminal, anchorLine, 0)).toMatchObject({ tileId: 0 })
  })

  it('replays a quiet Kitty store and placement without answering the PTY', async () => {
    const { terminal, addon } = createTerminal()
    const replies: string[] = []
    terminal.onData((data) => replies.push(data))
    installInlineImageRestoreHandler({
      terminal,
      getImageAddon: () => addon,
      isReplaying: () => true
    })
    await write(terminal, 'one\r\ntwo')
    await write(
      terminal,
      restoreOsc({
        kind: 'kitty',
        sequence: `\x1b_Ga=t,i=9,f=100;${PNG_1X1}\x1b\\`
      }) +
        restoreOsc(
          {
            kind: 'kitty',
            sequence: '\x1b_Ga=p,i=9\x1b\\',
            placement: { buffer: 'normal', row: 0, col: 1 }
          },
          true
        )
    )

    expect(replies).toEqual([])
    expect(tileAt(terminal, 0, 1)).toMatchObject({ tileId: 0 })
    expect(cursor(terminal)).toEqual([3, 1, 0])
  })
})
