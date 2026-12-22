import type { CombinedDiffViewMemory } from './combined-diff-view-cache'

/** The diff a tab-scoped key shows and the tab it belongs to. */
export type CombinedDiffViewSuccessionTag = {
  contentKey: string
  scopeId: string
}

/** Lets a fresh tab inherit the view its closed predecessor left for the same diff. */
export type CombinedDiffViewSuccession = CombinedDiffViewSuccessionTag & {
  isScopeOpen: (scopeId: string) => boolean
}

// Inactive open tabs unmount too. Only a closed tab of this exact diff can pass on its view.
export function inheritClosedDiffView(
  views: Map<string, CombinedDiffViewMemory>,
  worktreeId: string,
  succession: CombinedDiffViewSuccession,
  isMounted: (viewKey: string) => boolean,
  mode: 'preview' | 'claim'
): CombinedDiffViewMemory | undefined {
  const closed: [string, CombinedDiffViewMemory][] = []
  for (const [key, memory] of views) {
    if (
      memory.worktreeId === worktreeId &&
      memory.succession?.contentKey === succession.contentKey &&
      !succession.isScopeOpen(memory.succession.scopeId) &&
      !isMounted(key)
    ) {
      closed.push([key, memory])
    }
  }
  if (mode === 'claim') {
    for (const [key] of closed) {
      views.delete(key)
    }
  }
  return closed.at(-1)?.[1]
}
