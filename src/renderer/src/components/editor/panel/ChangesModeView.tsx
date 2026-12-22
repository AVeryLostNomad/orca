import React from 'react'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import type { GitDiffResult } from '../../../../../shared/git/diff/git-diff-compare-types'
import type { GitStatusEntry } from '../../../../../shared/git/status/git-status-types'
import { ConflictBanner } from '../conflict-review/ConflictComponents'
import { useTranslate } from '@/i18n/use-translate'
import { PierreFileDiff } from '../editor-lazy-views'
import type { WorkingDocument } from '@/store/slices/editor/working-document'

// Why: Changes view mode renders an edit-mode tab as a HEAD-vs-working-tree
// diff without creating a separate diff-tab object. The modified side is the
// canonical working-document model, so dirty tracking and autosave stay shared.
export function ChangesModeView({
  activeFile,
  workingDocument,
  dc,
  modifiedContent: workingTreeContent,
  activeConflictEntry,
  resolvedLanguage,
  sideBySide,
  viewStateScopeId,
  diffViewStateKey,
  onSave
}: {
  activeFile: OpenFile
  workingDocument?: WorkingDocument
  dc: GitDiffResult | undefined
  modifiedContent: string
  activeConflictEntry: GitStatusEntry | null
  resolvedLanguage: string
  sideBySide: boolean
  viewStateScopeId: string
  diffViewStateKey: string
  onSave: () => Promise<boolean>
}): React.JSX.Element {
  const t = useTranslate()
  if (!dc) {
    return (
      <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
        {t('auto.components.editor.ChangesModeView.54e0035b15', 'Loading diff...')}
      </div>
    )
  }
  if (dc.kind === 'binary') {
    return (
      <div className="flex h-full items-center justify-center px-6 text-center">
        <div className="space-y-2">
          <div className="text-sm font-medium text-foreground">
            {t('auto.components.editor.ChangesModeView.7dffb0f563', 'Binary file')}
          </div>
          <div className="text-xs text-muted-foreground">
            {t(
              'auto.components.editor.ChangesModeView.052c184f24',
              'Text diff is unavailable for this file.'
            )}
          </div>
        </div>
      </div>
    )
  }
  const isDiffBodyPruned = dc.largeDiffRenderLimit?.limited === true
  // Git decoded the unedited file with its own encoding; the document holds it misread as UTF-8, so don't edit that.
  const showsDecodedFile =
    !workingDocument?.isDirty &&
    !dc.modifiedFromCommit &&
    dc.modifiedUtf8DiskSignature !== undefined &&
    dc.modifiedUtf8DiskSignature === workingDocument?.lastKnownDiskSignature
  const modifiedContent = showsDecodedFile ? dc.modifiedContent : workingTreeContent
  const editableDocumentId = showsDecodedFile ? undefined : workingDocument?.id
  const isIdentical = !isDiffBodyPruned && dc.originalContent === modifiedContent
  return (
    <div className="flex flex-1 min-h-0 flex-col">
      {activeFile.conflict && <ConflictBanner file={activeFile} entry={activeConflictEntry} />}
      {isIdentical && (
        <div className="border-b border-border/60 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          {t('auto.components.editor.ChangesModeView.ef25ae2d09', 'No uncommitted changes.')}
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col">
        <PierreFileDiff
          key={viewStateScopeId}
          scrollKey={diffViewStateKey}
          originalContent={dc.originalContent}
          modifiedContent={modifiedContent}
          originalReadState={dc.originalReadState}
          modifiedReadState={dc.modifiedReadState}
          largeDiffRenderLimit={dc.largeDiffRenderLimit}
          language={resolvedLanguage}
          relativePath={activeFile.relativePath}
          sideBySide={sideBySide}
          worktreeId={activeFile.worktreeId}
          noteSource={activeFile}
          workingDocumentId={editableDocumentId}
          onSave={editableDocumentId ? onSave : undefined}
        />
      </div>
    </div>
  )
}
