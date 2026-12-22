import type { AppState } from '../../../types'
import { mayShareEditorBackingFile } from '../file-ids/editor-file-ids'
import { shouldDeleteUntouchedUntitledFile } from '../tabs/untitled-file-cleanup'
import type { OpenFile } from '../types/open-file'
import { getWorkingDocumentForFile } from '../working-document-state'

/** Untitled placeholders a close-all deletes from disk: no edits here or in another tab of the file. */
export function untitledFilesToDeleteOnCloseAll(
  state: AppState,
  activeWorktreeId: string | null
): OpenFile[] {
  const dirtyFileIds = new Set(
    state.openFiles.flatMap((file) =>
      getWorkingDocumentForFile(state, file.id)?.isDirty === true ? [file.id] : []
    )
  )
  const pendingFilesByPath = new Map<string, OpenFile[]>()
  for (const file of state.openFiles) {
    if (file.isDirty || dirtyFileIds.has(file.id)) {
      const pendingFiles = pendingFilesByPath.get(file.filePath) ?? []
      pendingFiles.push(file)
      pendingFilesByPath.set(file.filePath, pendingFiles)
    }
  }
  // Why: like closeFile — untitled unedited files are empty placeholders that shouldn't survive close-all.
  return state.openFiles.filter(
    (f) =>
      shouldDeleteUntouchedUntitledFile(
        f,
        dirtyFileIds.has(f.id),
        // Only untitled files can qualify, so skip the per-file tab scan for the rest.
        f.isUntitled ? getWorkingDocumentForFile(state, f.id)?.lastKnownDiskSignature : undefined
      ) &&
      (!activeWorktreeId || f.worktreeId === activeWorktreeId) &&
      !(pendingFilesByPath.get(f.filePath) ?? []).some((candidate) =>
        mayShareEditorBackingFile(candidate, f)
      )
  )
}
