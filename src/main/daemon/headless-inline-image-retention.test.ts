import { inflateRawSync } from 'node:zlib'
import { afterEach, describe, expect, it } from 'vitest'
import { Terminal } from '@xterm/headless'
import { HeadlessEmulator } from './emulation/headless-emulator'
import { HeadlessInlineImageRetention } from './headless-inline-image-retention'
import {
  INLINE_IMAGE_RESTORE_OSC,
  parseInlineImageRestorePayload,
  type InlineImageRestoreRecord
} from '../../shared/terminal-inline-image-restore'

const SIXEL = '\x1bP0;1;0q"1;1;8;12#0;2;100;0;0#0!8~-!8~\x1b\\'
const IIP = '\x1b]1337;File=inline=1;width=8px;height=12px:iVBORw0KGgo=\x07'

function records(ansi: string): InlineImageRestoreRecord[] {
  const found: InlineImageRestoreRecord[] = []
  const pattern = new RegExp(`\\x1b\\]${INLINE_IMAGE_RESTORE_OSC};([^\\x07]*)\\x07`, 'g')
  for (const match of ansi.matchAll(pattern)) {
    const parsed = parseInlineImageRestorePayload(match[1])
    if (parsed) {
      const bytes = Buffer.from(parsed.payload.base64, 'base64')
      const sequence = (parsed.payload.deflated ? inflateRawSync(bytes) : bytes).toString('latin1')
      found.push({
        kind: parsed.kind,
        sequence,
        ...(parsed.placement ? { placement: parsed.placement } : {})
      })
    }
  }
  return found
}

function stripRecords(ansi: string): string {
  return ansi.replace(new RegExp(`\\x1b\\]${INLINE_IMAGE_RESTORE_OSC};[^\\x07]*\\x07`, 'g'), '')
}

describe('HeadlessEmulator inline image retention', () => {
  const emulators: HeadlessEmulator[] = []
  const create = (rows = 6, scrollback = 100): HeadlessEmulator => {
    const emulator = new HeadlessEmulator({ cols: 20, rows, scrollback })
    emulators.push(emulator)
    return emulator
  }

  afterEach(() => {
    for (const emulator of emulators.splice(0)) {
      emulator.dispose()
    }
  })

  it('re-places a sixel at its anchor after it scrolls into history without changing the grid', async () => {
    const emulator = create()
    const plain = create()
    const before = 'a\r\nb\r\n\x1b[2;4H'
    await emulator.write(`${before}${SIXEL}\x1b[6;1H${'line\r\n'.repeat(4)}tail`)
    await plain.write(`${before}\x1b[6;1H${'line\r\n'.repeat(4)}tail`)

    const snapshot = emulator.getSnapshot()
    expect(records(snapshot.snapshotAnsi)).toEqual([
      { kind: 'sixel', sequence: SIXEL, placement: { buffer: 'normal', row: -3, col: 3 } }
    ])
    expect(stripRecords(snapshot.snapshotAnsi)).toBe(plain.getSnapshot().snapshotAnsi)
  })

  it('drops an image whose anchor cell was erased or overwritten', async () => {
    const emulator = create()
    await emulator.write(`\x1b[2;1H${SIXEL}\x1b[3;1H${IIP}`)
    expect(records(emulator.getSnapshot().snapshotAnsi)).toHaveLength(2)

    await emulator.write('\x1b[2;1H\x1b[2K\x1b[3;1Hx')
    expect(records(emulator.getSnapshot().snapshotAnsi)).toEqual([])
  })

  it('drops images trimmed out of scrollback and omits ones above a bounded snapshot window', async () => {
    const emulator = create(4, 3)
    await emulator.write(`${SIXEL}\r\n${'row\r\n'.repeat(5)}`)
    expect(records(emulator.getSnapshot().snapshotAnsi)).toHaveLength(1)
    expect(records(emulator.getSnapshot({ scrollbackRows: 0 }).snapshotAnsi)).toEqual([])

    await emulator.write('row\r\n'.repeat(3))
    expect(records(emulator.getSnapshot().snapshotAnsi)).toEqual([])
  })

  it('survives a snapshot round trip into a fresh emulator', async () => {
    const source = create()
    await source.write(`one\r\n${SIXEL}\r\n${'row\r\n'.repeat(6)}`)
    const first = source.getSnapshot()

    const restored = create()
    await restored.write(first.snapshotAnsi)
    const second = restored.getSnapshot()
    expect(records(second.snapshotAnsi)).toEqual(records(first.snapshotAnsi))
    expect(records(second.snapshotAnsi)).toHaveLength(1)
  })

  it('splits Kitty transmit-and-display into a quiet store plus a replaceable placement', async () => {
    const emulator = create()
    await emulator.write('x\r\n\x1b_Ga=T,i=7,f=100,m=1;AAAA\x1b\\\x1b_Gm=0;BBBB\x1b\\')
    expect(records(emulator.getSnapshot().snapshotAnsi)).toEqual([
      {
        kind: 'kitty',
        sequence: '\x1b_Gi=7,f=100,m=1,a=t,q=2;AAAA\x1b\\\x1b_Gm=0,q=2;BBBB\x1b\\'
      },
      {
        kind: 'kitty',
        sequence: '\x1b_Gi=7,a=p,q=2\x1b\\',
        placement: { buffer: 'normal', row: 1, col: 0 }
      }
    ])

    await emulator.write('\x1b_Ga=d,d=i,i=7\x1b\\')
    expect(records(emulator.getSnapshot().snapshotAnsi).map((record) => record.placement)).toEqual([
      undefined
    ])
    await emulator.write('\x1b_Ga=d,d=I,i=7\x1b\\')
    expect(records(emulator.getSnapshot().snapshotAnsi)).toEqual([])
  })

  it('forgets everything on a full reset', async () => {
    const emulator = create()
    await emulator.write(`x\r\n${SIXEL}\x1b_Ga=t,i=3;AAAA\x1b\\`)
    await emulator.write('\x1bc')
    expect(records(emulator.getSnapshot().snapshotAnsi)).toEqual([])
  })

  it('keeps normal-buffer images in history while an alternate screen is active', async () => {
    const emulator = create()
    await emulator.write(`one\r\n${SIXEL}\r\n\x1b[?1049h\x1b[Hfull screen`)
    const snapshot = emulator.getSnapshot()
    expect(records(snapshot.scrollbackAnsi)).toHaveLength(1)
    expect(records(snapshot.snapshotAnsi)).toEqual([])
  })

  it('drops the oldest images first when a snapshot budget cannot hold them all', async () => {
    const terminal = new Terminal({ cols: 20, rows: 6, allowProposedApi: true })
    const retention = new HeadlessInlineImageRetention(terminal)
    try {
      await new Promise<void>((resolve) => terminal.write(`${SIXEL}\r\n${IIP}`, resolve))
      const everything = retention.serialize({ maxChars: Number.MAX_SAFE_INTEGER }).normal
      expect(records(everything).map((record) => record.kind)).toEqual(['sixel', 'iip'])
      const newestRecordChars = everything.length - everything.lastIndexOf('\x1b]')
      const newestOnly = retention.serialize({ maxChars: newestRecordChars }).normal
      expect(records(newestOnly).map((record) => record.kind)).toEqual(['iip'])
    } finally {
      retention.dispose()
      terminal.dispose()
    }
  })
})
