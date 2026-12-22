import type { Store } from '../../persistence/loading-store/store'
import { worktreeRemovalLifetime } from './worktree-removal-lifetime'

/** Deletes old worktree trash left across crashes, in the background; stops when the host closes. */
export function sweepLeftoverWorktreeTrash(store: Store): void {
  void import('./worktree-trash')
    .then(async ({ collectWorktreeTrashSweepRoots, sweepStaleWorktreeTrash }) =>
      sweepStaleWorktreeTrash(
        await collectWorktreeTrashSweepRoots(store.getRepos(), store.getSettings(), {
          signal: worktreeRemovalLifetime.signal
        }),
        { signal: worktreeRemovalLifetime.signal }
      )
    )
    .catch((error) => {
      console.warn('[worktrees] Failed to sweep leftover worktree directories:', error)
    })
}
