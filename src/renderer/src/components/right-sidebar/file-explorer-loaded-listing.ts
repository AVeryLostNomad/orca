import type { DirEntry } from '../../../../shared/file-listing/directory-entry'
import { shouldIncludeFileExplorerEntry } from './file-explorer/tree/file-explorer-entries'
import { buildIgnoredSet } from '../../../../shared/git/status/git-path-decoration'
import { mergeDirListing } from './file-explorer-dir-listing-merge'
import { getParentRelativeDir, scopeMutationsToLoadedDirs } from './file-explorer-loaded-dir-scope'
import {
  applyTreeFileListMutations,
  type FileExplorerTreeFileMutation
} from './file-explorer-tree-watch-mutations'

/**
 * The explorer lists one directory at a time. The flat cache holds the direct
 * children of every loaded directory (worktree-relative, directories with a
 * trailing slash); an unloaded directory appears only as its own `dir/` entry.
 * '' is the worktree root.
 */
export type LoadedListing = {
  files: string[]
  loadedDirs: ReadonlySet<string>
}

export function dirEntriesToKnownPaths(dirRel: string, entries: readonly DirEntry[]): string[] {
  const prefix = dirRel ? `${dirRel}/` : ''
  const paths: string[] = []
  for (const entry of entries) {
    if (shouldIncludeFileExplorerEntry(entry)) {
      paths.push(entry.isDirectory ? `${prefix}${entry.name}/` : `${prefix}${entry.name}`)
    }
  }
  return paths
}

function isSameOrDescendant(path: string, dir: string): boolean {
  return path === dir || path.startsWith(`${dir}/`)
}

export function withoutLoadedDirsUnder(
  loadedDirs: ReadonlySet<string>,
  dirs: readonly string[]
): Set<string> {
  const next = new Set<string>()
  for (const loaded of loadedDirs) {
    if (!dirs.some((dir) => isSameOrDescendant(loaded, dir))) {
      next.add(loaded)
    }
  }
  return next
}

/** Keep the loaded-dir set in step with mutations that delete, replace or move directories. */
export function applyMutationsToLoadedDirs(
  loadedDirs: ReadonlySet<string>,
  mutations: readonly FileExplorerTreeFileMutation[]
): Set<string> {
  let next = new Set(loadedDirs)
  for (const mutation of mutations) {
    if (mutation.kind === 'delete' || (mutation.kind === 'create' && !mutation.isDirectory)) {
      next = withoutLoadedDirsUnder(next, [mutation.relativePath])
    } else if (mutation.kind === 'rename') {
      const moved = [...next].filter((dir) => isSameOrDescendant(dir, mutation.fromRelativePath))
      next = withoutLoadedDirsUnder(next, [mutation.fromRelativePath, mutation.toRelativePath])
      if (mutation.isDirectory) {
        for (const dir of moved) {
          next.add(`${mutation.toRelativePath}${dir.slice(mutation.fromRelativePath.length)}`)
        }
      }
    }
  }
  return next
}

/** Build the cache from a refresh's directory reads, attaching only dirs reachable from the root. */
export function assembleLoadedListing(listings: ReadonlyMap<string, readonly DirEntry[]>): {
  files: string[]
  loadedDirs: Set<string>
} {
  const files: string[] = []
  const loadedDirs = new Set<string>()
  const queue = ['']
  for (let index = 0; index < queue.length; index += 1) {
    const dirRel = queue[index]
    const entries = listings.get(dirRel)
    if (!entries) {
      continue
    }
    loadedDirs.add(dirRel)
    for (const path of dirEntriesToKnownPaths(dirRel, entries)) {
      files.push(path)
      if (path.endsWith('/') && listings.has(path.slice(0, -1))) {
        queue.push(path.slice(0, -1))
      }
    }
  }
  return { files, loadedDirs }
}

/** A scoped tree shows its root's contents unexpanded, so the root and its ancestors count as expanded. */
export function withScopeRootExpanded(
  expandedDirs: ReadonlySet<string>,
  scopePrefix: string
): ReadonlySet<string> {
  if (!scopePrefix) {
    return expandedDirs
  }
  const next = new Set(expandedDirs)
  for (let dir = scopePrefix; dir; dir = getParentRelativeDir(dir)) {
    next.add(dir)
  }
  return next
}

/** Stored expanded dirs whose every ancestor is also expanded, shallowest first. */
export function selectExpandedDirChain(expandedDirs: ReadonlySet<string>): string[] {
  const chain: string[] = []
  for (const dir of expandedDirs) {
    let parent = getParentRelativeDir(dir)
    let reachable = true
    while (parent) {
      if (!expandedDirs.has(parent)) {
        reachable = false
        break
      }
      parent = getParentRelativeDir(parent)
    }
    if (reachable) {
      chain.push(dir)
    }
  }
  return chain.sort((left, right) => left.split('/').length - right.split('/').length)
}

/** Watcher/local mutations applied to the cache, scoped first so unloaded subtrees stay unloaded. */
export function applyMutationsToLoadedListing(
  listing: LoadedListing,
  mutations: readonly FileExplorerTreeFileMutation[]
): LoadedListing & { scoped: FileExplorerTreeFileMutation[] } {
  const scoped = scopeMutationsToLoadedDirs(mutations, (dir) => listing.loadedDirs.has(dir))
  if (scoped.length === 0) {
    return { ...listing, scoped }
  }
  return {
    files: applyTreeFileListMutations(listing.files, scoped),
    loadedDirs: applyMutationsToLoadedDirs(listing.loadedDirs, scoped),
    scoped
  }
}

