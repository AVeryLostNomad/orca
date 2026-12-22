import React, { memo, useCallback, useEffect, useMemo, useRef } from 'react'
import { EditProvider } from '@pierre/diffs/react'
import type { GitHubImageIntake } from '@/components/github/use-github-image-uploads'
import type { ChangedFileOpenTarget } from '@/lib/files/open/changed-file-view'
import type { WorkspaceCopySource } from '@/lib/workspace/ownership/workspace-copy-owner'
import { cn } from '@/lib/class-names'
import { EDITOR_TYPOGRAPHY_SURFACE_CLASS } from '@/lib/editor/appearance/editor-typography'
import type { WorkingDocumentId } from '@/store/slices/editor/working-document'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { detectLanguage } from '../../../../shared/editor-language/editor-language-detect'
import { getLargeDiffRenderLimit } from '../../../../shared/source-control/diff/large-diff-render-limit'
import type { DecoratedDiffComment } from '../diff-comments/decorated-diff-comment'
import { DiffSectionHeader } from '../editor/diff/sections/DiffSectionHeader'
import type { DiffSection } from '../editor/diff/sections/diff-section-types'
import { ExternalFileChangeBanner } from '../editor/external-changes/ExternalFileChangeBanner'
import { useEditorDocumentSave } from '../editor/save/commands/useEditorPanelSave'
import { buildPierreDiffFileInput } from './pierre-diff-file-input'
import { usePierreHighlighter } from './pierre-diff-highlighter'
import { PIERRE_DIFF_SURFACE_CLASS, usePierreDiffStyleVars } from './pierre-diff-theme'
import { PierreDiffSectionBody } from './PierreDiffSectionBody'
import { PierreEditableFileDiff } from './PierreEditableFileDiff'
import { useEditablePierreFileDiff } from './use-editable-pierre-file-diff'
import { usePierreDiffMetadata } from './use-pierre-diff-metadata'
import { usePierreDiffNotes } from './use-pierre-diff-notes'
import { usePierreDiffOptions } from './use-pierre-diff-options'
import { usePierreWorkingDocumentEditor } from './use-pierre-working-document-editor'

export type PierreDiffSectionProps = {
  section: DiffSection
  index: number
  isBranchMode: boolean
  sideBySide: boolean
  worktreeId?: string
  /** The tab whose workspace copy owns this diff's notes. */
  noteSource?: WorkspaceCopySource
  loadSection: (index: number) => void
  loadDeferredSection?: (index: number) => void
  retrySection: (index: number) => void
  toggleSection: (index: number) => void
  openSection: (index: number) => void
  openSectionTitle: string
  onOpenPreview?: (section: DiffSection, index: number) => void
  previewTarget?: (section: DiffSection) => ChangedFileOpenTarget | null
  renderHeaderTrailingContent?: (section: DiffSection, index: number) => React.ReactNode
  inlineComments?: readonly DecoratedDiffComment[]
  onAddLineComment?: (
    section: DiffSection,
    args: { lineNumber: number; startLine?: number; body: string }
  ) => Promise<boolean>
  addLineCommentLabel?: string
  addLineCommentPlaceholder?: string
  imageUploadAddress?: GitHubImageIntake['address']
  getCommentableLineNumbers?: (section: DiffSection) => readonly number[] | undefined
  workingDocumentId?: WorkingDocumentId
}

