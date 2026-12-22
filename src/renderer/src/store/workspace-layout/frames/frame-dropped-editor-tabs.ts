import { isEditorTabContentType } from '../../slices/editor/tabs/editor-tab-content-type'
import type { AppState } from '../../types'
import { shownOutside } from './frame-records-shown-outside'

type TabState = Pick<AppState, 'unifiedTabsByWorktree'>

/** Editor tabs of `keys` that `built` no longer draws and no other workspace shows. */
export function droppedEditorTabIds(
  state: TabState,
  built: TabState,
  keys: readonly string[]
): string[] {
  const editorTabElsewhere = shownOutside(state.unifiedTabsByWorktree, keys)
  return keys.flatMap((key) => {
    const drawn = new Set((built.unifiedTabsByWorktree[key] ?? []).map((tab) => tab.id))
    return (state.unifiedTabsByWorktree[key] ?? []).flatMap((tab) =>
      isEditorTabContentType(tab.contentType) && !drawn.has(tab.id) && !editorTabElsewhere(tab.id)
        ? [tab.id]
        : []
    )
  })
}
