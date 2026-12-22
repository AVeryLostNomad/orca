import { editorViewPlacement } from '@/store/slices/editor/tabs/editor-view-placement'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useAppStore } from '@/store'
import { useAppStoreEntry, useAppStoreKey } from '@/store/use-app-store-keys'
import { createProgrammaticScrollMarks } from '@/lib/list-interaction/virtualized-scrolling/programmatic-scroll-marks'
import { useWorkspaceFileBrowserActionPredicate } from '@/lib/browser/documents/file-preview'
import { openReviewWorkingFile } from '@/lib/review-working-file'
import { useVisibleWorktreeDiffComments } from '../../diff-comments/use-visible-worktree-diff-comments'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import '@/lib/editor/monaco/monaco-setup'
import { ORCA_EDITOR_REQUEST_CMD_SAVE_EVENT } from '../autosave/editor-autosave'
import type { DiffSection } from '../diff/sections/diff-section-types'
import {
  EMPTY_GIT_BRANCH_ENTRIES,
  EMPTY_GIT_STATUS_ENTRIES,
  useCombinedDiffEntrySet
} from './resolve-changes/use-combined-diff-entry-set'
import type { CombinedDiffFileTreeEntry } from './resolve-changes/combined-diff-section-identity'
import { useCombinedDiffSectionIndexMap } from './resolve-changes/use-combined-diff-section-index-map'
import { useCombinedDiffSectionRowKeys } from './resolve-changes/use-combined-diff-section-row-keys'
import { useCombinedDiffSectionLoadRegistry } from './load-sections/combined-diff-section-load-registry'
import { useCombinedDiffSectionLoader } from './load-sections/use-combined-diff-section-loader'
import { useCombinedDiffSectionRetry } from './load-sections/use-combined-diff-section-retry'
import { useCombinedDiffSectionRevalidation } from './load-sections/use-combined-diff-section-revalidation'
import { useCombinedDiffViewPersist } from './remember-view/use-combined-diff-view-persist'
import { useCombinedDiffViewRestore } from './remember-view/use-combined-diff-view-restore'
import { buildCombinedDiffViewTabSuccession } from './remember-view/combined-diff-view-tab-scope'
import { readCombinedDiffViewSeed } from './remember-view/combined-diff-view-seed'
import { useCombinedDiffDirectScrollInput } from './scroll-viewport/use-combined-diff-direct-scroll-input'
import { useCombinedDiffScrollAnchors } from './scroll-viewport/use-combined-diff-scroll-anchors'
import { useCombinedDiffScrollPersistence } from './scroll-viewport/use-combined-diff-scroll-persistence'
import { useCombinedDiffScrollbar } from './scroll-viewport/use-combined-diff-scrollbar'
import { useCombinedDiffVirtualizer } from './scroll-viewport/use-combined-diff-virtualizer'
import { CombinedDiffViewerContent } from './CombinedDiffViewerContent'
import { useCombinedDiffTreeNavigation } from './browse-files/use-combined-diff-tree-navigation'
import { CombinedDiffCommitHeader } from './review-controls/combined-diff-commit-header'
import { CombinedDiffToolbar } from './review-controls/combined-diff-toolbar'
import {
  CombinedDiffNoChangesEmptyState,
  CombinedDiffSkippedConflictsEmptyState
} from './review-controls/combined-diff-skipped-conflicts'
import { useCombinedDiffSectionActions } from './review-controls/use-combined-diff-section-actions'
import { useCombinedDiffViewPreferences } from './review-controls/use-combined-diff-view-preferences'
import { appStoreActions } from '@/store/actions'
import {
  useCombinedDiffWorkingDocuments,
  useUnsavedCombinedDiffPaths
} from './use-combined-diff-working-documents'

