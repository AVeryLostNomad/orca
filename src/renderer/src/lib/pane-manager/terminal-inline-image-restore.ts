import type { IDisposable, IMarker, Terminal } from '@xterm/xterm'
import {
  INLINE_IMAGE_RESTORE_OSC,
  isInlineImageRestoreSequence,
  parseInlineImageRestorePayload,
  quietKittySequence,
  type ParsedInlineImageRestore
} from '../../../../shared/terminal-inline-image-restore'

type ImagePlacement = { bufferType: 'normal' | 'alternate'; line: number; col: number }

/** Addon surface added by Orca's @xterm/addon-image patch (absent from its published typings). */
export type InlineImageReplayAddon = {
  replayImageSequence(sequence: string, placement?: ImagePlacement): boolean | Promise<boolean>
}

type PendingRestore = {
  sequence: string
  /** Normal-buffer anchors follow later scrolling; alternate anchors are fixed rows. */
  marker: IMarker | null
  line: number
  bufferType: 'normal' | 'alternate'
  col: number
  positioned: boolean
}

const FLUSH_PAYLOAD = 'flush'
// Matches main's retained-sequence cap; bounds inflation of a deflated record.
const MAX_RESTORED_SEQUENCE_BYTES = 6 * 1024 * 1024
// Records parsed before the image decoder loads; beyond this the oldest are dropped.
const MAX_PENDING_RESTORES = 256

const pendingByTerminal = new WeakMap<Terminal, PendingRestore[]>()

export function isInlineImageReplayAddon(addon: object | null): addon is InlineImageReplayAddon {
  return (
    addon !== null &&
    'replayImageSequence' in addon &&
    typeof addon.replayImageSequence === 'function'
  )
}

/**
 * Re-places images that snapshots carry as OSC 7502 records. Records are honored only while a
 * snapshot replays, so live programs cannot address scrollback through this private sequence.
 */
export function installInlineImageRestoreHandler(deps: {
  terminal: Terminal
  getImageAddon: () => InlineImageReplayAddon | null
  isReplaying: () => boolean
}): IDisposable {
  const { terminal } = deps
  return terminal.parser.registerOscHandler(INLINE_IMAGE_RESTORE_OSC, (data) => {
    if (data === FLUSH_PAYLOAD) {
      const addon = deps.getImageAddon()
      return addon ? flushPending(terminal, addon) : true
    }
    if (!deps.isReplaying()) {
      return true
    }
    const record = parseInlineImageRestorePayload(data)
    // Anchor before decoding: the parser stays paused on the returned promise, so rows cannot move.
    const pending = record ? toPendingRestore(terminal, record) : null
    if (!record || !pending) {
      return true
    }
    return decodeRestoreSequence(record).then((sequence) => {
      if (sequence === null) {
        return true
      }
      pending.sequence = record.kind === 'kitty' ? quietKittySequence(sequence) : sequence
      const addon = deps.getImageAddon()
      if (!addon) {
        queuePending(terminal, pending)
        return true
      }
      return settle(replayPending(addon, pending))
    })
  })
}

/** Replays records queued before the decoder attached, inside the parser so live output waits. */
export function flushPendingInlineImageRestores(terminal: Terminal): void {
  if (pendingByTerminal.get(terminal)?.length) {
    terminal.write(`\x1b]${INLINE_IMAGE_RESTORE_OSC};${FLUSH_PAYLOAD}\x07`)
  }
}

function toPendingRestore(
  terminal: Terminal,
  record: ParsedInlineImageRestore
): PendingRestore | null {
  const placement = record.placement
  if (!placement) {
    return { sequence: '', marker: null, line: 0, bufferType: 'normal', col: 0, positioned: false }
  }
  const active = terminal.buffer.active
  if (active.type !== placement.buffer || placement.col >= terminal.cols) {
    return null
  }
  const line = active.baseY + placement.row
  if (line < 0 || line >= active.length) {
    return null
  }
  return {
    sequence: '',
    marker: null,
    line,
    bufferType: placement.buffer,
    col: placement.col,
    positioned: true
  }
}

function queuePending(terminal: Terminal, pending: PendingRestore): void {
  if (pending.positioned && pending.bufferType === 'normal') {
    const active = terminal.buffer.active
    pending.marker = terminal.registerMarker(pending.line - (active.baseY + active.cursorY)) ?? null
    if (!pending.marker) {
      return
    }
  }
  const queue = pendingByTerminal.get(terminal) ?? []
  queue.push(pending)
  while (queue.length > MAX_PENDING_RESTORES) {
    queue.shift()?.marker?.dispose()
  }
  pendingByTerminal.set(terminal, queue)
}

function flushPending(
  terminal: Terminal,
  addon: InlineImageReplayAddon
): boolean | Promise<boolean> {
  const queue = pendingByTerminal.get(terminal)
  pendingByTerminal.delete(terminal)
  if (!queue) {
    return true
  }
  const run = (index: number): boolean | Promise<boolean> => {
    for (let i = index; i < queue.length; i++) {
      const pending = queue[i]
      if (pending.marker) {
        if (pending.marker.isDisposed) {
          continue
        }
        pending.line = pending.marker.line
        pending.marker.dispose()
      }
      // A buffer switch since queueing invalidates the anchor.
      if (pending.positioned && terminal.buffer.active.type !== pending.bufferType) {
        continue
      }
      const result = replayPending(addon, pending)
      if (result instanceof Promise) {
        return result.then(() => run(i + 1))
      }
    }
    return true
  }
  return settle(run(0))
}

function replayPending(
  addon: InlineImageReplayAddon,
  pending: PendingRestore
): boolean | Promise<boolean> {
  return pending.positioned
    ? addon.replayImageSequence(pending.sequence, {
        bufferType: pending.bufferType,
        line: pending.line,
        col: pending.col
      })
    : addon.replayImageSequence(pending.sequence)
}

// The OSC is always consumed; a failed decode must not surface as unhandled.
function settle(result: boolean | Promise<boolean>): boolean | Promise<boolean> {
  return result instanceof Promise
    ? result.then(
        () => true,
        () => true
      )
    : true
}

async function decodeRestoreSequence(record: ParsedInlineImageRestore): Promise<string | null> {
  let binary: string
  try {
    binary = atob(record.payload.base64)
  } catch {
    return null
  }
  const sequence = record.payload.deflated ? await inflateLatin1(binary) : binary
  return sequence !== null && isInlineImageRestoreSequence(record.kind, sequence) ? sequence : null
}

async function inflateLatin1(binary: string): Promise<string | null> {
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  const reader = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
    .getReader()
  const parts: string[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) {
        return parts.join('')
      }
      total += value.length
      if (total > MAX_RESTORED_SEQUENCE_BYTES) {
        await reader.cancel()
        return null
      }
      // Chunked to stay under the engine's argument-count limit.
      for (let offset = 0; offset < value.length; offset += 0x8000) {
        parts.push(String.fromCharCode(...value.subarray(offset, offset + 0x8000)))
      }
    }
  } catch {
    return null
  }
}
