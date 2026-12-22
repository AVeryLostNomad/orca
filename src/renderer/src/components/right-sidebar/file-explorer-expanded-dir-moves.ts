import { useAppStore } from '@/store/index'
import { rebasePathInsideRoot } from '../../../../shared/file-access/cross-platform-path'
import { treePathToAbsolute } from './file-explorer-tree-relative-paths'
import type { FileExplorerTreeFileMutation } from './file-explorer-tree-watch-mutations'

/** Expanded folders follow a renamed folder and are forgotten with a deleted one, so no refresh re-reads a path that is gone. */
export function moveStoredExpandedDirs(
  worktreeId: string,
  worktreePath: string,
  mutations: readonly FileExplorerTreeFileMutation[]
): void {
  const state = useAppStore.getState()
  const stored = state.expandedDirs[worktreeId]
  if (!stored?.size) {
    return
  }
  let next = [...stored]
  for (const mutation of mutations) {
    if (mutation.kind === 'create' || !mutation.isDirectory) {
      continue
    }
    const from = treePathToAbsolute(
      worktreePath,
      mutation.kind === 'rename' ? mutation.fromRelativePath : mutation.relativePath
    )
    const to =
      mutation.kind === 'rename' ? treePathToAbsolute(worktreePath, mutation.toRelativePath) : null
    next = next.flatMap((dir) => {
      const rebased = rebasePathInsideRoot(dir, from, to ?? from)
      return rebased === null ? [dir] : to === null ? [] : [rebased]
    })
  }
  state.setExpandedDirs(worktreeId, new Set(next))
}
