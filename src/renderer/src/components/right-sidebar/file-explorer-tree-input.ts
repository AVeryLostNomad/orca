import type {
  GitStatus as TreeGitStatus,
  GitStatusEntry as TreeGitStatusEntry
} from '@pierre/trees'
import type { GitFileStatus, GitStatusEntry } from '../../../../shared/git/status/git-status-types'
import { normalizeTreeRelativePath } from './file-explorer-tree-relative-paths'
import { isDotfileRelativePath } from './file-explorer/tree/file-explorer-entries'
import { buildStatusMap, isPathIgnored } from '../../../../shared/git/status/git-path-decoration'
import { isHiddenUnityMetaPath } from '@/components/unity/unity-meta-paths'

export type FileExplorerTreeInputFilters = {
  showDotfiles: boolean
  showGitIgnoredFiles: boolean
  ignoredSet: Set<string>
  /** Worktree-relative Unity roots whose `.meta` files stay out of the tree. */
  hiddenUnityMetaRoots: readonly string[]
}

/** Visibility of one worktree-relative path under the explorer's dotfile/gitignore/Unity toggles. */
export function passesFileExplorerTreeFilters(
  relativePath: string,
  filters: FileExplorerTreeInputFilters
): boolean {
  // Why: directory entries carry a trailing slash the filter helpers don't expect.
  const path = relativePath.replace(/\/+$/, '')
  if (!path) {
    return false
  }
  if (!filters.showDotfiles && isDotfileRelativePath(path)) {
    return false
  }
  if (!filters.showGitIgnoredFiles && isPathIgnored(filters.ignoredSet, path)) {
    return false
  }
  if (isHiddenUnityMetaPath(path, filters.hiddenUnityMetaRoots)) {
    return false
  }
  return true
}

/**
 * Filter the worktree's flat file list into @pierre/trees input paths
 * ('/'-separated, worktree-relative), applying the explorer's dotfile and
 * gitignore visibility toggles. Directory entries keep their trailing slash.
 */
export function buildFileExplorerTreeInputPaths(
  relativePaths: readonly string[],
  filters: FileExplorerTreeInputFilters
): string[] {
  const normalizedPaths: string[] = []
  const directoryPaths = new Set<string>()
  for (const rawPath of relativePaths) {
    const path = normalizeTreeRelativePath(rawPath)
    if (!path) {
      continue
    }
    if (rawPath.endsWith('/')) {
      directoryPaths.add(path)
    }
    for (let slashIndex = path.lastIndexOf('/'); slashIndex !== -1;) {
      const ancestor = path.slice(0, slashIndex)
      directoryPaths.add(ancestor)
      slashIndex = ancestor.lastIndexOf('/')
    }
    normalizedPaths.push(path)
  }

  const result: string[] = []
  const seen = new Set<string>()
  for (const path of normalizedPaths) {
    const treePath = directoryPaths.has(path) ? `${path}/` : path
    if (seen.has(treePath) || !passesFileExplorerTreeFilters(treePath, filters)) {
      continue
    }
    seen.add(treePath)
    result.push(treePath)
  }
  return result
}

// Why: the tree library has no 'copied' status; a copy is a new file to the user.
const TREE_STATUS_BY_GIT_STATUS: Record<GitFileStatus, TreeGitStatus> = {
  modified: 'modified',
  added: 'added',
  deleted: 'deleted',
  renamed: 'renamed',
  untracked: 'untracked',
  copied: 'added'
}

/**
 * Map Orca git status entries (plus visible gitignored paths, which the
 * library dims natively via the 'ignored' status) into tree status entries.
 */
export function buildFileExplorerTreeGitStatus(
  entries: readonly GitStatusEntry[],
  visibleIgnoredPaths: readonly string[]
): TreeGitStatusEntry[] {
  const statusByPath = buildStatusMap([...entries])
  const result: TreeGitStatusEntry[] = []
  for (const [path, status] of statusByPath) {
    result.push({ path, status: TREE_STATUS_BY_GIT_STATUS[status] })
  }
  for (const rawPath of visibleIgnoredPaths) {
    // Why: a trailing slash tells the library an ignored path is a folder.
    const path = rawPath.replace(/^\/+/, '')
    if (path && !statusByPath.has(path)) {
      result.push({ path, status: 'ignored' })
    }
  }
  return result
}