export default function CombinedDiffViewer({
  file,
  isVisible = true,
  viewStateKey,
  tabId,
  viewStateScopeId
}: {
  file: OpenFile
  isVisible?: boolean
  viewStateKey: string
  tabId: string
  viewStateScopeId?: string
}): React.JSX.Element {
  const combinedDiffFileTreeVisibleByDefault = useAppStoreKey(
    'settings',
    (settings) => settings?.combinedDiffFileTreeVisibleByDefault
  )
  const diffDefaultView = useAppStoreKey('settings', (settings) => settings?.diffDefaultView)
  const diffShowWhitespace = useAppStoreKey('settings', (settings) => settings?.diffShowWhitespace)
  const diffWordWrap = useAppStoreKey('settings', (settings) => settings?.diffWordWrap)
  const gitStatusEntries = useAppStoreEntry(
    'gitStatusByWorktree',
    file.worktreeId,
    (entry) => entry ?? EMPTY_GIT_STATUS_ENTRIES
  )
  const liveBranchEntries = useAppStoreEntry(
    'gitBranchChangesByWorktree',
    file.worktreeId,
    (entry) => entry ?? EMPTY_GIT_BRANCH_ENTRIES
  )
  const branchSummary = useAppStoreEntry('gitBranchCompareSummaryByWorktree', file.worktreeId)
  const openConflictReview = appStoreActions.openConflictReview
  const updateSettings = appStoreActions.updateSettings
  // The notes of the copy this diff was read from (the file's server when it names one).
  const notesView = useVisibleWorktreeDiffComments(file.worktreeId, file)
  const activeGroupId = useAppStoreEntry('activeGroupIdByWorktree', file.worktreeId)
  const canOpenWorkspaceFileBrowserForPath = useWorkspaceFileBrowserActionPredicate(file.worktreeId)

  const [sections, setSections] = useState<DiffSection[]>([])
  const [sectionHeights, setSectionHeights] = useState<Record<number, number>>({})
  const [generation, setGeneration] = useState(0)
  // Why: a browser scroll clamp must re-pin the restore without being recorded as user intent.
  const [clampRestoreCount, setClampRestoreCount] = useState(0)
  const [programmaticScrollMarks] = useState(createProgrammaticScrollMarks)
  const scrollContainerRef = useRef<HTMLDivElement>(null)

  const registry = useCombinedDiffSectionLoadRegistry(sections)
  const succession = buildCombinedDiffViewTabSuccession(file.id, viewStateScopeId)
  // One read seeds both hooks from the same remembered view.
  const [viewSeed] = useState(() =>
    readCombinedDiffViewSeed(viewStateKey, file.worktreeId, succession)
  )
  const unsavedPaths = useUnsavedCombinedDiffPaths(file, tabId)
  const entrySet = useCombinedDiffEntrySet({
    file,
    gitStatusEntries,
    liveBranchEntries,
    sectionsRef: registry.sectionsRef,
    unsavedPaths
  })
  const preferences = useCombinedDiffViewPreferences({
    combinedDiffFileTreeVisibleByDefault,
    diffDefaultView,
    diffShowWhitespace,
    diffWordWrap,
    registry,
    setSections,
    updateSettings
  })
  const restore = useCombinedDiffViewRestore({
    entrySet,
    file,
    gitStatusEntries,
    registry,
    setGeneration,
    setSectionHeights,
    setSections,
    succession,
    viewSeed,
    viewStateKey
  })
  const { loadSection, loadDeferredSection } = useCombinedDiffSectionLoader({
    entrySet,
    file,
    isVisible,
    generation,
    registry,
    sectionCount: sections.length,
    setSectionHeights,
    setSections
  })
  const { ensureSectionLoaded, requestSectionReload, retrySection } = useCombinedDiffSectionRetry({
    invalidateViewStateCache: restore.invalidateViewStateCache,
    registry,
    setSectionHeights,
    setSections
  })

  const workingDocumentIdsBySectionKey = useCombinedDiffWorkingDocuments({ file, sections, tabId })
  // Share one incremental scan across virtualizer keys, restore signals and toolbar collapse state.
  const sectionRowKeys = useCombinedDiffSectionRowKeys({ generation, sections })
  const sectionIndexByKey = useCombinedDiffSectionIndexMap({
    entrySignature: entrySet.entrySignature,
    sections
  })
  const { hasDirectScrollInput, markDirectScrollInput } = useCombinedDiffDirectScrollInput()
  const {
    cleanupActiveScrollbarDrag,
    handleScrollbarPointerDown,
    scrollbarTrackRef,
    scrollbarThumbRef,
    updateScrollbar
  } = useCombinedDiffScrollbar({ markDirectScrollInput, scrollContainerRef })
  const virtualizer = useCombinedDiffVirtualizer({
    generation,
    programmaticScrollMarks,
    renderedIndicesRef: registry.renderedIndicesRef,
    rowKeys: sectionRowKeys.rowKeys,
    scrollContainerRef,
    scrollOffsetRef: restore.scrollOffsetRef,
    sectionHeights,
    sections,
    sideBySide: preferences.sideBySide
  })
  const anchors = useCombinedDiffScrollAnchors({
    clampRestoreCount,
    generation,
    hasDirectScrollInput,
    latestDomScrollAnchorRef: restore.latestDomScrollAnchorRef,
    programmaticScrollMarks,
    scrollAnchorRef: restore.scrollAnchorRef,
    scrollContainerRef,
    scrollOffsetRef: restore.scrollOffsetRef,
    sectionIndexByKey,
    sections,
    sectionsRef: registry.sectionsRef,
    sideBySide: preferences.sideBySide,
    structureRevision: sectionRowKeys.structureRevision,
    totalSize: virtualizer.getTotalSize(),
    memoryLeaseRef: restore.memoryLeaseRef,
    virtualizer
  })

  const toggleSection = useCallback(
    (index: number) => {
      const section = registry.sectionsRef.current[index]
      const shouldLoadAfterExpand = section?.collapsed ?? false
      const anchor = restore.scrollAnchorRef.current
      if (section && !section.collapsed && anchor?.key === section.key) {
        // The offset points into the body being removed; restore would land on later sections.
        anchor.offset = 0
      }
      setSections((prev) =>
        prev.map((s, i) => (i === index ? { ...s, collapsed: !s.collapsed } : s))
      )
      if (shouldLoadAfterExpand) {
        registry.loadSchedulerRef.current.request(index)
      }
    },
    [registry.loadSchedulerRef, registry.sectionsRef, restore.scrollAnchorRef]
  )

  const treeNavigation = useCombinedDiffTreeNavigation({
    ensureSectionLoaded,
    entrySignature: entrySet.entrySignature,
    markDirectScrollInput,
    scrollToIndex: anchors.scrollToSectionIndex,
    sectionIndexByKey,
    sections,
    sectionsRef: registry.sectionsRef,
    toggleSection,
    treeMode: entrySet.treeMode
  })
  const openTreeWorkingFile = useCallback(
    (entry: CombinedDiffFileTreeEntry) => {
      const state = useAppStore.getState()
      void openReviewWorkingFile({
        worktreeId: file.worktreeId,
        worktreePath: file.filePath,
        relativePath: entry.path,
        targetGroupId:
          editorViewPlacement(state, file, viewStateScopeId).targetGroupId ??
          state.activeGroupIdByWorktree[file.worktreeId],
        preview: false
      })
    },
    [file, viewStateScopeId]
  )

  const combinedGitStatusSignature = useCombinedDiffSectionRevalidation({
    file,
    gitStatusEntries,
    hasUncommittedEntriesSnapshot: entrySet.hasUncommittedEntriesSnapshot,
    registry,
    requestSectionReload,
    sectionIndexByKeyRef: treeNavigation.sectionIndexByKeyRef,
    sectionEntries: entrySet.entries,
    shouldAutoReloadFromGitStatus: entrySet.shouldAutoReloadFromGitStatus,
    treeMode: entrySet.treeMode
  })
  const sectionActions = useCombinedDiffSectionActions({
    activeGroupId,
    viewStateScopeId,
    branchSummary,
    branchCompare: entrySet.branchCompare,
    canOpenWorkspaceFileBrowserForPath,
    commitCompare: entrySet.commitCompare,
    file,
    isAllMode: entrySet.isAllMode,
    isBranchMode: entrySet.isBranchMode,
    isCommitMode: entrySet.isCommitMode,
    sectionsRef: registry.sectionsRef,
    tabId
  })
  const { saveDirtyDocuments } = sectionActions
  useEffect(() => {
    const handleCommandSave = (event: Event): void => {
      const commandTabId = (event as CustomEvent<{ tabId?: string }>).detail?.tabId
      if (commandTabId === tabId) {
        void saveDirtyDocuments()
      }
    }
    window.addEventListener(ORCA_EDITOR_REQUEST_CMD_SAVE_EVENT, handleCommandSave)
    return () => window.removeEventListener(ORCA_EDITOR_REQUEST_CMD_SAVE_EVENT, handleCommandSave)
  }, [saveDirtyDocuments, tabId])

  useCombinedDiffViewPersist({
    combinedGitStatusSignature,
    entryCount: entrySet.entries.length,
    entrySignature: entrySet.entrySignature,
    loadedIndicesRef: registry.loadedIndicesRef,
    memoryLeaseRef: restore.memoryLeaseRef,
    scrollContainerRef,
    sectionHeights,
    sections,
    viewStateKey
  })
  useCombinedDiffScrollPersistence({
    anchors,
    entrySignature: entrySet.entrySignature,
    hasDirectScrollInput,
    latestDomScrollAnchorRef: restore.latestDomScrollAnchorRef,
    memoryLeaseRef: restore.memoryLeaseRef,
    programmaticScrollMarks,
    scrollAnchorRef: restore.scrollAnchorRef,
    scrollContainerRef,
    scrollOffsetRef: restore.scrollOffsetRef,
    sectionCount: sections.length,
    sectionHeights,
    sections,
    setClampRestoreCount,
    updateScrollbar,
    viewStateKey
  })

  const setScrollContainerRef = useCallback(
    (node: HTMLDivElement | null) => {
      scrollContainerRef.current = node
      if (node === null) {
        cleanupActiveScrollbarDrag()
        return
      }
      window.requestAnimationFrame(updateScrollbar)
    },
    [cleanupActiveScrollbarDrag, updateScrollbar]
  )

  const skippedConflicts = file.skippedConflicts
  const reviewSkippedConflicts = useCallback(() => {
    openConflictReview(
      file.worktreeId,
      file.filePath,
      (skippedConflicts ?? []).map((entry) => ({
        path: entry.path,
        conflictKind: entry.conflictKind
      })),
      'combined-diff-exclusion',
      editorViewPlacement(useAppStore.getState(), file, viewStateScopeId)
    )
  }, [file, viewStateScopeId, openConflictReview, skippedConflicts])

  const commitHeader =
    entrySet.isCommitMode && entrySet.commitCompare ? (
      <CombinedDiffCommitHeader commitCompare={entrySet.commitCompare} />
    ) : null

  const toolbar = (
    <CombinedDiffToolbar
      activeGroupId={activeGroupId}
      allSectionsCollapsed={sectionRowKeys.allSectionsCollapsed}
      branchCompare={entrySet.branchCompare}
      commitCompare={entrySet.commitCompare}
      commentOwner={notesView.owner}
      diffCommentsForWorktree={notesView.comments}
      diffShowWhitespace={diffShowWhitespace}
      diffWordWrap={diffWordWrap}
      file={file}
      viewStateScopeId={viewStateScopeId}
      fileTreeCollapsed={preferences.fileTreeCollapsed}
      isAllMode={entrySet.isAllMode}
      isBranchMode={entrySet.isBranchMode}
      isCommitMode={entrySet.isCommitMode}
      onOpenAlternateDiff={sectionActions.openAlternateDiff}
      onShowFileTree={() => preferences.setFileTreeCollapsed(false)}
      sectionCount={sections.length}
      setAllSectionsCollapsed={preferences.setAllSectionsCollapsed}
      sideBySide={preferences.sideBySide}
      toggleDiffShowWhitespace={preferences.toggleDiffShowWhitespace}
      toggleDiffWordWrap={preferences.toggleDiffWordWrap}
      toggleSideBySide={preferences.toggleSideBySide}
    />
  )

  if (sections.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        {toolbar}
        {skippedConflicts?.length ? (
          <CombinedDiffSkippedConflictsEmptyState
            commitHeader={commitHeader}
            onReviewConflicts={reviewSkippedConflicts}
            skippedConflicts={skippedConflicts}
          />
        ) : (
          <CombinedDiffNoChangesEmptyState commitHeader={commitHeader} />
        )}
      </div>
    )
  }

  return (
    <CombinedDiffViewerContent
      activeGroupId={activeGroupId}
      canOpenWorkspaceFileBrowserForPath={canOpenWorkspaceFileBrowserForPath}
      commentOwner={notesView.owner}
      commitHeader={commitHeader}
      diffCommentsForWorktree={notesView.comments}
      entrySet={entrySet}
      file={file}
      loadSection={loadSection}
      loadDeferredSection={loadDeferredSection}
      markDirectScrollInput={markDirectScrollInput}
      openTreeWorkingFile={openTreeWorkingFile}
      preferences={preferences}
      retrySection={retrySection}
      reviewSkippedConflicts={reviewSkippedConflicts}
      scrollbar={{ handleScrollbarPointerDown, scrollbarTrackRef, scrollbarThumbRef }}
      sectionActions={sectionActions}
      sections={sections}
      setScrollContainerRef={setScrollContainerRef}
      skippedConflicts={skippedConflicts}
      toggleSection={toggleSection}
      toolbar={toolbar}
      treeNavigation={treeNavigation}
      virtualizer={virtualizer}
      workingDocumentIdsBySectionKey={workingDocumentIdsBySectionKey}
    />
  )
}
