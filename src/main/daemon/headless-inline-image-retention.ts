import { deflateRawSync, inflateRawSync } from 'node:zlib'
import type { IDisposable, Terminal } from '@xterm/headless'
import {
  INLINE_IMAGE_RESTORE_OSC,
  encodeInlineImageRestoreOsc,
  isInlineImageRestoreSequence,
  parseInlineImageRestorePayload,
  parseKittyControlKeys,
  type InlineImageRestoreBuffer,
  type InlineImageRestorePayload,
  type InlineImageRestorePlacement
} from '../../shared/terminal-inline-image-restore'
import {
  createInlineImageAnchor,
  isInlineImageAnchorIntact,
  type InlineImageAnchor,
  type ObservedInlineImage,
  type RetainedInlineImage
} from './headless-inline-image-records'
import { HeadlessKittyImageRetention, kittyImageKey } from './headless-kitty-image-retention'

// Raw sequence cap; deflated base64 stays far below xterm's 10MB OSC payload limit.
export const MAX_RETAINED_INLINE_IMAGE_CHARS = 6 * 1024 * 1024
// Bounds daemon memory per terminal in deflated base64 chars (dozens of typical images); each
// snapshot then emits only what fits its own budget.
export const MAX_RETAINED_INLINE_IMAGE_TOTAL_CHARS = 16 * 1024 * 1024
// Leaves headroom under the 16MB daemon NDJSON frame for the rest of the snapshot envelope.
const SNAPSHOT_IMAGE_BUDGET_CHARS = 14 * 1024 * 1024

type SnapshotAnsiParts = { snapshotAnsi: string; scrollbackAnsi: string }

const retentionByTerminal = new WeakMap<Terminal, HeadlessInlineImageRetention>()

/** Starts retaining image sequences; must run before the terminal parses output. */
export function attachHeadlessInlineImageRetention(terminal: Terminal): void {
  retentionByTerminal.set(terminal, new HeadlessInlineImageRetention(terminal))
}

/** Images replay after their rows: normal ones at the end of normal history, alternate ones after the alt frame. */
export function appendRetainedInlineImages(
  terminal: Terminal,
  parts: SnapshotAnsiParts,
  alternateScreen: boolean,
  scrollbackRows: number | undefined
): SnapshotAnsiParts {
  const retention = retentionByTerminal.get(terminal)
  if (!retention || retention.retainedCount === 0) {
    return parts
  }
  // Snapshots cross NDJSON frames capped at 16MB; text may expand ~3x as UTF-8/JSON escapes.
  const textChars = parts.snapshotAnsi.length + parts.scrollbackAnsi.length
  const images = retention.serialize({
    scrollbackRows,
    maxChars: Math.max(0, SNAPSHOT_IMAGE_BUDGET_CHARS - 3 * textChars)
  })
  // An empty part means "nothing to restore" to callers; never turn it into image-only output.
  const append = (ansi: string, records: string): string => (ansi ? ansi + records : ansi)
  if (alternateScreen && parts.scrollbackAnsi) {
    return {
      scrollbackAnsi: append(parts.scrollbackAnsi, images.normal),
      snapshotAnsi: append(parts.snapshotAnsi, images.alternate)
    }
  }
  return {
    scrollbackAnsi: parts.scrollbackAnsi,
    snapshotAnsi: append(parts.snapshotAnsi, alternateScreen ? images.alternate : images.normal)
  }
}

/**
 * Retains SIXEL, iTerm2 and Kitty image sequences with their buffer anchors so snapshots can
 * re-place them; headless xterm parses image escapes but keeps no pixels.
 */
export class HeadlessInlineImageRetention {
  private images: RetainedInlineImage[] = []
  private totalChars = 0
  private sixelScrolling = true
  private readonly kitty: HeadlessKittyImageRetention
  private readonly disposables: IDisposable[]