/** Combined-diff section rendered by @pierre/diffs. */
export const PierreDiffSection = memo(function PierreDiffSection({
  section,
  index,
  isBranchMode,
  sideBySide,
  worktreeId,
  noteSource,
  loadSection,
  loadDeferredSection,
  retrySection,
  toggleSection,
  openSection,
  openSectionTitle,
  onOpenPreview,
  previewTarget,
  renderHeaderTrailingContent,
  inlineComments,
  onAddLineComment,
  addLineCommentLabel,
  addLineCommentPlaceholder,
  imageUploadAddress,
  getCommentableLineNumbers,
  workingDocumentId
}: PierreDiffSectionProps): React.JSX.Element {
  const showWhitespace = useAppStoreKey(
    'settings',
    (settings) => settings?.diffShowWhitespace === true
  )
  const styleVars = usePierreDiffStyleVars()
  const highlighter = usePierreHighlighter()
  const workingDocument = useAppStoreKey('workingDocuments', (documents) =>
    workingDocumentId ? documents[workingDocumentId] : undefined
  )
  const { edit, createEditor } = usePierreWorkingDocumentEditor({ workingDocumentId })
  const modifiedContent = edit
    ? (workingDocument?.content ?? section.modifiedContent)
    : section.modifiedContent
  const renderLimit = useMemo(
    () =>
      section.largeDiffRenderLimit?.limited
        ? section.largeDiffRenderLimit
        : getLargeDiffRenderLimit({ originalContent: section.originalContent, modifiedContent }),
    [modifiedContent, section.originalContent, section.largeDiffRenderLimit]
  )
  const saveDocument = useEditorDocumentSave()
  const saveWorkingDocument = useCallback(
    () => saveDocument(workingDocumentId),
    [saveDocument, workingDocumentId]
  )
  const containerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    loadSection(index)
  }, [index, loadSection])

  const files = useMemo(
    () =>
      buildPierreDiffFileInput({
        originalContent: section.originalContent,
        modifiedContent,
        originalReadState: section.diffResult?.originalReadState,
        modifiedReadState: section.diffResult?.modifiedReadState,
        relativePath: section.path,
        oldRelativePath: section.oldPath,
        cacheScope: `${section.key}:${section.contentGeneration ?? 0}`
      }),
    [
      modifiedContent,
      section.contentGeneration,
      section.diffResult?.modifiedReadState,
      section.diffResult?.originalReadState,
      section.key,
      section.oldPath,
      section.originalContent,
      section.path
    ]
  )
  const comparison = usePierreDiffMetadata(files.oldFile, files.newFile, {
    disabled:
      section.loading ||
      section.loadOnDemand === true ||
      section.error != null ||
      section.diffResult?.kind === 'binary' ||
      renderLimit.limited ||
      section.collapsed,
    language: detectLanguage(section.path),
    showWhitespace,
    retainPreviousWhilePending: edit,
    workingDocumentId
  })
  const { fileDiff } = comparison

  const addSectionComment = useMemo(
    () =>
      onAddLineComment &&
      ((comment: Parameters<typeof onAddLineComment>[1]) => onAddLineComment(section, comment)),
    [onAddLineComment, section]
  )
  const notes = usePierreDiffNotes({
    path: section.path,
    worktreeId,
    noteSource,
    inlineComments,
    commentableLineNumbers: getCommentableLineNumbers?.(section),
    onAddComment: addSectionComment,
    addLabel: addLineCommentLabel,
    addPlaceholder: addLineCommentPlaceholder,
    imageUploadAddress,
    containerRef
  })
  const options = usePierreDiffOptions({ sideBySide, canComment: notes.canComment })
  const editable = useEditablePierreFileDiff(fileDiff, options, edit, comparison.generation)
  const preview = onOpenPreview ? previewTarget?.(section) : null

  return (
    <div className="border-b border-border">
      <DiffSectionHeader
        path={section.path}
        dirty={workingDocument?.isDirty ?? false}
        collapsed={section.collapsed}
        added={section.added ?? 0}
        removed={section.removed ?? 0}
        onToggle={() => toggleSection(index)}
        onOpenSection={(event) => {
          event.stopPropagation()
          openSection(index)
        }}
        openSectionTitle={openSectionTitle}
        preview={
          preview ? { target: preview, onOpen: () => onOpenPreview?.(section, index) } : undefined
        }
        trailingContent={renderHeaderTrailingContent?.(section, index)}
      />
      {workingDocument?.externalMutation === 'changed' && (
        <ExternalFileChangeBanner document={workingDocument} currentContent={modifiedContent} />
      )}
      {!section.collapsed && (
        <PierreDiffSectionBody
          section={section}
          index={index}
          isBranchMode={isBranchMode}
          sideBySide={sideBySide}
          workingDocument={workingDocument}
          renderLimit={renderLimit}
          renderError={highlighter.error ?? comparison.error}
          onRetryRender={highlighter.error ? highlighter.retry : comparison.retry}
          onSaveLimitedDraft={
            workingDocument?.isDirty ? () => void saveWorkingDocument() : undefined
          }
          loadDeferredSection={loadDeferredSection}
          retrySection={retrySection}
        >
          {highlighter.ready && editable.fileDiff && (
            <div
              ref={containerRef}
              data-testid="pierre-diff-section"
              className={cn(EDITOR_TYPOGRAPHY_SURFACE_CLASS, PIERRE_DIFF_SURFACE_CLASS)}
              style={styleVars}
            >
              <EditProvider createEditor={createEditor}>
                <PierreEditableFileDiff
                  key={workingDocumentId}
                  {...notes.fileDiffProps}
                  workingDocumentId={workingDocumentId}
                  onSave={saveWorkingDocument}
                  onAddNote={notes.addNoteAtSelection}
                  fileDiff={editable.fileDiff}
                  options={editable.options}
                  edit={edit}
                />
              </EditProvider>
            </div>
          )}
        </PierreDiffSectionBody>
      )}
    </div>
  )
})
