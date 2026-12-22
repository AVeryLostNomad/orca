import { useAppStore } from '@/store/index'
import { getFileExplorerOperationOwner } from '../navigation/file-explorer-operation-owner'

// Bounds what Files keeps for workspaces it is not showing: the few most recent, listings only.
const MAX_WORKTREE_SNAPSHOTS = 4

export type FileExplorerWorktreeSnapshots<T> = {
  keep: (key: string, value: T) => void
  peek: (key: string) => T | undefined
  take: (key: string) => T | undefined
}

/** Outlives the Files panel so a return paints the last answer while the panel revalidates it. */
export function createFileExplorerWorktreeSnapshots<T>(): FileExplorerWorktreeSnapshots<T> {
  const snapshots = new Map<string, T>()
  return {
    keep: (key, value) => {
      snapshots.delete(key)
      snapshots.set(key, value)
      for (const oldest of snapshots.keys()) {
        if (snapshots.size <= MAX_WORKTREE_SNAPSHOTS) {
          break
        }
        snapshots.delete(oldest)
      }
    },
    peek: (key) => snapshots.get(key),
    take: (key) => {
      const value = snapshots.get(key)
      snapshots.delete(key)
      return value
    }
  }
}

// The operation owner keeps folder twins on different hosts apart, as FileExplorer's own key does.
export function fileExplorerWorktreeSnapshotKey(
  worktreeId: string | null | undefined,
  worktreePath: string
): string {
  return JSON.stringify([
    worktreeId ?? null,
    worktreePath,
    getFileExplorerOperationOwner(worktreeId)
  ])
}

/** Adds the folder-link policy: folders listed under the other setting are not reused. */
export function fileExplorerListingSnapshotKey(worktreeId: string, worktreePath: string): string {
  const followSymlinks = useAppStore.getState().settings?.followSymlinkedDirectories ?? false
  return JSON.stringify([fileExplorerWorktreeSnapshotKey(worktreeId, worktreePath), followSymlinks])
}
