import type { FileTree } from '@pierre/trees'

/** Narrow model surface the explorer hooks depend on, so tests can mock it. */
export type FileTreeModelLike = Pick<
  FileTree,
  | 'getItem'
  | 'getVisibleCount'
  | 'getVisibleRows'
  | 'getSelectedPaths'
  | 'getFocusedPath'
  | 'getFocusedIndex'
  | 'subscribe'
  | 'scrollToPath'
  | 'focusPath'
  | 'setGitStatus'
  | 'resetPaths'
  | 'startRenaming'
  | 'add'
  | 'remove'
  | 'move'
  | 'batch'
  | 'getFileTreeContainer'
>
