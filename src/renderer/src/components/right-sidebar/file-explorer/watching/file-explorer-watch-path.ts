import { dirname } from '@/lib/path'
import {
  normalizeRelativePath,
  isWindowsAbsolutePathLike,
  relativePathInsideRoot
} from '../../../../../../shared/file-access/cross-platform-path'

function normalizeExplorerAbsolutePath(path: string): string {
  return path === '/' || /^[A-Za-z]:[\\/]$/.test(path)
    ? path
    : path.replace(isWindowsAbsolutePathLike(path) ? /[\\/]+$/ : /\/+$/, '')
}

export function getExternalFileChangeRelativePath(
  worktreePath: string,
  absolutePath: string,
  isDirectory: boolean | undefined
): string | null {
  if (isDirectory === true) {
    return null
  }

  const relativePath = relativePathInsideRoot(worktreePath, absolutePath)
  if (relativePath === null || relativePath === '') {
    return null
  }

  // Editor reloads need worktree-relative paths; normalize absolute watcher paths to prevent stale content.
  return normalizeRelativePath(relativePath, worktreePath)
}

export function parentDirForWatchPath(normalizedPath: string): string {
  if (!isWindowsAbsolutePathLike(normalizedPath)) {
    const separator = normalizedPath.lastIndexOf('/')
    return separator === -1 ? '.' : normalizedPath.slice(0, separator) || '/'
  }
  const parentPath = dirname(normalizedPath)
  if (/^[A-Za-z]:$/.test(parentPath)) {
    return `${parentPath}${normalizedPath.includes('\\') ? '\\' : '/'}`
  }
  return normalizeExplorerAbsolutePath(parentPath)
}
