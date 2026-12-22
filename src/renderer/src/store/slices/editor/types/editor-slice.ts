import type { EditorViewState } from '../presentation/editor-view-state'
import type { ExplorerDirState } from '../explorer/explorer-dir-state'
import type { RightSidebarState } from '../../right-sidebar/right-sidebar-state'
import type { EditorFilesSlice } from './editor-files-slice'
import type { EditorGitSlice } from './editor-git-slice'
import type { WorkingDocumentState } from '../working-document-state'

export type EditorSlice = WorkingDocumentState &
  EditorViewState &
  ExplorerDirState &
  RightSidebarState &
  EditorFilesSlice &
  EditorGitSlice
