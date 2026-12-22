import { Suspense, type JSX, type Ref } from 'react'
import type { ArtifactRequestSource } from '@/components/artifacts/artifact-publish-flow'
import { useAppStore } from '@/store/index'
import { findFirstIndexedWorktree } from '@/lib/workspace/ownership/worktree-runtime-owner-index'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import { EditableMonacoProvider } from '../monaco/editable-monaco-context'
import { EditorContent } from '../EditorContent'
import { EditorPanelHeader } from './header/EditorPanelHeader'
import { UntitledFileRenameDialog } from './untitled-rename/UntitledFileRenameDialog'
import type { getEditorPanelRenderModel } from './editor-panel-render-model'
import type {
  DiffContent,
  FileContent,
  ReloadContentOptions
} from '../loading/editor-panel-content-types'
import type { EditorToggleValue } from '../view-mode/EditorViewToggle'
import { shouldShowEditorPanelHeader } from './header/editor-header'
import { getUntitledFileRoot } from './untitled-rename/untitled-file-rename-path'
import { useTranslate } from '@/i18n/use-translate'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import type { EditorReloadUi } from '../external-changes/reload-from-disk/editor-reload-from-disk-feedback'
import type { WorkingDocumentId } from '@/store/slices/editor/working-document'

type EditorPanelRenderModel = ReturnType<typeof getEditorPanelRenderModel>

type EditorPanelShellProps = {
  panelRef: Ref<HTMLDivElement>
  activeFile: OpenFile
  activeViewStateId: string | null | undefined
  isVisible: boolean
  model: EditorPanelRenderModel
  copiedPathVisible: boolean
  showMarkdownTableOfContents: boolean
  canShowMarkdownFrontmatterToggle: boolean
  markdownFrontmatterVisible: boolean
  sideBySide: boolean
  openFiles: OpenFile[]
  fileContents: Record<string, FileContent>
  diffContents: Record<string, DiffContent>
  documentContentByTab: Record<string, string>
  pendingEditorReveal: ReturnType<typeof useAppStore.getState>['pendingEditorReveal']
  renameDialogFile: OpenFile | null
  renameError: string | null
  disableRenameBrowse: boolean
  onCopyPath: () => void
  onCopyDiffModifiedContents?: () => Promise<void>
  onOpenDiffTargetFile: (preferredMarkdownViewMode?: 'rich') => void
  onOpenPreview: () => void
  onOpenMarkdownPreview: () => void
  onToggleSideBySide: () => void
  onEditorToggleChange: (next: EditorToggleValue) => void
  onToggleMarkdownTableOfContents: () => void
  onToggleMarkdownFrontmatter: () => void
  onExportMarkdownToPdf: () => void
  createArtifactRequest?: ArtifactRequestSource
  onContentChange: (content: string) => void
  onContentChangeForFile: (file: OpenFile, content: string) => void
  /** An edit the document's text does not hold yet, such as a custom editor's debounced one. */
  onDirtyStateHint: (dirty: boolean) => void
  onSave: () => Promise<boolean>
  onSaveForDocument: (documentId: WorkingDocumentId | null) => Promise<boolean>
  onReloadContent: (file: OpenFile, options?: ReloadContentOptions) => void
  onReloadFromDisk: (ui?: EditorReloadUi) => void
  onCloseMarkdownTableOfContents: () => void
  onCloseRenameDialog: () => void
  onRenameConfirm: (newRelPath: string) => Promise<void>
  markdownAnnotationsEnabled: boolean
}

