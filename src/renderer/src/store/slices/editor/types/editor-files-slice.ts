import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import type { HttpLinkSourceOwner } from '@/lib/browser/navigation/http-link-routing'
import type { CheckRunDetailsTabPatch } from '@/components/editor/check-details/actions/check-run-details-tab'
import type {
  CombinedDiffAlternate,
  ConflictReviewEntry,
  ConflictReviewState,
  OpenCheckRunDetailsState
} from '../../../../../../shared/editor/views/editor-tab-view-types'
import type {
  GitBranchChangeEntry,
  GitBranchCompareSummary,
  GitCommitCompareSummary
} from '../../../../../../shared/git/diff/git-diff-compare-types'
import type { GitStatusEntry } from '../../../../../../shared/git/status/git-status-types'
import type { WorkspaceVisibleTabType } from '../../../../../../shared/workspace-layout/tab-groups/tab-types'
import type {
  BranchCompareLike,
  ClosedEditorTabSnapshot,
  CommitCompareLike,
  EditorOpenTargetOptions,
  EditorTabSelection,
  OpenFile
} from './open-file'
import type { StrandedEditorDrafts } from '@/lib/workspace/persistence/stranded-editor-drafts'
import type { PersistedOpenFile } from '../../../../../../shared/workspace-session/workspace-session-state-types'
import type { EditorOpenLinkIntent, EditorOpenResult } from './editor-open-link-intent'
import type {
  OpenFilePathRekey,
  RekeyOpenFilesResult,
  WorkingDocumentPathRekey
} from './open-file-path-rekey'
import type {
  RestoredEditorOwnerMigration,
  RestoredEditorOwnerResult
} from './restored-editor-owner'

export type OpenFileOptions = {
  placementWorkspaceId?: string
  executionHostId?: ExecutionHostId
  preview?: boolean
  targetGroupId?: string
  recordReplacedPreview?: boolean
  suppressActiveRuntimeFallback?: boolean
  forceContentReload?: boolean
  focusEditor?: boolean
  reopenId?: string
  selection?: EditorTabSelection
  /** Navigation should skip a reveal if a delayed open lost the active selection. */
  requireSelectionForResult?: boolean
  /** Where in its group a reopened tab goes back to, when the open makes a new tab. */
  groupIndex?: number
  /** Skip unified-tab creation; the caller owns the surface (workspace notes pane). */
  suppressUnifiedTab?: boolean
}

