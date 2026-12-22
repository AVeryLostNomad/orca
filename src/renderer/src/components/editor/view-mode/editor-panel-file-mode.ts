import { detectLanguage } from '../../../../../shared/editor-language/editor-language-detect'
import { filePreviewForPath } from '../../../../../shared/file-preview/file-preview-kind'
import { isSvgFilePath } from '../../../../../shared/file-preview/svg-document'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import { getEditorToggleModes } from './markdown-preview-controls'
import type { AppState } from '@/store/types'
import { findFirstIndexedWorktree } from '@/lib/workspace/ownership/worktree-runtime-owner-index'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { getRelativePathInsideRoot } from '@/lib/path'

export function isAbsolutePathLike(value: string): boolean {
  return value.startsWith('/') || value.startsWith('\\\\') || /^[A-Za-z]:[\\/]/.test(value)
}

export function canUseChangesModeForFile(file: OpenFile): boolean {
  return (
    file.mode === 'edit' &&
    !file.isUntitled &&
    file.relativePath !== file.filePath &&
    !isAbsolutePathLike(file.relativePath)
  )
}

/** Names the checkout and HEAD an ordinary editor's git gutter compares with; null for files with no such baseline. */
export function getEditorGitBaselineScope(
  state: Pick<AppState, 'worktreesByRepo' | 'repos'>,
  file: OpenFile
): string | null {
  if (!canUseChangesModeForFile(file) || file.liveTail || file.readOnly) {
    return null
  }
  const worktree = findFirstIndexedWorktree(selectWorktreesByRepo(state), file.worktreeId)
  if (!worktree) {
    return null
  }
  const repo = state.repos.find((candidate) => candidate.id === worktree.repoId)
  if (!repo || repo.kind === 'folder') {
    return null
  }
  if (getRelativePathInsideRoot(file.filePath, worktree.path) !== file.relativePath) {
    return null
  }
  return JSON.stringify([
    repo.executionHostId,
    repo.connectionId,
    file.runtimeEnvironmentId,
    worktree.id,
    file.filePath,
    worktree.head
  ])
}

// Store-only Changes gate shared by the toolbar and shortcut; loaded-binary checks stay with panel content.
export function canToggleChangesModeForFile(file: OpenFile): boolean {
  if (!canUseChangesModeForFile(file) || file.csvPreviewOnly) {
    return false
  }
  // Why: PDFs, media and raster images load as binary, where the toolbar hides Changes; SVG loads as markup.
  if (filePreviewForPath(file.filePath) !== null && !isSvgFilePath(file.filePath)) {
    return false
  }
  // Why: matches the render model's viewerLanguage — read-only tabs render as plaintext.
  const language = file.readOnly ? 'plaintext' : detectLanguage(file.filePath)
  return getEditorToggleModes({ language, mode: file.mode, diffSource: file.diffSource }).includes(
    'changes'
  )
}