export function EditorPanelShell({
  panelRef,
  activeFile,
  activeViewStateId,
  isVisible,
  model,
  copiedPathVisible,
  showMarkdownTableOfContents,
  canShowMarkdownFrontmatterToggle,
  markdownFrontmatterVisible,
  sideBySide,
  openFiles,
  fileContents,
  diffContents,
  documentContentByTab,
  pendingEditorReveal,
  renameDialogFile,
  renameError,
  disableRenameBrowse,
  onCopyPath,
  onCopyDiffModifiedContents,
  onOpenDiffTargetFile,
  onOpenPreview,
  onOpenMarkdownPreview,
  onToggleSideBySide,
  onEditorToggleChange,
  onToggleMarkdownTableOfContents,
  onToggleMarkdownFrontmatter,
  onExportMarkdownToPdf,
  createArtifactRequest,
  onContentChange,
  onContentChangeForFile,
  onDirtyStateHint,
  onSave,
  onSaveForDocument,
  onReloadContent,
  onReloadFromDisk,
  onCloseMarkdownTableOfContents,
  onCloseRenameDialog,
  onRenameConfirm,
  markdownAnnotationsEnabled
}: EditorPanelShellProps): JSX.Element {
  const panel = (
    <div ref={panelRef} className="flex flex-col flex-1 min-w-0 min-h-0">
      {shouldShowEditorPanelHeader(activeFile, model.isCombinedDiff) && (
        <EditorPanelHeader
          activeFile={activeFile}
          copiedPathVisible={copiedPathVisible}
          isSingleDiff={model.isSingleDiff}
          isDiffSurface={model.isDiffSurface}
          isMarkdown={model.isMarkdown}
          isCsv={model.isCsv}
          isNotebook={model.isNotebook}
          isSvg={model.isSvg}
          customEditorTitles={model.customEditorTitles}
          hasEditorToggle={model.hasEditorToggle}
          availableEditorToggleModes={model.availableEditorToggleModes}
          effectiveToggleValue={model.effectiveToggleValue}
          canOpenPreview={model.canOpenPreview}
          canShowMarkdownPreview={model.canShowMarkdownPreview}
          canShowMarkdownTableOfContents={model.canShowMarkdownTableOfContents}
          isMarkdownTableOfContentsDisabled={model.isMarkdownTableOfContentsDisabled}
          shouldShowMarkdownExportAction={model.shouldShowMarkdownExportAction}
          canExportMarkdownToPdf={model.canExportMarkdownToPdf}
          showMarkdownTableOfContents={showMarkdownTableOfContents}
          canShowMarkdownFrontmatterToggle={canShowMarkdownFrontmatterToggle}
          markdownFrontmatterVisible={markdownFrontmatterVisible}
          sideBySide={sideBySide}
          openFileState={model.openFileState}
          onCopyPath={onCopyPath}
          onCopyDiffModifiedContents={onCopyDiffModifiedContents}
          onOpenDiffTargetFile={onOpenDiffTargetFile}
          onOpenPreview={onOpenPreview}
          onOpenMarkdownPreview={onOpenMarkdownPreview}
          onToggleSideBySide={onToggleSideBySide}
          onEditorToggleChange={onEditorToggleChange}
          onToggleMarkdownTableOfContents={onToggleMarkdownTableOfContents}
          onToggleMarkdownFrontmatter={onToggleMarkdownFrontmatter}
          onExportMarkdownToPdf={onExportMarkdownToPdf}
          createArtifactRequest={createArtifactRequest}
          onReloadFromDisk={onReloadFromDisk}
        />
      )}
      <Suspense fallback={<EditorLoadingFallback />}>
        <EditorContent
          activeFile={activeFile}
          isVisible={isVisible}
          viewStateScopeId={activeViewStateId ?? activeFile.id}
          fileContents={fileContents}
          diffContents={diffContents}
          editBuffers={documentContentByTab}
          openFiles={openFiles}
          worktreeEntries={model.worktreeEntries}
          resolvedLanguage={model.resolvedLanguage}
          isMarkdown={model.isMarkdown}
          isMermaid={model.isMermaid}
          isSvg={model.isSvg}
          isCsv={model.isCsv}
          isNotebook={model.isNotebook}
          customEditor={model.activeCustomEditor}
          mdViewMode={model.mdViewMode}
          inlineMarkdownRenderState={model.inlineMarkdownRenderState}
          isChangesMode={model.isDiffSurface && !model.isSingleDiff}
          sideBySide={sideBySide}
          pendingEditorReveal={pendingEditorReveal}
          handleContentChange={onContentChange}
          handleContentChangeForFile={onContentChangeForFile}
          handleDirtyStateHint={onDirtyStateHint}
          handleSave={onSave}
          handleSaveForDocument={onSaveForDocument}
          reloadContent={onReloadContent}
          showMarkdownTableOfContents={showMarkdownTableOfContents}
          showMarkdownFrontmatter={markdownFrontmatterVisible}
          onCloseMarkdownTableOfContents={onCloseMarkdownTableOfContents}
          markdownAnnotationsEnabled={markdownAnnotationsEnabled}
        />
      </Suspense>
      <UntitledFileRenameDialog
        open={renameDialogFile !== null}
        currentName={renameDialogFile?.relativePath ?? ''}
        worktreePath={
          renameDialogFile
            ? getUntitledFileRoot(
                renameDialogFile,
                findFirstIndexedWorktree(
                  selectWorktreesByRepo(useAppStore.getState()),
                  renameDialogFile.worktreeId
                )?.path
              )
            : ''
        }
        disableBrowse={disableRenameBrowse}
        externalError={renameError}
        onClose={onCloseRenameDialog}
        onConfirm={onRenameConfirm}
      />
    </div>
  )
  return <EditableMonacoProvider>{panel}</EditableMonacoProvider>
}

function EditorLoadingFallback(): JSX.Element {
  const t = useTranslate()
  return (
    <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
      {t('auto.components.editor.EditorPanelShell.e2c4dec350', 'Loading editor...')}
    </div>
  )
}
