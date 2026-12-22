import type { EditorGet, EditorSet } from '../types/editor-set-get'
import type { EditorSlice } from '../types/editor-slice'
import { ownsGlobalSelection } from '../../../workspaces/selection/global-selection-owner'

export function createOpenFileState(
  set: EditorSet,
  _get: EditorGet
): Pick<
  EditorSlice,
  | 'openFiles'
  | 'activeFileId'
  | 'activeFileIdByWorktree'
  | 'activeTabTypeByWorktree'
  | 'activeTabType'
  | 'recentlyClosedEditorTabsByWorktree'
  | 'setActiveTabType'
> {
  return {
    openFiles: [],
    activeFileId: null,
    activeFileIdByWorktree: {},
    activeTabTypeByWorktree: {},
    activeTabType: 'terminal',
    recentlyClosedEditorTabsByWorktree: {},
    // Require explicit worktree so background/floating actions cannot retype main-window selection.
    setActiveTabType: (type, worktreeId) =>
      set((s) => {
        const setsGlobal = ownsGlobalSelection(s, worktreeId) && s.activeTabType !== type
        const setsWorktree = Boolean(
          worktreeId &&
          !(
            Object.hasOwn(s.activeTabTypeByWorktree, worktreeId) &&
            s.activeTabTypeByWorktree[worktreeId] === type
          )
        )
        // Unchanged selection publishes nothing; every publication wakes every store subscriber.
        if (!setsGlobal && !setsWorktree) {
          return s
        }
        return {
          ...(setsGlobal ? { activeTabType: type } : {}),
          ...(setsWorktree && worktreeId
            ? { activeTabTypeByWorktree: { ...s.activeTabTypeByWorktree, [worktreeId]: type } }
            : {})
        }
      })
  }
}
