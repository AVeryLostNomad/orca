import type { AppState } from '../../../types'
import { mayShareEditorBackingFile } from '../file-ids/editor-file-ids'
import {
  shouldDeleteScratchFileOnClose,
  shouldDeleteUntouchedUntitledFile
} from '../tabs/untitled-file-cleanup'
import type { OpenFile } from '../types/open-file'
import { getWorkingDocumentForFile, getWorkingDocumentIdsForTab } from '../working-document-state'

/** Whether closing deletes the file: a scratch file always, an untitled one only while untouched. */
export function resolveClosedFileDiskDeletion(
  state: AppState,
  closing: OpenFile | undefined,
  fileIdsToClose: ReadonlySet<string>,
  closedTabIds: readonly string[]
): { isScratchClose: boolean; shouldDeleteFromDisk: boolean } {
  const isScratchClose = shouldDeleteScratchFileOnClose(closing)
  if (!closing) {
    return { isScratchClose, shouldDeleteFromDisk: false }
  }
  const hasDraft = closedTabIds.some((tabId) =>
    getWorkingDocumentIdsForTab(state, tabId).some(
      (documentId) => state.workingDocuments[documentId]?.isDirty === true
    )
  )
  const shouldDeleteFromDisk =
    (isScratchClose ||
      shouldDeleteUntouchedUntitledFile(
        closing,
        hasDraft,
        getWorkingDocumentForFile(state, closing.id)?.lastKnownDiskSignature
      )) &&
    !state.openFiles.some(
      (file) => !fileIdsToClose.has(file.id) && mayShareEditorBackingFile(file, closing)
    )
  return { isScratchClose, shouldDeleteFromDisk }
}
