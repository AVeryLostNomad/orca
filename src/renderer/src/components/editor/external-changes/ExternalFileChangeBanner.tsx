import React, { useState } from 'react'
import { TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useAppStore } from '@/store/index'
import type { WorkingDocument } from '@/store/slices/editor/working-document'
import { openFileIdsOfWorkingDocument } from '@/store/slices/editor/working-document-state'
import { translate } from '@/i18n/i18n'
import { useTranslate } from '@/i18n/use-translate'
import { ExternalFileChangeCompareDialog } from './ExternalFileChangeCompareDialog'
import { getDiskBaselineSignature } from '../../../../../shared/file-write/disk-baseline-signature'
import { trackExternalChangeConflictAction } from './editor-external-change-telemetry'
import { attemptEditorDocumentSave } from '../save/commands/editor-file-save-attempt'
import { discardEditorGenerations } from '../save/flush/editor-discard-epoch'
import {
  isDocumentBaselineRestampSuperseded,
  trackDocumentBaselineRestamp
} from '../editor-document-write'
import { readWorkingDocumentFromDisk } from '../working-document-loader'
import { EXTERNAL_CHANGE_BANNER_DOCUMENT_ATTR } from './reload-from-disk/editor-reload-from-disk-feedback'

// External writes preserve unsaved drafts and mark a conflict; expose recovery before a later save can overwrite the newer disk content.

const RELOAD_UNDO_TOAST_DURATION_MS = 8_000

/** A save or view edit captured before the discard must not bring the discarded text back. */
function voidPendingDocumentWork(documentId: WorkingDocument['id']): void {
  discardEditorGenerations(
    documentId,
    openFileIdsOfWorkingDocument(useAppStore.getState(), documentId)
  )
}

async function reloadWorkingDocumentContentFromDisk(document: WorkingDocument): Promise<void> {
  const expectedRevision = document.revision
  const result = await readWorkingDocumentFromDisk(document)
  if (result.isBinary) {
    throw new Error('The file on disk is binary and cannot replace this text document.')
  }
  const state = useAppStore.getState()
  const current = state.workingDocuments[document.id]
  if (!current || current.revision !== expectedRevision) {
    return
  }
  const discardedContent = current.content
  const discardedDiskSignature = current.lastKnownDiskSignature
  voidPendingDocumentWork(document.id)
  state.discardWorkingDocumentEdits(
    document.id,
    result.content,
    getDiskBaselineSignature(result.content)
  )
  if (discardedContent === undefined) {
    return
  }
  toast(
    translate('auto.components.editor.ExternalFileChangeBanner.5c02de9b31', 'Reloaded from disk'),
    {
      description: document.target.relativePath,
      duration: RELOAD_UNDO_TOAST_DURATION_MS,
      action: {
        label: translate('auto.components.editor.ExternalFileChangeBanner.d1e830fa22', 'Undo'),
        onClick: () => {
          const latest = useAppStore.getState()
          const liveDocument = latest.workingDocuments[document.id]
          if (!liveDocument || liveDocument.isDirty) {
            return
          }
          latest.setWorkingDocumentContent(document.id, discardedContent)
          latest.setWorkingDocumentExternalState(document.id, { externalMutation: 'changed' })
          if (discardedDiskSignature !== undefined) {
            latest.setWorkingDocumentDiskBaseline(document.id, discardedDiskSignature)
          }
          trackExternalChangeConflictAction(document, 'undo_reload')
        }
      }
    }
  )
}

function keepWorkingDocumentEditsOverExternalChange(document: WorkingDocument): void {
  const state = useAppStore.getState()
  state.setWorkingDocumentExternalState(document.id, { externalMutation: undefined })
  // Advance the baseline so dismissal survives restart; saves wait for this read (a failed read
  // safely leaves the banner eligible to return).
  const restamp = readWorkingDocumentFromDisk(document).then((result) => {
    if (result.isBinary) {
      return
    }
    const current = useAppStore.getState().workingDocuments[document.id]
    // Only stamp while the dismissal stands; a newer conflict or a later write owns the baseline.
    if (
      !current ||
      current.externalMutation === 'changed' ||
      isDocumentBaselineRestampSuperseded(document.id)
    ) {
      return
    }
    useAppStore
      .getState()
      .setWorkingDocumentDiskBaseline(document.id, getDiskBaselineSignature(result.content))
  })
  trackDocumentBaselineRestamp(document.id, restamp)
}