export type EditorFilesSlice = {
  openFiles: OpenFile[]
  /** Unsaved drafts of workspaces gone at startup; kept until a live untitled tab holds them. */
  strandedEditorDrafts: StrandedEditorDrafts
  /** Forget stranded drafts whose text a recovered tab now holds. */
  settleRecoveredStrandedEditorDrafts: (recovered: ReadonlySet<PersistedOpenFile>) => void
  activeFileId: string | null
  activeFileIdByWorktree: Record<string, string | null>
  activeTabTypeByWorktree: Record<string, WorkspaceVisibleTabType>
  activeTabType: WorkspaceVisibleTabType
  setActiveTabType: (type: WorkspaceVisibleTabType, worktreeId: string | null) => void
  /** Opens synchronously unless local file identity needs verification. */
  openFile: (
    file: Omit<OpenFile, 'id' | 'isDirty'>,
    options?: OpenFileOptions
  ) => string | Promise<string | undefined>
  /** Open captured link intent; null on refusal. onShown receives actual view after drawing, which requires main frame in layout-owner builds. */
  openFileForLink: (
    file: Omit<OpenFile, 'id' | 'isDirty'>,
    options: Omit<OpenFileOptions, 'targetGroupId' | 'focusEditor' | 'selection'> | undefined,
    intent: EditorOpenLinkIntent | null,
    onShown?: (result: EditorOpenResult | null) => void,
    isCurrentRequest?: () => boolean
  ) => EditorOpenResult | null | Promise<EditorOpenResult | null>
  openNewMarkdownInActiveWorkspace: (groupId: string) => Promise<void>
  openNewScratchFileInActiveWorkspace: (groupId: string) => Promise<void>
  acquireEditorFileOperationProvenance: (
    file: OpenFile,
    selected?: OpenFile['operationProvenance']
  ) => OpenFile & {
    operationProvenance: NonNullable<OpenFile['operationProvenance']>
  }
  /** Creates a plugin's new-file type at the active workspace root and opens it. */
  openNewPluginFileInActiveWorkspace: (
    newFile: { pluginKey: string; id: string; title: string; extension: string },
    groupId?: string
  ) => Promise<void>
  /** Opens an empty `untitled<extension>` at the active workspace root. */
  openBlankFileInActiveWorkspace: (extension: string) => Promise<void>
  // Why: sequences openFile/setMarkdownViewMode/reveal around an async Monaco remount. See docs/markdown-internal-link-opening-design.md.
  activateMarkdownLink: (
    rawHref: string | undefined,
    ctx: {
      sourceFilePath: string
      worktreeId: string
      worktreeRoot: string | null
      runtimeEnvironmentId?: string | null
      sourceOwner?: HttpLinkSourceOwner
    }
  ) => Promise<void>
  openMarkdownPreview: (
    file: Pick<
      OpenFile,
      | 'filePath'
      | 'relativePath'
      | 'worktreeId'
      | 'language'
      | 'runtimeEnvironmentId'
      | 'externalSshTargetId'
    > &
      Partial<Pick<OpenFile, 'terminalArtifactGrantId' | 'readOnly' | 'operationProvenance'>>,
    options?: {
      anchor?: string | null
      targetGroupId?: string
      sourceFileId?: string
      placementWorkspaceId?: string
      /** A link's captured intent: placed beside its source like an editor link open; refused opens nothing. */
      linkIntent?: EditorOpenLinkIntent | null
    }
  ) => boolean
  makePreviewFilePermanent: (fileId: string, tabId?: string) => void
  pinFile: (fileId: string, tabId?: string) => void
  /** captureRecentlyClosed false keeps a cleanup close out of the reopen stack; dirty working documents outlive their last tab. */
  closeFile: (
    fileId: string,
    opts?: {
      captureRecentlyClosed?: boolean
      placementWorkspaceId?: string
      discardUnsavedDraft?: boolean
    }
  ) => void
  closeAllFiles: () => void
  /** Most recently closed editor tabs per worktree (for Cmd/Ctrl+Shift+T). */
  recentlyClosedEditorTabsByWorktree: Record<string, ClosedEditorTabSnapshot[]>
  reopenClosedEditorTab: (worktreeId: string) => boolean
  /** Activation uses the file's workspace unless a target is supplied; global selection
   *  moves only when that workspace is active. */
  setActiveFile: (fileId: string, targetWorktreeId?: string) => void
  /** Host grant for a file outside every workspace; grants lapse, so reads and saves renew them. */
  setTerminalArtifactGrant: (fileId: string, grantId: string) => void
  clearUntitled: (fileId: string) => void
  /** Atomically migrate path/ID-keyed editor state without close/reopen; stale/colliding moves leave state unchanged. */
  rekeyOpenFilesForPathChange: (args: {
    rekeys: readonly OpenFilePathRekey[]
    /** Includes retained combined-only documents that have no ordinary OpenFile. */
    documentRekeys?: readonly WorkingDocumentPathRekey[]
    /** When set, dirty autosave-capable destinations get move-echo provenance + a synchronous autosave gate so the watcher can content-verify the echo. */
    moveOperationId?: string
  }) => RekeyOpenFilesResult
  setRestoredEditorOwnerMigrationPending: (fileId: string, pending: boolean) => boolean
  reparentRestoredEditorFileOwner: (args: RestoredEditorOwnerMigration) => RestoredEditorOwnerResult
  openDiff: (
    worktreeId: string,
    filePath: string,
    relativePath: string,
    language: string,
    staged: boolean,
    options?: EditorOpenTargetOptions & { selection?: EditorTabSelection; oldPath?: string }
  ) => void
  openBranchDiff: (
    worktreeId: string,
    worktreePath: string,
    entry: GitBranchChangeEntry,
    compare: BranchCompareLike,
    language: string,
    options?: EditorOpenTargetOptions
  ) => void
  openCommitDiff: (
    worktreeId: string,
    worktreePath: string,
    entry: GitBranchChangeEntry,
    compare: CommitCompareLike,
    language: string,
    options?: EditorOpenTargetOptions
  ) => void
  openAllDiffs: (
    worktreeId: string,
    worktreePath: string,
    alternate?: CombinedDiffAlternate,
    areaFilter?: string,
    entriesSnapshot?: GitStatusEntry[],
    options?: EditorOpenTargetOptions & {
      /** Only uncommitted changes, in their own tab ("Uncommitted Changes"). */
      uncommittedOnly?: boolean
      /** Uncommitted + branch; falls back to uncommittedOnly when branch compare is not ready. */
      wholeScope?: boolean
    }
  ) => void
  openConflictFile: (
    worktreeId: string,
    worktreePath: string,
    entry: GitStatusEntry,
    language: string,
    options?: EditorOpenTargetOptions
  ) => void
  openConflictReviewFile: (
    reviewFileId: string,
    worktreeId: string,
    worktreePath: string,
    entry: GitStatusEntry,
    language: string
  ) => void
  openConflictReview: (
    worktreeId: string,
    worktreePath: string,
    entries: ConflictReviewEntry[],
    source: ConflictReviewState['source'],
    options?: EditorOpenTargetOptions
  ) => void
  openCheckRunDetails: (
    worktreeId: string,
    contextKey: string,
    check: OpenCheckRunDetailsState['check'],
    state: CheckRunDetailsTabPatch
  ) => void
  patchOpenCheckRunDetails: (
    worktreeId: string,
    contextKey: string,
    check: OpenCheckRunDetailsState['check'],
    state: CheckRunDetailsTabPatch
  ) => void
  /** `wakeWslDistro`: the tab's Refresh, a user act that may start a stopped WSL distro. */
  reloadOpenCheckRunDetailsTab: (
    fileId: string,
    options?: { wakeWslDistro?: boolean }
  ) => Promise<void>
  openBranchAllDiffs: (
    worktreeId: string,
    worktreePath: string,
    compare: GitBranchCompareSummary,
    alternate?: CombinedDiffAlternate,
    options?: EditorOpenTargetOptions
  ) => void
  openCommitAllDiffs: (
    worktreeId: string,
    worktreePath: string,
    compare: GitCommitCompareSummary,
    entries: GitBranchChangeEntry[],
    subject?: string,
    message?: string,
    options?: EditorOpenTargetOptions
  ) => void
}
