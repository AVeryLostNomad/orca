import { FileTree } from '@pierre/trees'
import type { FileTreeDropResult, FileTreeRenameEvent, FileTreeRenamingItem } from '@pierre/trees'
import { toast } from 'sonner'
import { FILE_EXPLORER_TREE_UNSAFE_CSS } from './file-explorer-tree-theme'
import type { FileExplorerDirStatus } from './use-file-explorer-dir-status'

/** Matches the old drag-expand delay for hover-open during internal drags. */
const FILE_TREE_OPEN_ON_DROP_DELAY_MS = 500

type FileExplorerTreeOptions = {
  /** Show a chain of single-child folders as one row. */
  compactFolders: boolean
  /** Load failure or slow read shown on a folder row; read on every row render. */
  getDirStatus: (treePath: string) => FileExplorerDirStatus | null
  onSelectionChange: (paths: readonly string[]) => void
  canRename: (item: FileTreeRenamingItem) => boolean
  onRename: (event: FileTreeRenameEvent) => void
  canDrag: (paths: readonly string[]) => boolean
  canDrop: (paths: readonly string[], directoryPath: string | null) => boolean
  onDropComplete: (event: FileTreeDropResult) => void
}

/** The explorer's @pierre/trees model, configured for Orca's own search and menus. */
export function createFileExplorerTree(callbacks: FileExplorerTreeOptions): FileTree {
  const created = new FileTree({
    paths: [],
    initialExpansion: 'closed',
    flattenEmptyDirectories: callbacks.compactFolders,
    stickyFolders: false,
    // Why: Orca's combined file and text search covers the tree instead.
    search: false,
    renderRowDecoration: ({ item }) => {
      const status = item.kind === 'directory' ? callbacks.getDirStatus(item.path) : null
      if (!status) {
        return null
      }
      return status.kind === 'loading'
        ? { text: '…' }
        : {
            text: '!',
            title: status.message,
            parts: [{ text: '!', color: 'var(--destructive)' }]
          }
    },
    onSelectionChange: callbacks.onSelectionChange,
    renaming: {
      canRename: callbacks.canRename,
      onRename: callbacks.onRename,
      onError: (error) => toast.error(error)
    },
    dragAndDrop: {
      canDrag: callbacks.canDrag,
      canDrop: ({ draggedPaths, target }) => callbacks.canDrop(draggedPaths, target.directoryPath),
      onDropComplete: callbacks.onDropComplete,
      onDropError: (error) => toast.error(error),
      openOnDropDelay: FILE_TREE_OPEN_ON_DROP_DELAY_MS
    },
    composition: {
      contextMenu: {
        enabled: true,
        triggerMode: 'both',
        // Why: right-clicking outside the current multi-selection retargets
        // it, mirroring the old explorer's context-menu selection rules.
        onOpen: (item) => {
          if (!created.getSelectedPaths().includes(item.path)) {
            for (const selected of created.getSelectedPaths()) {
              created.getItem(selected)?.deselect()
            }
            created.getItem(item.path)?.select()
          }
        }
      }
    },
    unsafeCSS: FILE_EXPLORER_TREE_UNSAFE_CSS
  })
  return created
}
