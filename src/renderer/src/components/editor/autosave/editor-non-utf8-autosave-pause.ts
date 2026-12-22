import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { basename } from '@/lib/path'
import type { WorkingDocument, WorkingDocumentId } from '@/store/slices/editor/working-document'

// Why: autosave must not convert a non-UTF-8 file unasked; a confirmed explicit save lifts the pause.
// Document ids name the file's host, so a same-path file elsewhere keeps autosaving.
const pausedDocuments = new Set<WorkingDocumentId>()

export function isAutosavePausedForNonUtf8Document(documentId: WorkingDocumentId): boolean {
  return pausedDocuments.has(documentId)
}

/** Tells the user once per pause, so a refused autosave never repeats as a loop of notices. */
export function pauseAutosaveForNonUtf8Document(
  document: Pick<WorkingDocument, 'id' | 'target'>
): void {
  if (pausedDocuments.has(document.id)) {
    return
  }
  pausedDocuments.add(document.id)
  toast.warning(
    translate(
      'auto.components.editor.editor.save.notUtf8.notice',
      "Autosave is paused for {{name}} because it isn't UTF-8 text. Saving it yourself rewrites it as UTF-8 and replaces any characters that aren't valid UTF-8.",
      { name: basename(document.target.filePath) }
    )
  )
}

export function resumeAutosaveForNonUtf8Document(documentId: WorkingDocumentId): void {
  pausedDocuments.delete(documentId)
}

/** Close, reload or discard ends paused edits; later edits must ask the host again. */
export function releaseNonUtf8PausesWithoutDirtyDocument(
  documents: Readonly<Record<WorkingDocumentId, WorkingDocument>>
): void {
  for (const documentId of pausedDocuments) {
    if (!documents[documentId]?.isDirty) {
      pausedDocuments.delete(documentId)
    }
  }
}

export function __clearNonUtf8AutosavePausesForTests(): void {
  pausedDocuments.clear()
}
