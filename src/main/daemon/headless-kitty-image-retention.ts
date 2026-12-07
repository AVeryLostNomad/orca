/* oxlint-disable no-control-regex -- Kitty graphics commands are APC control strings by definition */
import {
  parseKittyControlKeys,
  quietKittySequence,
  rewriteKittyControlKeys
} from '../../shared/terminal-inline-image-restore'
import type { ObservedInlineImage, RetainedInlineImage } from './headless-inline-image-records'

export type KittyRetentionTarget = {
  maxSequenceChars: number
  /** Position-independent record (stores and virtual placements). */
  retain(image: ObservedInlineImage): void
  retainAtCursor(image: Omit<ObservedInlineImage, 'anchor'>): void
  remove(predicate: (image: RetainedInlineImage) => boolean): void
}

const KITTY_TRANSMISSION_KEYS = ['f', 't', 's', 'v', 'S', 'O', 'm', 'o']
const TRANSMIT_ONLY_KEYS = new Map<string, string | null>([['a', 't']])

/** Reassembles chunked Kitty commands into replayable stores, placements and deletions. */
export class HeadlessKittyImageRetention {
  private pending: { keys: Map<string, string>; chunks: string[]; chars: number } | null = null

  constructor(private readonly target: KittyRetentionTarget) {}

  reset(): void {
    this.pending = null
  }

  observe(body: string): void {
    const keys = parseKittyControlKeys(body)
    const chunk = `\x1b_G${body}\x1b\\`
    const pending = this.pending
    if (pending) {
      pending.chunks.push(chunk)
      pending.chars += chunk.length
      if (keys.get('m') === '1') {
        if (pending.chars > this.target.maxSequenceChars) {
          // Keep consuming the oversized transfer, but never retain it.
          pending.chunks = []
        }
        return
      }
      this.pending = null
      if (pending.chars <= this.target.maxSequenceChars && pending.chunks.length > 0) {
        this.complete(pending.keys, pending.chunks.join(''))
      }
      return
    }
    if (keys.get('m') === '1') {
      this.pending = { keys, chunks: [chunk], chars: chunk.length }
      return
    }
    this.complete(keys, chunk)
  }

  private complete(keys: Map<string, string>, sequence: string): void {
    const action = keys.get('a') ?? 't'
    const imageKey = kittyImageKey(keys)
    if (action === 'd') {
      this.delete(keys)
    } else if (action === 't') {
      if (imageKey) {
        this.retainStore(imageKey, sequence)
      }
    } else if (action === 'T' || action === 'p') {
      this.retainDisplay(action, keys, imageKey, sequence)
    }
    // Queries and animation frames are not replayable state.
  }

  private retainDisplay(
    action: 'T' | 'p',
    keys: Map<string, string>,
    imageKey: string | undefined,
    sequence: string
  ): void {
    if (keys.get('U') === '1') {
      // Virtual placements draw through placeholder text cells, not at an anchor.
      this.target.retain({
        kind: 'kitty',
        sequence: quietKittySequence(sequence),
        anchor: null,
        ...(imageKey ? { kittyImage: imageKey } : {})
      })
      return
    }
    if (!imageKey) {
      // Anonymous images cannot be referenced again, so their data stays with the placement.
      if (action === 'T') {
        this.target.retainAtCursor({ kind: 'kitty', sequence: quietKittySequence(sequence) })
      }
      return
    }
    if (action === 'T') {
      // Store the data apart from its placement so later puts survive this placement's erasure.
      const storeOnly = sequence.replace(
        /^\x1b_G[^;\x1b]*/,
        (head) => `\x1b_G${rewriteKittyControlKeys(head.slice(3), TRANSMIT_ONLY_KEYS)}`
      )
      this.retainStore(imageKey, storeOnly)
    }
    this.retainPut(keys, imageKey)
  }

  private retainStore(imageKey: string, sequence: string): void {
    this.target.remove((image) => image.kittyStore === true && image.kittyImage === imageKey)
    this.target.retain({
      kind: 'kitty',
      sequence: quietKittySequence(sequence),
      anchor: null,
      kittyImage: imageKey,
      kittyStore: true
    })
  }

  private retainPut(keys: Map<string, string>, imageKey: string): void {
    const placement = keys.get('p')
    if (placement) {
      this.target.remove(
        (image) => image.kittyImage === imageKey && image.kittyPlacement === placement
      )
    }
    const changes = new Map<string, string | null>([['a', 'p']])
    for (const key of KITTY_TRANSMISSION_KEYS) {
      changes.set(key, null)
    }
    const control = rewriteKittyControlKeys(
      [...keys].map(([key, value]) => `${key}=${value}`).join(','),
      changes
    )
    this.target.retainAtCursor({
      kind: 'kitty',
      sequence: quietKittySequence(`\x1b_G${control}\x1b\\`),
      kittyImage: imageKey,
      ...(placement ? { kittyPlacement: placement } : {})
    })
  }

  private delete(keys: Map<string, string>): void {
    const target = keys.get('d') ?? 'a'
    const freesData = target === target.toUpperCase()
    if (target === 'a' || target === 'A') {
      this.target.remove(
        (image) => image.kind === 'kitty' && (freesData || image.kittyStore !== true)
      )
      return
    }
    if (/^[iInN]$/.test(target)) {
      const imageKey = kittyImageKey(keys)
      const placement = keys.get('p')
      this.target.remove(
        (image) =>
          image.kind === 'kitty' &&
          image.kittyImage === imageKey &&
          (freesData || image.kittyStore !== true) &&
          (placement === undefined || image.kittyPlacement === placement)
      )
      return
    }
    // Position- and z-based deletes are not modeled; dropping placements never paints a deleted image.
    this.target.remove((image) => image.kind === 'kitty' && image.kittyStore !== true)
  }
}

export function kittyImageKey(keys: Map<string, string>): string | undefined {
  const id = keys.get('i')
  if (id !== undefined && id !== '0') {
    return `i${id}`
  }
  const number = keys.get('I')
  return number !== undefined ? `n${number}` : undefined
}
