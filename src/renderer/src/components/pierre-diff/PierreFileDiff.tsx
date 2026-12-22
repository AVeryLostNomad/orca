import React, { useLayoutEffect, useMemo, useRef } from 'react'
import { EditProvider, Virtualizer } from '@pierre/diffs/react'
import type { FileDiff as NativeFileDiff } from '@pierre/diffs'
import {
  scrollTopCache,
  setWithLRU
} from '@/components/editor/model-lifetime/retention/editor-view-state-cache'
import { useTranslate } from '@/i18n/use-translate'
import { EDITOR_TYPOGRAPHY_SURFACE_CLASS } from '@/lib/editor/appearance/editor-typography'
import type { WorkspaceCopySource } from '@/lib/workspace/ownership/workspace-copy-owner'
import { cn } from '@/lib/class-names'
import type { WorkingDocumentId } from '@/store/slices/editor/working-document'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import {
  getLargeDiffRenderLimit,
  type LargeDiffRenderLimit
} from '../../../../shared/source-control/diff/large-diff-render-limit'
import { LargeDiffFallback } from '../editor/diff/large-files/LargeDiffFallback'
import { EditorFileLoadErrorView } from '../editor/loading/EditorFileLoadErrorView'
import type { PierreDiffAnnotationData } from './pierre-diff-comment-annotations'
import { buildPierreDiffFileInput, type PierreDiffFileSource } from './pierre-diff-file-input'
import { usePierreHighlighter } from './pierre-diff-highlighter'
import { PIERRE_DIFF_SURFACE_CLASS, usePierreDiffStyleVars } from './pierre-diff-theme'
import { PierreDiffProvider } from './pierre-diff-worker-pool'
import { PierreEditableFileDiff } from './PierreEditableFileDiff'
import { PierreFileDiffNavigation } from './PierreFileDiffNavigation'
import { useEditablePierreFileDiff } from './use-editable-pierre-file-diff'
import { usePierreDiffMetadata } from './use-pierre-diff-metadata'
import { usePierreDiffNotes } from './use-pierre-diff-notes'
import { usePierreDiffOptions, type PierreDiffOptions } from './use-pierre-diff-options'
import { usePierreWorkingDocumentEditor } from './use-pierre-working-document-editor'

export type PierreFileDiffProps = {
  /** Stable per-tab key for scroll restoration. */
  scrollKey: string
  originalContent: string
  modifiedContent: string
  originalReadState?: PierreDiffFileSource['originalReadState']
  modifiedReadState?: PierreDiffFileSource['modifiedReadState']
  language: string
  relativePath: string
  oldRelativePath?: string
  sideBySide: boolean
  worktreeId?: string
  /** The tab whose workspace copy owns this diff's notes. */
  noteSource?: WorkspaceCopySource
  largeDiffRenderLimit?: LargeDiffRenderLimit
  /** Rendered into the file header's metadata slot (e.g. an "Edit file" action). */
  headerActions?: React.ReactNode
  /** Shared working document enables Monaco editing inside the Pierre layout. */
  workingDocumentId?: WorkingDocumentId
  onSave?: (content: string) => Promise<boolean>
}

