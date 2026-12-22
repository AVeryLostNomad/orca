import type { WorkingDocument } from '@/store/slices/editor/working-document'
import { ExternalFileChangeBanner } from './ExternalFileChangeBanner'
import { useCustomEditorMerging } from '../plugin-editors/use-custom-editor-outside-merge'

/** The external-change banner, hidden only while a custom editor is merging the change itself. */
export function CustomEditorExternalChangeBanner({
  fileId,
  ...banner
}: {
  fileId: string
  document: WorkingDocument
  currentContent: string
}): React.JSX.Element | null {
  return useCustomEditorMerging(fileId) ? null : <ExternalFileChangeBanner {...banner} />
}
