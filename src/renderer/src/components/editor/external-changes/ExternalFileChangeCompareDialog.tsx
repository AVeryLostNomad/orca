import React, { Suspense, useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { detectLanguage } from '../../../../../shared/editor-language/editor-language-detect'
import { readIpcErrorDetail } from '@/runtime/errors/ipc-error'
import type { WorkingDocument } from '@/store/slices/editor/working-document'
import { PierreFileDiff } from '../editor-lazy-views'
import { useTranslate } from '@/i18n/use-translate'
import { readWorkingDocumentFromDisk } from '../working-document-loader'

type DiskReadState =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'binary' }
  | { kind: 'ready'; content: string }

// The disk side is a private immutable snapshot. It never joins the working
// document model registry, so comparing a conflict cannot mutate the draft.
export function ExternalFileChangeCompareDialog({
  document,
  currentContent,
  open,
  onOpenChange,
  onReload,
  onKeepEdits
}: {
  document: WorkingDocument
  currentContent: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onReload: () => void
  onKeepEdits: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [diskState, setDiskState] = useState<DiskReadState>({ kind: 'loading' })
  const { target } = document

  useEffect(() => {
    if (!open) {
      return
    }
    let cancelled = false
    setDiskState({ kind: 'loading' })
    // Read when opening: agents may have written again since the banner appeared.
    void readWorkingDocumentFromDisk(document)
      .then((result) => {
        if (!cancelled) {
          setDiskState(
            result.isBinary ? { kind: 'binary' } : { kind: 'ready', content: result.content }
          )
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setDiskState({ kind: 'error', message: readIpcErrorDetail(error) ?? String(error) })
        }
      })
    return () => {
      cancelled = true
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- typing changes the document, not the file to read.
  }, [open, target])

  const language = detectLanguage(target.relativePath)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[80vh] w-[90vw] max-w-5xl flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
        <DialogHeader className="border-b border-border/60 p-4">
          <DialogTitle>
            {t(
              'auto.components.editor.ExternalFileChangeCompareDialog.4b8de20a11',
              'File changed on disk'
            )}
          </DialogTitle>
          <DialogDescription>
            {t(
              'auto.components.editor.ExternalFileChangeCompareDialog.90cc31e4d7',
              'Disk version on the left, your unsaved edits on the right.'
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1">
          {diskState.kind === 'loading' ? (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
              <Loader2 className="mr-2 size-4 animate-spin" />
              {t(
                'auto.components.editor.ExternalFileChangeCompareDialog.8fe30ab254',
                'Reading file from disk...'
              )}
            </div>
          ) : diskState.kind === 'error' ? (
            <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
              {t(
                'auto.components.editor.ExternalFileChangeCompareDialog.e2b1cd0393',
                'Could not read the file from disk: {{value0}}',
                { value0: diskState.message }
              )}
            </div>
          ) : diskState.kind === 'binary' ? (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
              {t(
                'auto.components.editor.ExternalFileChangeCompareDialog.b6cf20d514',
                'The file on disk is binary — no text comparison available.'
              )}
            </div>
          ) : (
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                  <Loader2 className="mr-2 size-4 animate-spin" />
                  {t(
                    'auto.components.editor.ExternalFileChangeCompareDialog.2c8f1e07b9',
                    'Loading comparison...'
                  )}
                </div>
              }
            >
              <div className="flex h-full min-h-0 flex-col">
                <PierreFileDiff
                  scrollKey={`external-change-compare:${document.id}`}
                  originalContent={diskState.content}
                  modifiedContent={currentContent}
                  language={language}
                  relativePath={target.relativePath}
                  sideBySide
                />
              </div>
            </Suspense>
          )}
        </div>
        <DialogFooter className="border-t border-border/60 p-4">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              onOpenChange(false)
              onReload()
            }}
          >
            {t(
              'auto.components.editor.ExternalFileChangeCompareDialog.3fa2b8d417',
              'Reload from Disk'
            )}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              onOpenChange(false)
              onKeepEdits()
            }}
          >
            {t(
              'auto.components.editor.ExternalFileChangeCompareDialog.a95d02c644',
              'Keep My Edits'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