/** Add a further page's entries after the ones already listed; rows a watcher already added stay once. */
export function appendDirPageToLoadedListing(
  listing: LoadedListing,
  dirRel: string,
  entries: readonly DirEntry[]
): { listing: LoadedListing; mutations: FileExplorerTreeFileMutation[] } {
  const known = new Set(listing.files)
  const added = dirEntriesToKnownPaths(dirRel, entries).filter(
    // A row can flip kind between pages; the one already shown wins until the next refresh.
    (path) => !known.has(path) && !known.has(path.endsWith('/') ? path.slice(0, -1) : `${path}/`)
  )
  return {
    listing: { files: listing.files.concat(added), loadedDirs: listing.loadedDirs },
    mutations: added.map((path) => ({
      kind: 'create',
      relativePath: path.endsWith('/') ? path.slice(0, -1) : path,
      isDirectory: path.endsWith('/')
    }))
  }
}

/** How many direct children of each folder in `dirs` the cache holds. */
export function countDirectChildren(
  files: readonly string[],
  dirs: Iterable<string>
): Map<string, number> {
  const counts = new Map<string, number>()
  for (const dir of dirs) {
    counts.set(dir, 0)
  }
  if (counts.size > 0) {
    for (const file of files) {
      const parent = getParentRelativeDir(file.endsWith('/') ? file.slice(0, -1) : file)
      const count = counts.get(parent)
      if (count !== undefined) {
        counts.set(parent, count + 1)
      }
    }
  }
  return counts
}

/** Fold one directory read into the cache; returns null when the directory's own row is gone. */
export function applyDirReadToLoadedListing(
  listing: LoadedListing,
  dirRel: string,
  entries: readonly DirEntry[]
): (LoadedListing & { mutations: FileExplorerTreeFileMutation[]; childPaths: string[] }) | null {
  // Why: the cache only holds children of loaded dirs, so the row implies a loaded parent.
  if (dirRel !== '' && !listing.files.includes(`${dirRel}/`)) {
    return null
  }
  const childPaths = dirEntriesToKnownPaths(dirRel, entries)
  const merge = mergeDirListing(listing.files, dirRel, childPaths)
  const loadedDirs =
    merge.removedDirs.length > 0
      ? withoutLoadedDirsUnder(listing.loadedDirs, merge.removedDirs)
      : new Set(listing.loadedDirs)
  loadedDirs.add(dirRel)
  return { files: merge.files, loadedDirs, mutations: merge.mutations, childPaths }
}

export type WaveReplayEntry =
  | { kind: 'mutations'; mutations: readonly FileExplorerTreeFileMutation[] }
  | { kind: 'dir'; dirRel: string; entries: readonly DirEntry[] }

export function replayWaveEntry(listing: LoadedListing, entry: WaveReplayEntry): LoadedListing {
  if (entry.kind === 'mutations') {
    const { files, loadedDirs } = applyMutationsToLoadedListing(listing, entry.mutations)
    return { files, loadedDirs }
  }
  const applied = applyDirReadToLoadedListing(listing, entry.dirRel, entry.entries)
  return applied ? { files: applied.files, loadedDirs: applied.loadedDirs } : listing
}

function byDepth(left: string, right: string): number {
  return left.split('/').length - right.split('/').length
}

/** Fold several reads shallowest-first so a child lands after its parent's row exists. */
export function applyDirReadsToLoadedListing(
  listing: LoadedListing,
  listings: ReadonlyMap<string, readonly DirEntry[]>
): {
  listing: LoadedListing
  mutations: FileExplorerTreeFileMutation[]
  replayEntries: WaveReplayEntry[]
  unattachedDirs: string[]
} {
  let next = listing
  const mutations: FileExplorerTreeFileMutation[] = []
  const replayEntries: WaveReplayEntry[] = []
  const unattachedDirs: string[] = []
  for (const dirRel of [...listings.keys()].sort(byDepth)) {
    const entries = listings.get(dirRel) ?? []
    const applied = applyDirReadToLoadedListing(next, dirRel, entries)
    if (!applied) {
      unattachedDirs.push(dirRel)
      continue
    }
    next = { files: applied.files, loadedDirs: applied.loadedDirs }
    mutations.push(...applied.mutations)
    replayEntries.push({ kind: 'dir', dirRel, entries })
  }
  return { listing: next, mutations, replayEntries, unattachedDirs }
}

/** Expanded folders to list now; a child waits until its parent is loaded or listed alongside it. */
export function selectDirsToAutoLoad(
  expandedDirs: ReadonlySet<string>,
  loadedDirs: ReadonlySet<string>,
  isBlocked: (relativeDir: string) => boolean
): string[] {
  const candidates = selectExpandedDirChain(expandedDirs).filter(
    (dir) => !loadedDirs.has(dir) && !isBlocked(dir)
  )
  const candidateSet = new Set(candidates)
  return candidates.filter((dir) => {
    const parent = getParentRelativeDir(dir)
    return loadedDirs.has(parent) || candidateSet.has(parent)
  })
}

/** Replace the answers for `checkedPaths` in a relative ignored set (folder rows lose their slash). */
export function mergeIgnoredPaths(
  current: ReadonlySet<string>,
  checkedPaths: readonly string[],
  ignoredPaths: readonly string[]
): Set<string> {
  const next = new Set(current)
  for (const path of checkedPaths) {
    next.delete(path.endsWith('/') ? path.slice(0, -1) : path)
  }
  for (const path of buildIgnoredSet(ignoredPaths)) {
    next.add(path)
  }
  return next
}