export default function PierreFileDiff({
  scrollKey,
  originalContent,
  modifiedContent,
  originalReadState,
  modifiedReadState,
  relativePath,
  oldRelativePath,
  language,
  sideBySide,
  worktreeId,
  noteSource,
  largeDiffRenderLimit,
  headerActions,
  workingDocumentId,
  onSave
}: PierreFileDiffProps): React.JSX.Element {
  const t = useTranslate()
  const showWhitespace = useAppStoreKey(
    'settings',
    (settings) => settings?.diffShowWhitespace === true
  )
  const styleVars = usePierreDiffStyleVars()
  const highlighter = usePierreHighlighter()
  const isDirty = useAppStoreKey('workingDocuments', (documents) =>
    workingDocumentId ? documents[workingDocumentId]?.isDirty === true : false
  )
  const { edit, createEditor } = usePierreWorkingDocumentEditor({ workingDocumentId })
  const containerRef = useRef<HTMLDivElement | null>(null)
  const nativeFileDiffRef = useRef<NativeFileDiff<PierreDiffAnnotationData> | null>(null)
  const renderLimit = useMemo(
    () => largeDiffRenderLimit ?? getLargeDiffRenderLimit({ originalContent, modifiedContent }),
    [largeDiffRenderLimit, originalContent, modifiedContent]
  )
  const files = useMemo(
    () =>
      buildPierreDiffFileInput({
        originalContent,
        modifiedContent,
        originalReadState,
        modifiedReadState,
        relativePath,
        oldRelativePath,
        cacheScope: scrollKey
      }),
    [
      originalContent,
      modifiedContent,
      originalReadState,
      modifiedReadState,
      relativePath,
      oldRelativePath,
      scrollKey
    ]
  )
  const { fileDiff, error, generation, retry } = usePierreDiffMetadata(
    files.oldFile,
    files.newFile,
    {
      disabled: renderLimit.limited,
      language,
      showWhitespace,
      retainPreviousWhilePending: workingDocumentId !== undefined,
      workingDocumentId
    }
  )
  const notes = usePierreDiffNotes({ path: relativePath, worktreeId, noteSource, containerRef })
  const sharedOptions = usePierreDiffOptions({ sideBySide, canComment: notes.canComment })
  const options = useMemo(
    (): PierreDiffOptions => ({
      ...sharedOptions,
      disableFileHeader: false,
      stickyHeader: true,
      onPostRender: (_node, nativeFileDiff) => {
        nativeFileDiffRef.current = nativeFileDiff
      }
    }),
    [sharedOptions]
  )
  // A renamed file without edits has no hunks; show its text rather than an empty pane.
  const editable = useEditablePierreFileDiff(fileDiff, options, edit, generation, true)

  const scrollCacheKey = `pierre-diff:${scrollKey}`
  const isShown = highlighter.ready && fileDiff !== null
  useLayoutEffect(() => {
    // Why: the Virtualizer's root div is the scroll container — our ref sits
    // on its parent, so restore/save target the first child element.
    const scroller = containerRef.current?.firstElementChild
    if (!isShown || !(scroller instanceof HTMLElement)) {
      return
    }
    scroller.scrollTop = scrollTopCache.get(scrollCacheKey) ?? 0
    return () => {
      setWithLRU(scrollTopCache, scrollCacheKey, scroller.scrollTop)
    }
  }, [isShown, scrollCacheKey])

  if (renderLimit.limited) {
    return (
      <LargeDiffFallback
        filePath={relativePath}
        renderLimit={renderLimit}
        action={
          isDirty && onSave
            ? {
                label: t('auto.components.editor.DiffSectionBody.b5675b0694', 'Save'),
                description: t(
                  'auto.components.editor.DiffSectionBody.593f2193f6',
                  'This draft crossed the safe display limit, but it can still be saved.'
                ),
                onClick: () => void onSave(modifiedContent)
              }
            : undefined
        }
      />
    )
  }
  if (highlighter.error) {
    return <EditorFileLoadErrorView message={highlighter.error} onRetry={highlighter.retry} />
  }
  if (error) {
    return <EditorFileLoadErrorView message={error} onRetry={retry} />
  }
  if (!highlighter.ready || !editable.fileDiff) {
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground text-sm">…</div>
    )
  }

  return (
    <PierreDiffProvider>
      <EditProvider createEditor={createEditor}>
        <div
          ref={containerRef}
          data-testid="pierre-file-diff"
          className={cn(
            'h-full min-h-0',
            EDITOR_TYPOGRAPHY_SURFACE_CLASS,
            PIERRE_DIFF_SURFACE_CLASS
          )}
          style={styleVars}
        >
          {/* Why: FileDiff only windows its DOM inside a Virtualizer scroll container —
            without it a 60k-line diff builds the full DOM and freezes the renderer. */}
          <Virtualizer className="h-full min-h-0 overflow-auto scrollbar-editor">
            <PierreEditableFileDiff
              key={workingDocumentId}
              {...notes.fileDiffProps}
              workingDocumentId={workingDocumentId}
              onSave={onSave}
              onAddNote={notes.addNoteAtSelection}
              fileDiff={editable.fileDiff}
              options={editable.options}
              edit={edit}
              renderHeaderMetadata={headerActions ? () => headerActions : undefined}
            />
            <PierreFileDiffNavigation
              nativeFileDiffRef={nativeFileDiffRef}
              shortcutTargetRef={containerRef}
              fileDiff={editable.fileDiff}
            />
          </Virtualizer>
        </div>
      </EditProvider>
    </PierreDiffProvider>
  )
}
