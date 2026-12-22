import type { GitDiffResult } from '../../../../../../shared/git/diff/git-diff-compare-types'
import type { GitStatusEntry } from '../../../../../../shared/git/status/git-status-types'
import type { LargeDiffRenderLimit } from '../../../../../../shared/source-control/diff/large-diff-render-limit'
import type { acquireEditorFileOperation } from '@/lib/editor/file-operations/editor-file-operation-owner'

export type DiffSection = {
  key: string
  path: string
  status: string
  area?: GitStatusEntry['area']
  oldPath?: string
  submodule?: GitStatusEntry['submodule']
  submoduleRoot?: GitStatusEntry['submoduleRoot']
  added?: number
  removed?: number
  originalContent: string
  modifiedContent: string
  collapsed: boolean
  loading: boolean
  loadOnDemand?: boolean
  error?: string
  diffResult: GitDiffResult | null
  encodingKey?: string
  operation?: ReturnType<typeof acquireEditorFileOperation>
  largeDiffRenderLimit: LargeDiffRenderLimit | null
  // Bump on refetch; it scopes the diff render cache, so old rows cannot be replayed.
  contentGeneration?: number
}

/** Only sections showing a file on disk can be edited. The edits belong to its working document, not to the section. */
export function isEditableDiffSection(
  section: Pick<DiffSection, 'area' | 'submodule' | 'submoduleRoot'>
): boolean {
  return (
    (section.area === 'unstaged' || section.area === 'untracked') &&
    section.submodule === undefined &&
    section.submoduleRoot === undefined
  )
}
