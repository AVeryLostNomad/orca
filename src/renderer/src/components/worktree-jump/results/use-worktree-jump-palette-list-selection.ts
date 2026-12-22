import { useEffect, useMemo } from 'react'
import { buildPaletteListEntryRenderKeys } from '@/components/cmd-j/palette-list-entry-render-keys'
import { getWorktreePaletteSelectionItemIds } from '@/lib/workspace/search/worktrees/worktree-palette-create-action'
import type { WorktreeJumpPaletteLocalState } from '../state/use-worktree-jump-palette-local-state'
import type { PaletteItem, PaletteListEntry } from '../worktree-jump-palette-model'

/** Which list entries can be selected, and the one selected until the user moves. */
export function useWorktreeJumpPaletteListSelection({
  listEntries,
  defaultSelectionStart,
  autoSelectedItemIdRef
}: Pick<WorktreeJumpPaletteLocalState, 'autoSelectedItemIdRef'> & {
  listEntries: PaletteListEntry[]
  /** Rows above this index lead the list without taking the default selection. */
  defaultSelectionStart: number
}) {
  const selectableItems = useMemo<PaletteItem[]>(
    () =>
      listEntries.filter(
        (entry): entry is PaletteItem =>
          entry.type !== 'section-header' &&
          entry.type !== 'hint' &&
          entry.type !== 'create-worktree' &&
          entry.type !== 'file' &&
          entry.type !== 'quick-ai'
      ),
    [listEntries]
  )
  const listEntryRenderKeys = useMemo(
    () => buildPaletteListEntryRenderKeys(listEntries.map((entry) => entry.id)),
    [listEntries]
  )
  const selectionItemIds = useMemo(
    () => getWorktreePaletteSelectionItemIds(listEntries, listEntryRenderKeys),
    [listEntries, listEntryRenderKeys]
  )
  // null keeps the shared rule: first row, never an unasked Create.
  const defaultSelectionItemId = useMemo(
    () =>
      defaultSelectionStart > 0
        ? (getWorktreePaletteSelectionItemIds(
            listEntries.slice(defaultSelectionStart),
            listEntryRenderKeys.slice(defaultSelectionStart)
          )[0] ?? null)
        : null,
    [defaultSelectionStart, listEntries, listEntryRenderKeys]
  )
  useEffect(() => {
    autoSelectedItemIdRef.current = defaultSelectionItemId ?? selectionItemIds[0] ?? null
  }, [autoSelectedItemIdRef, defaultSelectionItemId, selectionItemIds])

  return { listEntryRenderKeys, selectableItems, selectionItemIds, defaultSelectionItemId }
}
