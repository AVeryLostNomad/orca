import { useEffect } from 'react'
import { CREATE_WORKTREE_ITEM_ID } from '@/lib/workspace/search/worktrees/worktree-palette-create-action'
import { CREATE_WORKSPACE_QUICK_ACTION_ITEM_ID } from '../worktree-jump-palette-model'

/** Prefetches the composer's base while a create-workspace row is highlighted. */
export function useHighlightedCreateWorkspacePrefetch(
  commandSelectedItemId: string,
  prefetchCreateWorkspaceBaseForComposer: () => void,
  visible: boolean
): void {
  useEffect(() => {
    const isCreateWorkspaceHighlighted =
      commandSelectedItemId === CREATE_WORKTREE_ITEM_ID ||
      commandSelectedItemId === CREATE_WORKSPACE_QUICK_ACTION_ITEM_ID
    if (!visible || !isCreateWorkspaceHighlighted) {
      return
    }
    prefetchCreateWorkspaceBaseForComposer()
  }, [commandSelectedItemId, prefetchCreateWorkspaceBaseForComposer, visible])
}
