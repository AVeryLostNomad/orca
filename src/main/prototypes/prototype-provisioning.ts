import { mkdir, rm } from 'node:fs/promises'
import type { Store } from '../persistence/loading-store/store'
import type { Repo } from '../../shared/repository/repo-types'
import { initializeCreatedGitRepo } from '../runtime/repositories/repository-git-init'
import { resolveGithubAuthorIdentity } from '../github/github-author-identity'
import { addLocalRepoFromPath } from '../ipc/repos/local-repo-registration'
import { allocatePrototypeSlot } from './prototype-location'

export async function createPrototype(store: Store): Promise<{ repo: Repo } | { error: string }> {
  let slot: { path: string; displayName: string }
  try {
    slot = await allocatePrototypeSlot(store)
    await mkdir(slot.path, { recursive: false })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return { error: `Failed to create prototype folder: ${message}` }
  }

  let initFailure = await initializeCreatedGitRepo(slot.path, false)
  if (initFailure?.errorCode === 'gitIdentityMissing') {
    // Why: prototypes are one-click, so borrow the signed-in gh identity instead of failing on a bare git config.
    const identity = await resolveGithubAuthorIdentity().catch(() => null)
    if (identity) {
      initFailure = await initializeCreatedGitRepo(slot.path, false, identity)
    }
  }
  if (initFailure) {
    await rm(slot.path, { recursive: true, force: true }).catch(() => {})
    return initFailure
  }

  const result = await addLocalRepoFromPath(store, slot.path, 'git', slot.displayName, {
    newRecordFields: { isPrototype: true }
  })
  return 'error' in result ? result : { repo: result.repo }
}
