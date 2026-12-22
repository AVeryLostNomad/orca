import { DiffTooLargeNotice } from '../diff/large-files/DiffTooLargeNotice'
import { useTranslate } from '@/i18n/use-translate'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import type { GitDiffResult } from '../../../../../shared/git/diff/git-diff-compare-types'
import { ImageDiffViewer, MarkdownPreview, PierreFileDiff } from '../editor-lazy-views'
import { ExternalFileChangeBanner } from '../external-changes/ExternalFileChangeBanner'
import { MarkdownPreviewSizeGate } from '../markdown-preview/render-tree/MarkdownPreviewSizeGate'
import type { useMarkdownDocuments } from '../markdown/documents/useMarkdownDocuments'
import type { WorkingDocument } from '@/store/slices/editor/working-document'
import type { FileContent } from '../loading/editor-panel-content-types'
import { EditorFileLoadErrorView } from '../loading/EditorFileLoadErrorView'
import { detectLanguage } from '../../../../../shared/editor-language/editor-language-detect'

type MarkdownDocumentsController = ReturnType<typeof useMarkdownDocuments>

export function EditorDiffFileSurface({
  activeFile,
  workingDocument,
  fileContent,
  onSave,
  diffContent,
  editBuffer,
  sideBySide,
  viewStateScopeId,
  diffViewStateKey,
  mdViewMode,
  isMarkdown,
  showMarkdownTableOfContents,
  onCloseMarkdownTableOfContents,
  markdownAnnotationsEnabled,
  markdownDocuments,
  reloadContent
}: {
  activeFile: OpenFile
  workingDocument?: WorkingDocument
  fileContent?: FileContent
  onSave: () => Promise<boolean>
  diffContent: GitDiffResult | undefined
  editBuffer: string | undefined
  sideBySide: boolean
  viewStateScopeId: string
  diffViewStateKey: string
  mdViewMode: 'source' | 'preview' | 'rich'
  isMarkdown: boolean
  showMarkdownTableOfContents: boolean
  onCloseMarkdownTableOfContents: () => void
  markdownAnnotationsEnabled: boolean
  markdownDocuments: MarkdownDocumentsController
  reloadContent: (file: OpenFile) => void
}): React.JSX.Element {
  const t = useTranslate()
  if (!diffContent) {
    return (
      <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
        {t('auto.components.editor.EditorContent.c88c73a0d3', 'Loading diff...')}
      </div>
    )
  }

  const isEditable =
    activeFile.diffSource === 'unstaged' &&
    workingDocument?.loadState === 'ready' &&
    workingDocument.writable
  if (diffContent.kind === 'binary') {
    if (diffContent.tooLarge) {
      return <DiffTooLargeNotice forConnection={diffContent.tooLargeForConnection} />
    }
    if (diffContent.isImage) {
      return (
        <ImageDiffViewer
          originalContent={diffContent.originalContent}
          modifiedContent={diffContent.modifiedContent}
          filePath={activeFile.relativePath}
          mimeType={diffContent.mimeType}
          sideBySide={sideBySide}
        />
      )
    }
    return (
      <div className="flex h-full items-center justify-center px-6 text-center">
        <div className="space-y-2">
          <div className="text-sm font-medium text-foreground">
            {t('auto.components.editor.EditorContent.78541e254e', 'Binary file changed')}
          </div>
          <div className="text-xs text-muted-foreground">
            {activeFile.diffSource === 'branch'
              ? t(
                  'auto.components.editor.EditorContent.3c6e71df22',
                  'Text diff is unavailable for this file in branch compare.'
                )
              : t(
                  'auto.components.editor.EditorContent.8a0898ae4c',
                  'Text diff is unavailable for this file.'
                )}
          </div>
        </div>
      </div>
    )
  }
  if (fileContent?.loadError) {
    return (
      <EditorFileLoadErrorView
        message={fileContent.loadError}
        onRetry={() => reloadContent(activeFile)}
      />
    )
  }

  const modifiedDiffContent = workingDocument?.content ?? editBuffer ?? diffContent.modifiedContent
  const externalChangeBanner =
    workingDocument?.externalMutation === 'changed' ? (
      <ExternalFileChangeBanner document={workingDocument} currentContent={modifiedDiffContent} />
    ) : null

  if (
    isMarkdown &&
    mdViewMode === 'preview' &&
    diffContent.largeDiffRenderLimit?.limited !== true
  ) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        {externalChangeBanner}
        <div className="border-b border-border/60 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          {/* Markdown previews show the modified side because they cannot represent both additions and deletions. */}
          {t(
            'auto.components.editor.EditorContent.9640d1d3db',
            'Previewing the modified version of this diff. Switch to source mode to inspect changes.'
          )}
        </div>
        <div className="min-h-0 flex-1">
          <MarkdownPreviewSizeGate content={modifiedDiffContent} isDiff>
            <MarkdownPreview
              key={`${viewStateScopeId}:${diffViewStateKey}`}
              content={modifiedDiffContent}
              filePath={activeFile.filePath}
              sourceFileId={activeFile.id}
              sourceWorktreeId={activeFile.worktreeId}
              sourceRelativePath={activeFile.relativePath}
              sourceRuntimeEnvironmentId={activeFile.runtimeEnvironmentId}
              scrollCacheKey={`${diffViewStateKey}:preview`}
              showTableOfContents={showMarkdownTableOfContents}
              onCloseTableOfContents={onCloseMarkdownTableOfContents}
              markdownAnnotationsEnabled={markdownAnnotationsEnabled}
              {...markdownDocuments.previewProps}
            />
          </MarkdownPreviewSizeGate>
        </div>
      </div>
    )
  }

  const diffReloadNonce = activeFile.diffContentReloadNonce ?? 0
  const diffViewer = (
    <PierreFileDiff
      // Why: key off the reload nonce so refreshed blobs remount cleanly; content identity is handled via cacheKey.
      key={`${viewStateScopeId}:${diffReloadNonce}`}
      scrollKey={diffViewStateKey}
      originalContent={diffContent.originalContent}
      modifiedContent={modifiedDiffContent}
      originalReadState={diffContent.originalReadState}
      modifiedReadState={diffContent.modifiedReadState}
      relativePath={activeFile.relativePath}
      language={detectLanguage(activeFile.relativePath)}
      sideBySide={sideBySide}
      worktreeId={activeFile.worktreeId}
      noteSource={activeFile}
      largeDiffRenderLimit={diffContent.largeDiffRenderLimit}
      workingDocumentId={isEditable ? workingDocument?.id : undefined}
      onSave={isEditable ? onSave : undefined}
    />
  )
  if (workingDocument?.externalMutation !== 'changed') {
    return diffViewer
  }
  return (
    // The parent is not flex; h-full prevents zero-height collapse.
    <div className="flex h-full min-h-0 flex-col">
      {externalChangeBanner}
      <div className="flex min-h-0 flex-1 flex-col">{diffViewer}</div>
    </div>
  )
}