  constructor(private readonly terminal: Terminal) {
    this.kitty = new HeadlessKittyImageRetention({
      maxSequenceChars: MAX_RETAINED_INLINE_IMAGE_CHARS,
      retain: (image) => this.retain(image),
      retainAtCursor: (image) => this.retainAnchored(image, this.cursorAnchor()),
      remove: (predicate) => this.remove(predicate)
    })
    const parser = terminal.parser
    const observeSixelScrolling = (params: (number | number[])[], scrolling: boolean): boolean => {
      // DECSDM (mode 80) set disables sixel scrolling, which anchors images at the screen origin.
      if (params.includes(80)) {
        this.sixelScrolling = scrolling
      }
      return false
    }
    this.disposables = [
      parser.registerDcsHandler({ final: 'q' }, (data, params) => {
        this.retainSixel(data, params)
        return false
      }),
      parser.registerOscHandler(1337, (data) => {
        this.retainIip(data)
        return false
      }),
      parser.registerApcHandler({ final: 'G' }, (data) => {
        this.kitty.observe(data)
        return false
      }),
      parser.registerOscHandler(INLINE_IMAGE_RESTORE_OSC, (data) => {
        this.restoreRecord(data)
        return true
      }),
      parser.registerCsiHandler({ prefix: '?', final: 'h' }, (params) =>
        observeSixelScrolling(params, false)
      ),
      parser.registerCsiHandler({ prefix: '?', final: 'l' }, (params) =>
        observeSixelScrolling(params, true)
      ),
      parser.registerEscHandler({ final: 'c' }, () => this.clear()),
      parser.registerCsiHandler({ intermediates: '!', final: 'p' }, () => this.clear())
    ]
  }

  get retainedCount(): number {
    return this.images.length
  }

  /**
   * OSC records per buffer part, oldest dropped first past `maxChars` (encoded length) so the
   * snapshot still fits its transport. Images above the serialized scrollback window are omitted.
   */
  serialize(opts: { scrollbackRows?: number; maxChars: number }): {
    normal: string
    alternate: string
  } {
    this.dropInvalidAnchors()
    const normalBuffer = this.terminal.buffer.normal
    const firstSerializedLine =
      opts.scrollbackRows === undefined
        ? 0
        : Math.max(0, normalBuffer.length - this.terminal.rows - opts.scrollbackRows)
    const alternateActive = this.terminal.buffer.active.type === 'alternate'
    const records: { alternate: boolean; osc: string }[] = []
    let totalChars = 0
    for (const image of this.images) {
      const anchor = image.anchor
      if (anchor?.buffer === 'alternate' && !alternateActive) {
        continue
      }
      let placement: InlineImageRestorePlacement | undefined
      if (anchor?.buffer === 'alternate') {
        placement = { buffer: 'alternate', row: anchor.line, col: anchor.col }
      } else if (anchor) {
        const line = anchor.marker?.line ?? -1
        if (line < firstSerializedLine) {
          continue
        }
        placement = { buffer: 'normal', row: line - normalBuffer.baseY, col: anchor.col }
      }
      const osc = encodeInlineImageRestoreOsc(
        { kind: image.kind, ...(placement ? { placement } : {}) },
        image.payload
      )
      records.push({ alternate: anchor?.buffer === 'alternate', osc })
      totalChars += osc.length
    }
    let first = 0
    while (totalChars > opts.maxChars && first < records.length) {
      totalChars -= records[first].osc.length
      first += 1
    }
    let normal = ''
    let alternate = ''
    for (const record of records.slice(first)) {
      if (record.alternate) {
        alternate += record.osc
      } else {
        normal += record.osc
      }
    }
    return { normal, alternate }
  }

  /** Returns false so RIS/DECSTR keep their default handling. */
  clear(): boolean {
    for (const image of this.images) {
      image.anchor?.marker?.dispose()
    }
    this.images = []
    this.totalChars = 0
    this.kitty.reset()
    this.sixelScrolling = true
    return false
  }

  dispose(): void {
    this.clear()
    for (const disposable of this.disposables) {
      disposable.dispose()
    }
  }

  private retainSixel(data: string, params: (number | number[])[]): void {
    // Sixel parameters never carry sub-parameters; keep the leading value so replay parsers accept them.
    const serializedParams = params
      .map((param) => String(Array.isArray(param) ? param[0] : param))
      .join(';')
    const active = this.terminal.buffer.active
    const anchor = this.sixelScrolling
      ? this.cursorAnchor()
      : createInlineImageAnchor(this.terminal, active.type, active.baseY, 0)
    this.retainAnchored(
      { kind: 'sixel', sequence: `\x1bP${serializedParams}q${data}\x1b\\` },
      anchor
    )
  }

