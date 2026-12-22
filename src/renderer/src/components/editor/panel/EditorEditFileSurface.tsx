import { useMemo } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import type { MarkdownViewMode, OpenFile } from '@/store/slices/editor/types/open-file'
import type { PendingEditorReveal } from '@/store/slices/editor/types/pending-editor-reveal'
import type { GitStatusEntry } from '../../../../../shared/git/status/git-status-types'
import { ChangesModeView } from './ChangesModeView'
import { ConflictBanner, ConflictPlaceholderView } from '../conflict-review/ConflictComponents'
import {
  CsvViewer,
  CsvPagedViewer,
  ImageViewer,
  IpynbViewer,
  MermaidViewer,
  MonacoEditor
} from '../editor-lazy-views'
import type { useEditorConflictNavigation } from '../conflict-review/useEditorConflictNavigation'
import { EditorFileLoadErrorView } from '../loading/EditorFileLoadErrorView'
import { RecoverableRenderErrorBoundary } from '../../error-boundaries/RecoverableRenderErrorBoundary'
import {
  HOST_STARTED,
  USER_RETRY,
  type FileContent,
  type ReloadContentOptions,
  type DiffContent
} from '../loading/editor-panel-content-types'
import { CustomEditorExternalChangeBanner } from '../external-changes/CustomEditorExternalChangeBanner'
import { PluginFileTypeSuggestion } from '../plugin-editors/PluginFileTypeSuggestion'
import type { useMarkdownDocuments } from '../markdown/documents/useMarkdownDocuments'
import { EditorBinaryFileSurface } from './EditorBinaryFileSurface'
import { EditorMarkdownFileSurface } from './EditorMarkdownFileSurface'
import type { MarkdownRenderState } from '../markdown/render-mode/markdown-render-mode'
import type { ActivePluginCustomEditor } from '@/store/plugins/file-editors/plugin-custom-editors'
import { PluginEditorSourceFallbackNotice } from '../plugin-editors/PluginEditorNeedsDesktopNotice'
import PluginCustomEditorFrame from '../plugin-editors/PluginCustomEditorFrame'
import PluginBytesCustomEditorSurface from '../plugin-editors/PluginBytesCustomEditorSurface'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import type { WorkingDocument } from '@/store/slices/editor/working-document'
import { getEditorGitBaselineScope } from '../view-mode/editor-panel-file-mode'
import { getTrustedEditorGitBaseline } from '../editor-git-baseline'

const ignoreChange = (_content: string): void => {}
const noopEditorSave = async (): Promise<boolean> => false

type MarkdownDocumentsController = ReturnType<typeof useMarkdownDocuments>

