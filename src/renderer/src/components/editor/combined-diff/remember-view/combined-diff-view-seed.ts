import type { VirtualizedScrollAnchor } from '@/lib/list-interaction/virtualized-scrolling/useVirtualizedScrollAnchor'
import {
  readCombinedDiffViewMemory,
  type CombinedDiffViewSuccession
} from './combined-diff-view-cache'

/** What a mounting viewer takes from its remembered view; holds no file bodies. */
export type CombinedDiffViewSeed = {
  scrollTop: number
  scrollAnchor: VirtualizedScrollAnchor
}

/** Previews inheritance before render; the restore hook's claim moves it only after virtualizer seeding. */
export function readCombinedDiffViewSeed(
  viewStateKey: string,
  worktreeId: string,
  succession?: CombinedDiffViewSuccession
): CombinedDiffViewSeed {
  const memory = readCombinedDiffViewMemory(
    viewStateKey,
    succession ? { worktreeId, succession } : undefined
  )
  return {
    scrollTop: memory?.scrollTop ?? 0,
    scrollAnchor: memory?.scrollAnchor ?? null
  }
}
