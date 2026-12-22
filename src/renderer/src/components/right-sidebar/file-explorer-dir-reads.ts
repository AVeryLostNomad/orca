import { useAppStore } from '@/store/index'
import { joinPath } from '@/lib/path'
import { getConnectionId } from '@/lib/workspace/ownership/connection-context'
import { readUserOpenedDirectory } from '@/lib/files/access/user-opened-local-path'
import {
  readRuntimeDirectoryPage,
  runtimeDirectoryPagesSupported
} from '@/runtime/files/reads/runtime-directory-page-client'
import { getRuntimeGitIgnoredPaths } from '@/runtime/source-control/git/runtime-git-status-client'
import type { DirEntry } from '../../../../shared/file-listing/directory-entry'
import {
  FILE_READ_DIR_MAX_PAGE_ENTRIES,
  isDirListingTooLargeForRemoteError,
  type DirEntryCursor
} from '../../../../shared/file-listing/file-dir-page'
import { mapSettledWithConcurrency } from '../../../../shared/concurrency/map-with-concurrency'
import { isPathOutsideAllowedDirectoriesError } from '../../../../shared/file-access/local-file-access'
import {
  canFollowFolderLink,
  getFileExplorerFolderLinks,
  recordFolderLinkListing,
  type FileExplorerFolderLinks
} from './file-explorer-folder-links'
import { getFileExplorerOperationRoute } from './file-explorer/navigation/file-explorer-operation-owner'
import type { FileExplorerOperationOwner } from './file-explorer/tree/file-explorer-types'
import { fileExplorerRefreshConcurrency } from './file-explorer/watching/file-explorer-refresh-concurrency'
import { getWorktreeGitOwnerTarget } from './source-control/sync/worktree-git-owner-target'

const FOLLOW_LINK = { followProjectFolderLink: true } as const

export type FileExplorerDirRead = {
  entries: DirEntry[]
  /** Present while the host holds entries after these; the next page starts after it. */
  more?: DirEntryCursor
}

export type FileExplorerDirReadOptions = {
  /** Only for a user act: it may start a stopped WSL distro. */
  wakeWslDistro?: boolean
  /** Entries already shown per folder listed in pages, so a refresh does not shrink the tree. */
  pagedEntryCounts?: ReadonlyMap<string, number>
}

export type FileExplorerDirReader = {
  owner: FileExplorerOperationOwner
  read: (relativeDir: string, options?: FileExplorerDirReadOptions) => Promise<FileExplorerDirRead>
  /** Entries after `after` of a folder too big for one remote reply. */
  readMore: (relativeDir: string, after: DirEntryCursor) => Promise<FileExplorerDirRead>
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
  const followSymlinks = useAppStore.getState().settings?.followSymlinkedDirectories
    ? { followSymlinks: true }
    : {}
  const absoluteDir = (relativeDir: string): string =>
    relativeDir ? joinPath(worktreePath, relativeDir) : worktreePath
  const readPages = async (
    relativeDir: string,
    start: DirEntryCursor | undefined,
    wanted: number,
    readOptions: { followSymlinks?: boolean; wakeWslDistro?: boolean }
  ): Promise<FileExplorerDirRead> => {
    const entries: DirEntry[] = []
    let after = start
    let hasMore: boolean
    do {
      const page = await readRuntimeDirectoryPage(
        context,
        absoluteDir(relativeDir),
        { ...(after ? { after } : {}), limit: FILE_READ_DIR_MAX_PAGE_ENTRIES },
        readOptions
      )
      for (const entry of page.entries) {
        entries.push(entry)
      }
      const last = page.entries.at(-1)
      hasMore = page.hasMore && last !== undefined
      after = last ? { name: last.name, isDirectory: last.isDirectory } : after
    } while (hasMore && entries.length < wanted)
    return {
      entries: recordFolderLinkListing(links, relativeDir, entries, false),
      ...(hasMore && after ? { more: after } : {})
    }
  }
  const read = async (
    relativeDir: string,
    { wakeWslDistro, pagedEntryCounts }: FileExplorerDirReadOptions = {}
  ): Promise<FileExplorerDirRead> => {
    const readOptions = { ...followSymlinks, ...(wakeWslDistro ? { wakeWslDistro } : {}) }
    const shownPaged = pagedEntryCounts?.get(relativeDir)
    if (shownPaged === undefined) {
      try {
        const { entries, escapesWorktree } = await readUserOpenedDirectory(
          context,
          absoluteDir(relativeDir),
          {
            ...readOptions,
            ...(canFollowFolderLink(links, relativeDir) ? FOLLOW_LINK : {})
          }
        )
        return { entries: recordFolderLinkListing(links, relativeDir, entries, escapesWorktree) }
      } catch (error) {
        if (
          !isDirListingTooLargeForRemoteError(error) ||
          !runtimeDirectoryPagesSupported(context, absoluteDir(relativeDir))
        ) {
          throw error
        }
      }
    }
    return readPages(relativeDir, undefined, shownPaged ?? 0, readOptions)
  }
  return {
    owner,
    read,
    readMore: (relativeDir, after) => readPages(relativeDir, after, 0, followSymlinks),
    links
  }
}

/**
 * Read dirs in parallel; failures are reported per dir so one unreadable folder can't sink a refresh.
 * A folder refused as outside is re-read once a listing from the same wave reveals it as a folder link.
 */
export async function readFileExplorerDirs(
  { owner, read, links }: FileExplorerDirReader,
  dirs: readonly string[],
  options?: FileExplorerDirReadOptions
): Promise<{
  listings: Map<string, DirEntry[]>
  /** Folders listed only in part, and where their next page starts. */
  partialDirs: Map<string, DirEntryCursor>
  failures: Map<string, unknown>
}> {
  const listings = new Map<string, DirEntry[]>()
  const partialDirs = new Map<string, DirEntryCursor>()
  const failures = new Map<string, unknown>()
  const retried = new Set<string>()
  let wave: readonly string[] = dirs
  while (wave.length > 0) {
    const settled = await mapSettledWithConcurrency(
      wave,
      fileExplorerRefreshConcurrency(owner),
      (dir) => read(dir, options)
    )
    settled.forEach((result, index) => {
      const dir = wave[index]
      if (result.status === 'fulfilled') {
        failures.delete(dir)
        listings.set(dir, result.value.entries)
        if (result.value.more) {
          partialDirs.set(dir, result.value.more)
        }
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
  return { listings, partialDirs, failures }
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