export function EditorEditFileSurface({
  activeFile,
  workingDocument,
  viewStateScopeId,
  editorViewStateKey,
  diffViewStateKey,
  pdfViewStateKey,
  pdfPreferenceKey,
  fileContent,
  diffContent,
  editBuffer,
  activeConflictEntry,
  monacoLanguage,
  isMarkdown,
  isMermaid,
  isSvg = false,
  isCsv,
  isNotebook,
  customEditor,
  mdViewMode,
  inlineMarkdownRenderState,
  isChangesMode,
  sideBySide,
  showMarkdownTableOfContents,
  showMarkdownFrontmatter,
  onCloseMarkdownTableOfContents,
  markdownAnnotationsEnabled,
  pendingEditorReveal,
  markdownDocuments,
  getConflictNavigation,
  getMarkdownSourceLineOffset,
  handleContentChange,
  handleDirtyStateHint,
  handleSave,
  reloadContent
}: {
  activeFile: OpenFile
  workingDocument?: WorkingDocument
  viewStateScopeId: string
  editorViewStateKey: string
  diffViewStateKey: string
  pdfViewStateKey: string
  pdfPreferenceKey: string
  fileContent: FileContent | undefined
  diffContent: Exclude<DiffContent, { kind: 'error' }> | undefined
  editBuffer: string | undefined
  activeConflictEntry: GitStatusEntry | null
  monacoLanguage: string
  isMarkdown: boolean
  isMermaid: boolean
  isSvg?: boolean
  isCsv: boolean
  isNotebook: boolean
  customEditor?: ActivePluginCustomEditor | null
  mdViewMode: MarkdownViewMode
  inlineMarkdownRenderState: MarkdownRenderState | null
  isChangesMode: boolean
  sideBySide: boolean
  showMarkdownTableOfContents: boolean
  showMarkdownFrontmatter: boolean
  onCloseMarkdownTableOfContents: () => void
  markdownAnnotationsEnabled: boolean
  pendingEditorReveal: PendingEditorReveal | null
  markdownDocuments: MarkdownDocumentsController
  getConflictNavigation: ReturnType<typeof useEditorConflictNavigation>
  getMarkdownSourceLineOffset: (frontMatterRaw: string) => number
  handleContentChange: (content: string) => void
  handleDirtyStateHint: (dirty: boolean) => void
  handleSave: () => Promise<boolean>
  reloadContent: (file: OpenFile, options?: ReloadContentOptions) => void
}): React.JSX.Element {
  const t = useTranslate()
  const viewStateOwner = useMemo(
    () => ({ fileId: activeFile.id, tabId: viewStateScopeId }),
    [activeFile.id, viewStateScopeId]
  )
  const baselineScope = useAppStoreFields(['worktreesByRepo', 'repos'], (state) =>
    getEditorGitBaselineScope(state, activeFile)
  )
  const gitBaseline = useMemo(
    () => getTrustedEditorGitBaseline(diffContent, baselineScope),
    [diffContent, baselineScope]
  )
  if (activeFile.conflict?.kind === 'conflict-placeholder') {
    return <ConflictPlaceholderView file={activeFile} />
  }
  const loading = (
    <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
      {t('auto.components.editor.EditorContent.b2735221f5', 'Loading...')}
    </div>
  )
  if (!fileContent) {
    return loading
  }
  if (fileContent.csvPreview) {
    return (
      <CsvPagedViewer
        key={activeFile.id}
        file={fileContent.csvPreview}
        preferenceKey={pdfPreferenceKey}
        filePath={activeFile.filePath}
        onReload={() => reloadContent(activeFile)}
      />
    )
  }
  if (fileContent.loadError) {
    return (
      <EditorFileLoadErrorView
        message={fileContent.loadError}
        code={fileContent.loadErrorCode}
        worktreeId={activeFile.worktreeId}
        onRetry={() => reloadContent(activeFile, USER_RETRY)}
        onHostStarted={() => reloadContent(activeFile, HOST_STARTED)}
      />
    )
  }
  if (customEditor?.contentKind === 'bytes') {
    return (
      <PluginBytesCustomEditorSurface
        key={`${activeFile.id}\u0000${customEditor.key}`}
        editor={customEditor}
        file={activeFile}
        fileContent={fileContent}
        onSave={handleSave}
        reloadContent={reloadContent}
      />
    )
  }
  if (fileContent.isBinary) {
    return (
      <EditorBinaryFileSurface
        activeFile={activeFile}
        workingDocument={workingDocument}
        viewStateScopeId={viewStateScopeId}
        viewStateOwner={viewStateOwner}
        pdfViewStateKey={pdfViewStateKey}
        pdfPreferenceKey={pdfPreferenceKey}
        fileContent={fileContent}
        reloadContent={reloadContent}
      />
    )
  }

  // Why: cached panel content can outlive its document, whose text a remount is still reading.
  if (
    workingDocument &&
    (workingDocument.loadState !== 'ready' || workingDocument.content === undefined)
  ) {
    return loading
  }

  const currentContent = workingDocument?.content ?? editBuffer ?? fileContent.content
  const externalChangeBanner =
    workingDocument?.externalMutation === 'changed' ? (
      <CustomEditorExternalChangeBanner
        fileId={activeFile.id}
        document={workingDocument}
        currentContent={currentContent}
      />
    ) : null

  if (isChangesMode) {
    const changesView = (
      <ChangesModeView
        activeFile={activeFile}
        workingDocument={workingDocument}
        dc={diffContent}
        modifiedContent={currentContent}
        activeConflictEntry={activeConflictEntry}
        resolvedLanguage={monacoLanguage}
        sideBySide={sideBySide}
        viewStateScopeId={viewStateScopeId}
        diffViewStateKey={diffViewStateKey}
        onSave={isMarkdown ? markdownDocuments.mdSave : handleSave}
      />
    )
    // ChangesModeView sizes itself with flex-1, which a block parent ignores.
    return externalChangeBanner ? (
      <div className="flex flex-1 min-h-0 flex-col">
        {externalChangeBanner}
        <div className="flex min-h-0 flex-1 flex-col">{changesView}</div>
      </div>
    ) : (
      changesView
    )
  }

  // Remount per pane/path so cleanup snapshots scroll instead of reusing an instance across files.
  const monacoRemountKey = `${viewStateScopeId}\u0000${activeFile.filePath}`
  const matchedReveal = matchesPendingEditorReveal(
    pendingEditorReveal,
    activeFile,
    viewStateScopeId
  )
    ? pendingEditorReveal
    : null
  const monacoEditor = (
    // Contain Monaco initialization errors to this pane; retry remounts the editor.
    <RecoverableRenderErrorBoundary
      boundaryId="editor.monaco"
      surface="code-editor"
      resetKey={monacoRemountKey}
    >
      <MonacoEditor
        key={monacoRemountKey}
        fileId={activeFile.id}
        workingDocumentId={workingDocument?.id}
        filePath={activeFile.filePath}
        noteSource={activeFile}
        viewStateKey={editorViewStateKey}
        viewStateId={viewStateScopeId}
        relativePath={activeFile.relativePath}
        content={currentContent}
        language={monacoLanguage}
        gitBaseline={gitBaseline}
        // Read-only tabs no-op change/save callbacks so no edit, dirty state, or write can occur.
        readOnly={activeFile.readOnly === true || !workingDocument?.writable}
        liveTail={activeFile.liveTail === true}
        onContentChange={activeFile.readOnly === true ? ignoreChange : handleContentChange}
        onSave={
          activeFile.readOnly === true
            ? noopEditorSave
            : isMarkdown
              ? markdownDocuments.mdSave
              : handleSave
        }
        worktreeId={activeFile.worktreeId}
        markdownAnnotationsEnabled={markdownAnnotationsEnabled && isMarkdown}
        conflictDecorationsEnabled={activeFile.conflict?.conflictStatus === 'unresolved'}
        revealLine={matchedReveal?.line}
        revealColumn={matchedReveal?.column}
        revealMatchLength={matchedReveal?.matchLength}
        markdownDocuments={isMarkdown ? markdownDocuments.markdownDocuments : undefined}
      />
    </RecoverableRenderErrorBoundary>
  )

  const editorSurface = customEditor ? (
    <PluginCustomEditorFrame
      key={`${activeFile.id}\u0000${customEditor.key}`}
      editor={customEditor}
      fileId={activeFile.id}
      content={currentContent}
      readOnly={activeFile.readOnly === true}
      onContentChange={handleContentChange}
      onSave={handleSave}
      onDirtyHint={handleDirtyStateHint}
    />
  ) : isMarkdown ? (
    <EditorMarkdownFileSurface
      activeFile={activeFile}
      workingDocumentId={workingDocument?.id}
      documentRevision={workingDocument?.revision}
      viewStateScopeId={viewStateScopeId}
      editorViewStateKey={editorViewStateKey}
      currentContent={currentContent}
      mdViewMode={mdViewMode}
      inlineMarkdownRenderState={inlineMarkdownRenderState}
      showMarkdownTableOfContents={showMarkdownTableOfContents}
      showMarkdownFrontmatter={showMarkdownFrontmatter}
      onCloseMarkdownTableOfContents={onCloseMarkdownTableOfContents}
      markdownAnnotationsEnabled={markdownAnnotationsEnabled}
      markdownDocuments={markdownDocuments}
      getMarkdownSourceLineOffset={getMarkdownSourceLineOffset}
      handleContentChange={handleContentChange}
      monacoEditor={monacoEditor}
    />
  ) : isSvg && mdViewMode === 'rich' ? (
    <ImageViewer
      key={activeFile.id}
      svgSource={currentContent}
      filePath={activeFile.filePath}
      mimeType="image/svg+xml"
      panZoomCacheKey={`${editorViewStateKey}:svg`}
      viewStateOwner={viewStateOwner}
    />
  ) : isMermaid && mdViewMode === 'rich' ? (
    <MermaidViewer
      key={activeFile.id}
      content={currentContent}
      scrollCacheKey={`${editorViewStateKey}:mermaid-diagram`}
    />
  ) : isCsv && mdViewMode === 'rich' ? (
    <CsvViewer
      key={activeFile.id}
      content={currentContent}
      filePath={activeFile.filePath}
      worktreeId={activeFile.worktreeId}
      runtimeEnvironmentId={activeFile.runtimeEnvironmentId}
      preferenceKey={pdfPreferenceKey}
      viewStateKey={`${editorViewStateKey}:csv`}
      viewStateOwner={viewStateOwner}
      workingDocumentId={workingDocument?.id}
      documentRevision={workingDocument?.revision}
      isDirty={workingDocument?.isDirty ?? activeFile.isDirty}
      onContentChange={activeFile.readOnly ? undefined : handleContentChange}
      onSave={activeFile.readOnly ? undefined : handleSave}
    />
  ) : isNotebook && mdViewMode === 'rich' ? (
    <IpynbViewer
      key={activeFile.id}
      content={currentContent}
      fileId={activeFile.id}
      workingDocumentId={workingDocument?.id}
      documentRevision={workingDocument?.revision}
      filePath={activeFile.filePath}
      worktreeId={activeFile.worktreeId}
      scrollCacheKey={`${editorViewStateKey}:notebook`}
      onContentChange={handleContentChange}
      onSave={handleSave}
    />
  ) : (
    monacoEditor
  )

  return (
    <div className="flex flex-1 min-h-0 flex-col">
      {externalChangeBanner}
      {customEditor ? null : (
        <PluginEditorSourceFallbackNotice fileId={activeFile.id} filePath={activeFile.filePath} />
      )}
      {customEditor ? null : (
        <PluginFileTypeSuggestion
          filePath={activeFile.filePath}
          purpose={monacoLanguage === 'plaintext' ? 'open' : 'editor'}
        />
      )}
      {activeFile.conflict && (
        <ConflictBanner
          file={activeFile}
          entry={activeConflictEntry}
          conflictNavigation={getConflictNavigation(activeFile, currentContent, viewStateScopeId)}
        />
      )}
      <div className="min-h-0 flex-1 relative">{editorSurface}</div>
    </div>
  )
}

function matchesPendingEditorReveal(
  reveal: PendingEditorReveal | null,
  file: Pick<OpenFile, 'id' | 'filePath'>,
  viewStateId: string
): reveal is PendingEditorReveal {
  const sameView = reveal !== null && (!reveal.viewStateId || reveal.viewStateId === viewStateId)
  return sameView && (reveal.fileId ? reveal.fileId === file.id : reveal.filePath === file.filePath)
}
