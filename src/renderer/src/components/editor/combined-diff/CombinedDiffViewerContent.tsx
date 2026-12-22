import type React from 'react'
import type { ComponentProps } from 'react'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import type { CombinedDiffTreeNavigation } from './browse-files/use-combined-diff-tree-navigation'
import { CombinedDiffFileTree } from './browse-files/combined-diff-file-tree'
import type { CombinedDiffEntrySet } from './resolve-changes/use-combined-diff-entry-set'
import { CombinedDiffSectionList } from './scroll-viewport/combined-diff-section-list'
import type { CombinedDiffScrollbar } from './scroll-viewport/use-combined-diff-scrollbar'
import type { CombinedDiffViewPreferences } from './review-controls/use-combined-diff-view-preferences'
import type { CombinedDiffSectionActions } from './review-controls/use-combined-diff-section-actions'
import { CombinedDiffSkippedConflictNotice } from './review-controls/combined-diff-skipped-conflicts'

type SectionListProps = ComponentProps<typeof CombinedDiffSectionList>

type CombinedDiffViewerContentProps = Pick<
  SectionListProps,
  | 'activeGroupId'
  | 'canOpenWorkspaceFileBrowserForPath'
  | 'commentOwner'
  | 'diffCommentsForWorktree'
  | 'file'
  | 'loadDeferredSection'
  | 'loadSection'
  | 'markDirectScrollInput'
  | 'retrySection'
  | 'sections'
  | 'setScrollContainerRef'
  | 'toggleSection'
  | 'virtualizer'
  | 'workingDocumentIdsBySectionKey'
> & {
  commitHeader: React.ReactNode
  entrySet: CombinedDiffEntrySet
  openTreeWorkingFile: NonNullable<ComponentProps<typeof CombinedDiffFileTree>['onOpenWorkingFile']>
  preferences: CombinedDiffViewPreferences
  reviewSkippedConflicts: () => void
  scrollbar: Pick<
    CombinedDiffScrollbar,
    'handleScrollbarPointerDown' | 'scrollbarThumbRef' | 'scrollbarTrackRef'
  >
  sectionActions: CombinedDiffSectionActions
  skippedConflicts: OpenFile['skippedConflicts']
  toolbar: React.ReactNode
  treeNavigation: CombinedDiffTreeNavigation
}

export function CombinedDiffViewerContent({
  commitHeader,
  entrySet,
  file,
  openTreeWorkingFile,
  preferences,
  reviewSkippedConflicts,
  scrollbar,
  sectionActions,
  skippedConflicts,
  toolbar,
  treeNavigation,
  ...sectionListProps
}: CombinedDiffViewerContentProps): React.JSX.Element {
  const skippedConflictNotice = skippedConflicts?.length ? (
    <CombinedDiffSkippedConflictNotice
      onReviewConflicts={reviewSkippedConflicts}
      skippedConflicts={skippedConflicts}
    />
  ) : null

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {toolbar}

      {commitHeader}
      <div className="flex min-h-0 flex-1">
        <CombinedDiffFileTree
          mode={entrySet.treeMode}
          worktreePath={file.filePath}
          sourceWorkspaceId={file.worktreeId}
          entries={entrySet.entries}
          sectionIndexByKey={treeNavigation.sectionIndexByKey}
          activeSectionKey={treeNavigation.activeTreeSectionKey}
          viewedSectionKeys={treeNavigation.viewedSectionKeys}
          collapsed={preferences.fileTreeCollapsed}
          onCollapsedChange={preferences.setFileTreeCollapsed}
          onNavigate={treeNavigation.handleTreeNavigate}
          onOpenWorkingFile={openTreeWorkingFile}
        />
        <CombinedDiffSectionList
          {...sectionListProps}
          file={file}
          isAllMode={entrySet.isAllMode}
          isBranchMode={entrySet.isBranchMode}
          isCommitMode={entrySet.isCommitMode}
          onScrollbarPointerDown={scrollbar.handleScrollbarPointerDown}
          openSection={sectionActions.openSection}
          openSectionPreview={sectionActions.openSectionPreview}
          scrollbarTrackRef={scrollbar.scrollbarTrackRef}
          scrollbarThumbRef={scrollbar.scrollbarThumbRef}
          sideBySide={preferences.sideBySide}
          skippedConflictNotice={skippedConflictNotice}
        />
      </div>
    </div>
  )
}
