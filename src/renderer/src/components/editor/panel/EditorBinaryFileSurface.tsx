import type { ComponentProps } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import type { WorkingDocument } from '@/store/slices/editor/working-document'
import { BinaryFileDefaultAppButton } from '../document-media/BinaryFileDefaultAppButton'
import { ImageViewer, MediaViewer } from '../editor-lazy-views'
import { ExternalFileChangeBanner } from '../external-changes/ExternalFileChangeBanner'
import type { FileContent, ReloadContentOptions } from '../loading/editor-panel-content-types'
import { PluginEditorSourceFallbackNotice } from '../plugin-editors/PluginEditorNeedsDesktopNotice'
import { PluginFileTypeSuggestion } from '../plugin-editors/PluginFileTypeSuggestion'

export function EditorBinaryFileSurface({
  activeFile,
  workingDocument,
  viewStateScopeId,
  viewStateOwner,
  pdfViewStateKey,
  pdfPreferenceKey,
  fileContent,
  reloadContent
}: {
  activeFile: OpenFile
  workingDocument?: WorkingDocument
  viewStateScopeId: string
  viewStateOwner: ComponentProps<typeof ImageViewer>['viewStateOwner']
  pdfViewStateKey: string
  pdfPreferenceKey: string
  fileContent: FileContent
  reloadContent: (file: OpenFile, options?: ReloadContentOptions) => void
}): React.JSX.Element {
  const t = useTranslate()
  if (fileContent.mediaUrl && !fileContent.isImage) {
    return (
      <MediaViewer
        key={`${viewStateScopeId}\u0000${fileContent.mediaUrl}`}
        worktreeId={activeFile.worktreeId}
        src={fileContent.mediaUrl}
        mimeType={fileContent.mimeType ?? 'video/mp4'}
        filePath={activeFile.filePath}
        playbackCacheKey={pdfViewStateKey}
        viewStateOwner={viewStateOwner}
        source={fileContent.byteSource}
      />
    )
  }
  if (fileContent.isImage) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        {workingDocument?.externalMutation === 'changed' ? (
          <ExternalFileChangeBanner
            document={workingDocument}
            currentContent=""
            reloadBinary={() => reloadContent(activeFile)}
          />
        ) : null}
        <div className="min-h-0 flex-1">
          <ImageViewer
            content={fileContent.content}
            src={fileContent.mediaUrl}
            byteSize={fileContent.size}
            filePath={activeFile.filePath}
            mimeType={fileContent.mimeType}
            preferenceKey={pdfPreferenceKey}
            scrollCacheKey={pdfViewStateKey}
            panZoomCacheKey={pdfViewStateKey}
            viewStateOwner={viewStateOwner}
            focusPane={{ file: activeFile, viewStateId: viewStateScopeId }}
            editFileId={activeFile.readOnly === true ? null : activeFile.id}
          />
        </div>
      </div>
    )
  }
  return (
    <div className="flex h-full flex-col">
      <PluginEditorSourceFallbackNotice fileId={activeFile.id} filePath={activeFile.filePath} />
      <PluginFileTypeSuggestion filePath={activeFile.filePath} />
      <div className="flex flex-1 flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
        {t('auto.components.editor.EditorContent.b9de81ba52', 'Binary file — cannot display')}
        {fileContent.byteSource && (
          <BinaryFileDefaultAppButton key={activeFile.id} source={fileContent.byteSource} />
        )}
      </div>
    </div>
  )
}
