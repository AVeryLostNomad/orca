/* oxlint-disable no-control-regex -- image restore records wrap DCS/OSC/APC control strings by definition */
// Snapshots carry retained inline images as private OSC 7502 records; terminals without a handler ignore them.
export const INLINE_IMAGE_RESTORE_OSC = 7502

const RECORD_PREFIX = 'image;'

export type InlineImageRestoreKind = 'sixel' | 'iip' | 'kitty'
export type InlineImageRestoreBuffer = 'normal' | 'alternate'

export type InlineImageRestorePlacement = {
  buffer: InlineImageRestoreBuffer
  /** Anchor row relative to the viewport top; negative rows are scrollback. */
  row: number
  col: number
}

export type InlineImageRestoreRecord = {
  kind: InlineImageRestoreKind
  sequence: string
  /** Absent for position-independent Kitty transmissions and virtual placements. */
  placement?: InlineImageRestorePlacement
}

const SIXEL_SEQUENCE = /^\x1bP[0-9;]*q[^\x1b]*\x1b\\$/
const IIP_SEQUENCE = /^\x1b\]1337;File=[^\x07\x1b]*(?:\x07|\x1b\\)$/
const KITTY_SEQUENCE = /^(?:\x1b_G[^\x1b]*\x1b\\)+$/

export function isInlineImageRestoreSequence(
  kind: InlineImageRestoreKind,
  sequence: string
): boolean {
  switch (kind) {
    case 'sixel':
      return SIXEL_SEQUENCE.test(sequence)
    case 'iip':
      return IIP_SEQUENCE.test(sequence)
    case 'kitty':
      return KITTY_SEQUENCE.test(sequence)
  }
}

/** Base64 of the sequence bytes; `deflated` marks raw-deflate compression (`z=1`). */
export type InlineImageRestorePayload = { base64: string; deflated: boolean }

export type InlineImageRestoreHeader = Omit<InlineImageRestoreRecord, 'sequence'>

export type ParsedInlineImageRestore = InlineImageRestoreHeader & {
  payload: InlineImageRestorePayload
}

/** Uncompressed payload; null for non-Latin-1 text, which no image sequence contains. */
export function plainInlineImageRestorePayload(sequence: string): InlineImageRestorePayload | null {
  try {
    return { base64: btoa(sequence), deflated: false }
  } catch {
    return null
  }
}

export function encodeInlineImageRestoreOsc(
  header: InlineImageRestoreHeader,
  payload: InlineImageRestorePayload
): string {
  const placement = header.placement
  const fields = placement
    ? `k=${header.kind};b=${placement.buffer === 'alternate' ? 'a' : 'n'};r=${placement.row};c=${placement.col}`
    : `k=${header.kind}`
  const compression = payload.deflated ? ';z=1' : ''
  return `\x1b]${INLINE_IMAGE_RESTORE_OSC};${RECORD_PREFIX}${fields}${compression};${payload.base64}\x07`
}

/** Parses the OSC body (without `7502;`); the sequence stays encoded until a consumer needs it. */
export function parseInlineImageRestorePayload(data: string): ParsedInlineImageRestore | null {
  if (!data.startsWith(RECORD_PREFIX)) {
    return null
  }
  const parts = data.slice(RECORD_PREFIX.length).split(';')
  const base64 = parts.pop()
  if (base64 === undefined || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    return null
  }
  const fields = new Map<string, string>()
  for (const part of parts) {
    const separator = part.indexOf('=')
    if (separator <= 0) {
      return null
    }
    fields.set(part.slice(0, separator), part.slice(separator + 1))
  }
  const kind = fields.get('k')
  if (kind !== 'sixel' && kind !== 'iip' && kind !== 'kitty') {
    return null
  }
  const payload = { base64, deflated: fields.get('z') === '1' }
  if (!fields.has('b') && !fields.has('r') && !fields.has('c')) {
    return { kind, payload }
  }
  const buffer = fields.get('b')
  const row = parseIntegerField(fields.get('r'))
  const col = parseIntegerField(fields.get('c'))
  if ((buffer !== 'n' && buffer !== 'a') || row === null || col === null || col < 0) {
    return null
  }
  return {
    kind,
    payload,
    placement: { buffer: buffer === 'a' ? 'alternate' : 'normal', row, col }
  }
}

function parseIntegerField(value: string | undefined): number | null {
  if (value === undefined || !/^-?\d+$/.test(value)) {
    return null
  }
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) ? parsed : null
}

/** Kitty control keys of one APC body (`key=value,...;payload`). */
export function parseKittyControlKeys(apcBody: string): Map<string, string> {
  const separator = apcBody.indexOf(';')
  const control = separator === -1 ? apcBody : apcBody.slice(0, separator)
  const keys = new Map<string, string>()
  for (const pair of control.split(',')) {
    const equals = pair.indexOf('=')
    if (equals > 0) {
      keys.set(pair.slice(0, equals), pair.slice(equals + 1))
    }
  }
  return keys
}

/** Rewrites one APC body's control keys; `null` removes a key. */
export function rewriteKittyControlKeys(
  apcBody: string,
  changes: ReadonlyMap<string, string | null>
): string {
  const separator = apcBody.indexOf(';')
  const control = separator === -1 ? apcBody : apcBody.slice(0, separator)
  const rest = separator === -1 ? '' : apcBody.slice(separator)
  const pairs = control.length === 0 ? [] : control.split(',')
  const kept = pairs.filter((pair) => {
    const key = pair.slice(0, Math.max(0, pair.indexOf('=')))
    return !changes.has(key)
  })
  for (const [key, value] of changes) {
    if (value !== null) {
      kept.push(`${key}=${value}`)
    }
  }
  return `${kept.join(',')}${rest}`
}

/** Replays must never answer the PTY, so every Kitty chunk is forced quiet (q=2). */
export function quietKittySequence(sequence: string): string {
  return sequence.replace(/\x1b_G([^\x1b]*)\x1b\\/g, (_match, body: string) => {
    return `\x1b_G${rewriteKittyControlKeys(body, QUIET_KEYS)}\x1b\\`
  })
}

const QUIET_KEYS = new Map<string, string | null>([['q', '2']])