/** The banner's Overwrite: the one explicit consent to replace the newer disk content. */
export function overwriteDiskWithWorkingDocument(document: WorkingDocument): Promise<boolean> {
  return useAppStore.getState().workingDocuments[document.id]?.isDirty
    ? attemptEditorDocumentSave({ documentId: document.id, overwrite: true })
    : Promise.resolve(false)
}

export function ExternalFileChangeBanner({
  document,
  currentContent,
  reloadBinary
}: {
  document: WorkingDocument
  /** The document's live text — what "Keep My Edits" keeps. */
  currentContent: string
  /** Set for edits held as bytes, which can't be compared or kept as text: shows the file as read again. */
  reloadBinary?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [compareOpen, setCompareOpen] = useState(false)
  const handleReload = (): void => {
    trackExternalChangeConflictAction(document, 'reload')
    if (reloadBinary) {
      const state = useAppStore.getState()
      voidPendingDocumentWork(document.id)
      state.setWorkingDocumentHeldDirty(document.id, false)
      state.setWorkingDocumentExternalState(document.id, { externalMutation: undefined })
      reloadBinary()
      return
    }
    void reloadWorkingDocumentContentFromDisk(document).catch(() => {
      toast.error(
        t(
          'auto.components.editor.ExternalFileChangeBanner.reload.failure.2be718a83f',
          'Could not reload the file from disk. Your edits were kept.'
        )
      )
    })
  }
  const handleKeepEdits = (): void => {
    trackExternalChangeConflictAction(document, 'keep')
    keepWorkingDocumentEditsOverExternalChange(document)
  }
  const handleCompare = (): void => {
    trackExternalChangeConflictAction(document, 'compare')
    setCompareOpen(true)
  }

  return (
    // Focus target for Reload from Disk when this conflict is already showing; never a button.
    <div
      tabIndex={-1}
      {...{ [EXTERNAL_CHANGE_BANNER_DOCUMENT_ATTR]: document.id }}
      className="outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
    >
      {/* Announce asynchronous external-write conflicts to screen readers. */}
      <div role="alert" className="border-b border-amber-500/20 bg-amber-500/10 px-4 py-2 text-xs">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <TriangleAlert className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
            {/* Wrap the overwrite warning so truncation cannot hide it. */}
            <span className="min-w-0 font-medium text-foreground">
              {t(
                'auto.components.editor.ExternalFileChangeBanner.7c41e90d12',
                'This file changed on disk while you have unsaved edits. Overwrite replaces the newer disk content.'
              )}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {reloadBinary ? null : (
              <Button type="button" size="xs" variant="outline" onClick={handleCompare}>
                {t('auto.components.editor.ExternalFileChangeBanner.90b2ce7d43', 'Compare')}
              </Button>
            )}
            <Button type="button" size="xs" variant="outline" onClick={handleReload}>
              {t('auto.components.editor.ExternalFileChangeBanner.3fa2b8d417', 'Reload from Disk')}
            </Button>
            {/* Only unsaved edits can overwrite newer disk content. */}
            {document.isDirty && (
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => void overwriteDiskWithWorkingDocument(document)}
              >
                {t('auto.components.editor.ExternalFileChangeBanner.overwrite', 'Overwrite')}
              </Button>
            )}
            {reloadBinary ? null : (
              <Button
                type="button"
                size="xs"
                variant="ghost"
                onClick={handleKeepEdits}
                title={t(
                  'auto.components.editor.ExternalFileChangeBanner.keepHint',
                  'Keeps your version. Your next save replaces the version on disk.'
                )}
              >
                {t('auto.components.editor.ExternalFileChangeBanner.a95d02c644', 'Keep My Edits')}
              </Button>
            )}
          </div>
        </div>
        {compareOpen && (
          <ExternalFileChangeCompareDialog
            document={document}
            currentContent={currentContent}
            open={compareOpen}
            onOpenChange={setCompareOpen}
            onReload={handleReload}
            onKeepEdits={handleKeepEdits}
          />
        )}
      </div>
    </div>
  )
}
