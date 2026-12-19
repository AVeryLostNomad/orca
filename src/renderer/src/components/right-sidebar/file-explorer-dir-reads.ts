import { joinPath } from '@/lib/path'
import { getConnectionId } from '@/lib/connection-context'
import { readUserOpenedDirectory } from '@/lib/user-opened-local-path'
import { getRuntimeGitIgnoredPaths } from '@/runtime/runtime-git-status-client'
import type { DirEntry } from '../../../../shared/filesystem-entry-types'
import { mapSettledWithConcurrency } from '../../../../shared/map-with-concurrency'
import { isPathOutsideAllowedDirectoriesError } from '../../../../shared/local-file-access'
import {
  canFollowFolderLink,
  getFileExplorerFolderLinks,
  recordFolderLinkListing,
  type FileExplorerFolderLinks
} from './file-explorer-folder-links'
import { getFileExplorerOperationRoute } from './file-explorer-operation-owner'
import type { FileExplorerOperationOwner } from './file-explorer-types'
import { getWorktreeGitOwnerTarget } from './worktree-git-owner-target'

// Why: a refresh re-reads every loaded folder; bound fan-out so SSH/runtime hosts aren't flooded.
const DIR_READ_CONCURRENCY = 8
const FOLLOW_LINK = { followProjectFolderLink: true } as const

export type FileExplorerDirReader = {
  read: (relativeDir: string) => Promise<DirEntry[]>
  /** Filled in by `read`; decides which folders may follow a project folder link. */
  links: FileExplorerFolderLinks
}

export function createFileExplorerDirReader(
  worktreeId: string,
  worktreePath: string,
  owner: FileExplorerOperationOwner
): FileExplorerDirReader | null {
  const route = getFileExplorerOperationRoute(owner)
  if (!route) {
    return null
  }
  const context = {
    target: route.target,
    worktreeId,
    worktreePath,
    connectionId: route.connectionId
  }
  const links = getFileExplorerFolderLinks(worktreeId, worktreePath)
  const read = async (relativeDir: string): Promise<DirEntry[]> => {
    const { entries, escapesWorktree } = await readUserOpenedDirectory(
      context,
      relativeDir ? joinPath(worktreePath, relativeDir) : worktreePath,
      canFollowFolderLink(links, relativeDir) ? FOLLOW_LINK : {}
    )
    return recordFolderLinkListing(links, relativeDir, entries, escapesWorktree)
  }
  return { read, links }
}

/**
 * Read dirs in parallel; failures are reported per dir so one unreadable folder can't sink a refresh.
 * A folder refused as outside is re-read once a listing from the same wave reveals it as a folder link.
 */
export async function readFileExplorerDirs(
  { read, links }: FileExplorerDirReader,
  dirs: readonly string[]
): Promise<{
  listings: Map<string, DirEntry[]>
  failures: Map<string, unknown>
}> {
  const listings = new Map<string, DirEntry[]>()
  const failures = new Map<string, unknown>()
  const retried = new Set<string>()
  let wave: readonly string[] = dirs
  while (wave.length > 0) {
    const settled = await mapSettledWithConcurrency(wave, DIR_READ_CONCURRENCY, read)
    settled.forEach((result, index) => {
      const dir = wave[index]
      if (result.status === 'fulfilled') {
        failures.delete(dir)
        listings.set(dir, result.value)
      } else {
        failures.set(dir, result.reason)
      }
    })
    // Why: restored expanded links are read alongside the parent that names them.
    wave = [...failures]
      .filter(
        ([dir, error]) =>
          !retried.has(dir) &&
          isPathOutsideAllowedDirectoriesError(error) &&
          canFollowFolderLink(links, dir)
      )
      .map(([dir]) => dir)
    for (const dir of wave) {
      retried.add(dir)
    }
  }
  return { listings, failures }
}

/** Gitignored subset of `relativePaths` (directory rows included); [] when the owner can't answer. */
export async function readFileExplorerIgnoredPaths(
  worktreeId: string,
  worktreePath: string,
  relativePaths: readonly string[]
): Promise<string[]> {
  const target = getWorktreeGitOwnerTarget(worktreeId)
  if (!target || relativePaths.length === 0) {
    return []
  }
  try {
    return await getRuntimeGitIgnoredPaths(
      { target, worktreeId, worktreePath, connectionId: getConnectionId(worktreeId) ?? undefined },
      relativePaths.map((path) => (path.endsWith('/') ? path.slice(0, -1) : path))
    )
  } catch {
    return []
  }
}

/** Split a request into folders already loading (await them) and folders to read now. */
export function partitionDirLoads(
  relativeDirs: readonly string[],
  inFlight: ReadonlyMap<string, Promise<void>>,
  loadedDirs: ReadonlySet<string>
): { waiting: Promise<void>[]; pending: string[] } {
  const waiting: Promise<void>[] = []
  const pending: string[] = []
  for (const dir of new Set(relativeDirs)) {
    const loading = inFlight.get(dir)
    if (loading) {
      waiting.push(loading)
    } else if (!loadedDirs.has(dir)) {
      pending.push(dir)
    }
  }
  return { waiting, pending }
}

export function trackInFlightDirLoad(
  inFlight: Map<string, Promise<void>>,
  dirs: readonly string[],
  load: Promise<void>
): void {
  for (const dir of dirs) {
    inFlight.set(dir, load)
  }
  void load.then(() => {
    for (const dir of dirs) {
      if (inFlight.get(dir) === load) {
        inFlight.delete(dir)
      }
    }
  })
}