  private retainIip(data: string): void {
    // Only inline files paint; others are downloads.
    if (!data.startsWith('File=') || !/[:;]inline=1[;:]/.test(`;${data.slice(5)}`)) {
      return
    }
    this.retainAnchored({ kind: 'iip', sequence: `\x1b]1337;${data}\x07` }, this.cursorAnchor())
  }

  /** Re-ingests a record from a replayed snapshot so the next snapshot carries it again. */
  private restoreRecord(data: string): void {
    const record = parseInlineImageRestorePayload(data)
    const sequence = record ? inflateRestoredSequence(record.payload) : null
    if (!record || sequence === null || !isInlineImageRestoreSequence(record.kind, sequence)) {
      return
    }
    const keys = record.kind === 'kitty' ? parseKittyControlKeys(sequence.slice(3)) : null
    const imageKey = keys ? kittyImageKey(keys) : undefined
    if (!record.placement) {
      // Only Kitty stores and virtual placements are position-independent.
      if (keys) {
        this.retain({
          kind: 'kitty',
          sequence,
          anchor: null,
          ...(imageKey ? { kittyImage: imageKey } : {}),
          ...(keys.get('a') === 't' ? { kittyStore: true } : {})
        })
      }
      return
    }
    const { buffer, row, col } = record.placement
    const active = this.terminal.buffer.active
    const line = active.baseY + row
    if (active.type !== buffer || col >= this.terminal.cols || line < 0 || line >= active.length) {
      return
    }
    const placement = keys?.get('p')
    this.retainAnchored(
      {
        kind: record.kind,
        sequence,
        ...(imageKey ? { kittyImage: imageKey } : {}),
        ...(placement ? { kittyPlacement: placement } : {})
      },
      createInlineImageAnchor(this.terminal, buffer, line, col)
    )
  }

  private cursorAnchor(): InlineImageAnchor | null {
    const active = this.terminal.buffer.active
    const buffer: InlineImageRestoreBuffer = active.type
    return createInlineImageAnchor(
      this.terminal,
      buffer,
      active.baseY + active.cursorY,
      active.cursorX
    )
  }

  /** A placement whose anchor cell could not be tagged can never be validated, so it is not kept. */
  private retainAnchored(
    image: Omit<ObservedInlineImage, 'anchor'>,
    anchor: InlineImageAnchor | null
  ): void {
    if (anchor) {
      this.retain({ ...image, anchor })
    }
  }

  private retain({ sequence, ...image }: ObservedInlineImage): void {
    if (sequence.length > MAX_RETAINED_INLINE_IMAGE_CHARS) {
      image.anchor?.marker?.dispose()
      return
    }
    const payload = {
      base64: deflateRawSync(Buffer.from(sequence, 'latin1')).toString('base64'),
      deflated: true
    }
    this.images.push({ ...image, payload })
    this.totalChars += payload.base64.length
    if (this.totalChars > MAX_RETAINED_INLINE_IMAGE_TOTAL_CHARS) {
      this.dropInvalidAnchors()
    }
    while (this.totalChars > MAX_RETAINED_INLINE_IMAGE_TOTAL_CHARS) {
      const evicted = this.images.shift()
      if (!evicted) {
        break
      }
      evicted.anchor?.marker?.dispose()
      this.totalChars -= evicted.payload.base64.length
    }
  }

  private dropInvalidAnchors(): void {
    this.remove(
      (image) => image.anchor !== null && !isInlineImageAnchorIntact(this.terminal, image.anchor)
    )
  }

  private remove(predicate: (image: RetainedInlineImage) => boolean): void {
    const kept: RetainedInlineImage[] = []
    for (const image of this.images) {
      if (predicate(image)) {
        image.anchor?.marker?.dispose()
        this.totalChars -= image.payload.base64.length
      } else {
        kept.push(image)
      }
    }
    this.images = kept
  }
}

function inflateRestoredSequence(payload: InlineImageRestorePayload): string | null {
  try {
    const bytes = Buffer.from(payload.base64, 'base64')
    // Records can arrive in live output too: bound inflation so a crafted one cannot balloon memory.
    const sequence = payload.deflated
      ? inflateRawSync(bytes, { maxOutputLength: MAX_RETAINED_INLINE_IMAGE_CHARS })
      : bytes
    return sequence.toString('latin1')
  } catch {
    return null
  }
}
