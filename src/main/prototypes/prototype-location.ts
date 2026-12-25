import { mkdir, readdir, readFile, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Store } from '../persistence/loading-store/store'
import type { Repo } from '../../shared/repository/repo-types'
import { getRepoRoutingConnectionId } from '../../shared/execution-host/execution-host'
import {
  isPathInsideOrEqual,
  normalizeRuntimePathForComparison
} from '../../shared/file-access/cross-platform-path'
import { writeFileAtomically } from '../filesystem/atomic-file-publication'

const PROTOTYPE_DIR_PREFIX = 'prototype-'
const PROTOTYPE_DIR_PATTERN = /^prototype-(\d{1,9})$/i
// Why: kept beside the folders so every Orca profile sharing this root shares one count.
const LAST_NUMBER_FILE = '.last-prototype-number'

export function getPrototypesRoot(): string {
  return join(homedir(), 'orca', 'prototypes')
}

/** True only for a strict child of the prototypes root, after resolving symlinks. */
export async function isInsidePrototypesRoot(candidatePath: string): Promise<boolean> {
  try {
    const root = await realpath(getPrototypesRoot())
    const resolved = await realpath(candidatePath)
    return (
      isPathInsideOrEqual(root, resolved) &&
      normalizeRuntimePathForComparison(root) !== normalizeRuntimePathForComparison(resolved)
    )
  } catch {
    return false
  }
}

export function isRegisteredRepoPath(store: Store, path: string): boolean {
  const key = normalizeRuntimePathForComparison(path)
  return store
    .getRepos()
    .some(
      (repo) =>
        !getRepoRoutingConnectionId(repo) && normalizeRuntimePathForComparison(repo.path) === key
    )
}

export function findLocalPrototypeRepo(store: Store, repoId: string): Repo | null {
  return (
    store
      .getRepos()
      .find(
        (repo) =>
          repo.id === repoId && repo.isPrototype === true && !getRepoRoutingConnectionId(repo)
      ) ?? null
  )
}

async function readLastPrototypeNumber(root: string): Promise<number> {
  try {
    const value = Number((await readFile(join(root, LAST_NUMBER_FILE), 'utf8')).trim())
    return Number.isSafeInteger(value) && value > 0 ? value : 0
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return 0
    }
    throw error
  }
}

/** Creates the root and claims the next `prototype-N`; numbers are never reused, even after deletion. */
export async function allocatePrototypeSlot(
  store: Store
): Promise<{ path: string; displayName: string }> {
  const root = getPrototypesRoot()
  await mkdir(root, { recursive: true })
  let last = await readLastPrototypeNumber(root)
  for (const entry of await readdir(root)) {
    last = Math.max(last, Number(PROTOTYPE_DIR_PATTERN.exec(entry)?.[1] ?? 0))
  }
  for (let index = last + 1; ; index++) {
    const path = join(root, `${PROTOTYPE_DIR_PREFIX}${index}`)
    if (!isRegisteredRepoPath(store, path)) {
      writeFileAtomically(join(root, LAST_NUMBER_FILE), `${index}\n`)
      return { path, displayName: `Prototype ${index}` }
    }
  }
}
