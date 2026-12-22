import type { SearchResult } from '../../../../shared/file-search/code-search-types'
import { useAppStore } from '@/store'
import { isHiddenUnityMetaPath, toWorktreeRelativeUnityRoots } from './unity-meta-paths'
import { loadWorkspaceUnityProjectRoots } from './unity-workbench-store'

/** `results` without the `.meta` files hidden under the workspace's Unity roots. */
export async function hideUnityMetaFiles(
  results: SearchResult,
  worktreeId: string,
  worktreePath: string
): Promise<SearchResult> {
  // Only `.meta` hits need the roots, so other searches never wait for them.
  if (
    useAppStore.getState().settings?.unityHideMetaFiles === false ||
    !results.files.some((file) => /\.meta$/i.test(file.relativePath))
  ) {
    return results
  }
  const hiddenRoots = toWorktreeRelativeUnityRoots(
    await loadWorkspaceUnityProjectRoots(worktreeId),
    worktreePath
  )
  let hiddenMatches = 0
  const files = results.files.filter((file) => {
    const hidden = isHiddenUnityMetaPath(file.relativePath, hiddenRoots)
    if (hidden) {
      hiddenMatches += file.matchCount ?? file.matches.length
    }
    return !hidden
  })
  return files.length === results.files.length
    ? results
    : { ...results, files, totalMatches: results.totalMatches - hiddenMatches }
}
