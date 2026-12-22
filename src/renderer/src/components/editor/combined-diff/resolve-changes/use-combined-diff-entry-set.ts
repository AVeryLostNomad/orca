import React from 'react'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import type { GitBranchChangeEntry } from '../../../../../../shared/git/diff/git-diff-compare-types'
import type { GitStatusEntry } from '../../../../../../shared/git/status/git-status-types'
import { isEditableDiffSection, type DiffSection } from '../../diff/sections/diff-section-types'
import type { CombinedDiffFileTreeMode } from './combined-diff-section-identity'
import {
  appendMissingUncommittedEntries,
  getCombinedBranchEntries,
  getCombinedUncommittedEntries,
  resolveCombinedUncommittedSnapshotEntries,
  shouldAutoReloadCombinedDiffFromGitStatus
} from './combined-diff-entries'
import { getRetainedResolvedSnapshotEntries } from './combined-diff-git-status-signature'

// Stable empty arrays prevent selector invalidation on unchanged reads.
export const EMPTY_GIT_STATUS_ENTRIES: GitStatusEntry[] = []
export const EMPTY_GIT_BRANCH_ENTRIES: GitBranchChangeEntry[] = []

export type CombinedDiffEntrySet = {
  allEntries: (GitStatusEntry | GitBranchChangeEntry)[]
  branchCompare: NonNullable<OpenFile['branchCompare']> | null
  commitCompare: NonNullable<OpenFile['commitCompare']> | null
  commitEntries: GitBranchChangeEntry[]
  entries: (GitStatusEntry | GitBranchChangeEntry)[]
  entrySignature: string
  hasUncommittedEntriesSnapshot: boolean
  isAllMode: boolean
  isBranchMode: boolean
  isCommitMode: boolean
  renderableBranchEntries: GitBranchChangeEntry[]
  shouldAutoReloadFromGitStatus: boolean
  treeMode: CombinedDiffFileTreeMode
  uncommittedEntries: GitStatusEntry[]
  /** Relative paths whose working document holds text that is not on disk yet. */
  unsavedPaths: ReadonlySet<string>
}

export function useCombinedDiffEntrySet({
  file,
  gitStatusEntries,
  liveBranchEntries,
  sectionsRef,
  unsavedPaths
}: {
  file: OpenFile
  gitStatusEntries: GitStatusEntry[]
  liveBranchEntries: GitBranchChangeEntry[]
  sectionsRef: React.RefObject<DiffSection[]>
  unsavedPaths: ReadonlySet<string>
}): CombinedDiffEntrySet {
  const isBranchMode = file.diffSource === 'combined-branch'
  const isCommitMode = file.diffSource === 'combined-commit'
  const isAllMode = file.diffSource === 'combined-all'
  const branchCompare =
    file.branchCompare?.baseOid && file.branchCompare.headOid && file.branchCompare.mergeBase
      ? file.branchCompare
      : null
  const commitCompare = file.commitCompare?.commitOid ? file.commitCompare : null

  // Tab-open snapshots prevent commits from rebuilding sections and discarding loaded content.
  const snapshotEntries = React.useMemo(
    () => file.uncommittedEntriesSnapshot?.filter((e) => e.conflictStatus !== 'unresolved'),
    [file.uncommittedEntriesSnapshot]
  )
  // Consult current load state only when Git status changes; row loads must not rebuild the snapshot list.
  const uncommittedEntries = React.useMemo(
    () =>
      resolveUncommittedEntries(sectionsRef.current, {
        areaFilter: file.combinedAreaFilter,
        gitStatusEntries,
        snapshotEntries,
        unsavedPaths
      }),
    [snapshotEntries, gitStatusEntries, file.combinedAreaFilter, sectionsRef, unsavedPaths]
  )
  const branchEntries = React.useMemo<GitBranchChangeEntry[]>(() => {
    return getCombinedBranchEntries(file.branchEntriesSnapshot, liveBranchEntries)
  }, [file.branchEntriesSnapshot, liveBranchEntries])
  const renderableBranchEntries = React.useMemo(
    () => (branchCompare ? branchEntries : []),
    [branchCompare, branchEntries]
  )
  const commitEntries = React.useMemo<GitBranchChangeEntry[]>(
    () => file.commitEntriesSnapshot ?? [],
    [file.commitEntriesSnapshot]
  )
  const allEntries = React.useMemo(
    () => [...uncommittedEntries, ...renderableBranchEntries],
    [renderableBranchEntries, uncommittedEntries]
  )
  const entries = isAllMode
    ? allEntries
    : isBranchMode
      ? renderableBranchEntries
      : isCommitMode
        ? commitEntries
        : uncommittedEntries
  const treeMode = isAllMode
    ? 'all'
    : isBranchMode
      ? 'branch'
      : isCommitMode
        ? 'commit'
        : 'uncommitted'
  const hasUncommittedEntriesSnapshot = file.uncommittedEntriesSnapshot !== undefined
  const shouldAutoReloadFromGitStatus = shouldAutoReloadCombinedDiffFromGitStatus({
    mode: treeMode,
    hasUncommittedEntriesSnapshot
  })
  const entrySignature = React.useMemo(
    () =>
      JSON.stringify({
        mode: file.diffSource,
        areaFilter: file.combinedAreaFilter ?? null,
        compareVersion: file.branchCompare?.compareVersion ?? null,
        commitVersion: file.commitCompare?.compareVersion ?? null,
        compare:
          isBranchMode && branchCompare
            ? {
                baseOid: branchCompare.baseOid,
                headOid: branchCompare.headOid,
                mergeBase: branchCompare.mergeBase
              }
            : null,
        commit:
          isCommitMode && commitCompare
            ? {
                commitOid: commitCompare.commitOid,
                parentOid: commitCompare.parentOid ?? null
              }
            : null,
        entries: entries.map((entry) => ({
          path: entry.path,
          status: entry.status,
          oldPath: entry.oldPath ?? null,
          area: 'area' in entry ? entry.area : null,
          submodule: 'submodule' in entry ? (entry.submodule ?? null) : null,
          submoduleRoot: 'submoduleRoot' in entry ? (entry.submoduleRoot ?? null) : null,
          added: 'added' in entry ? (entry.added ?? null) : null,
          removed: 'removed' in entry ? (entry.removed ?? null) : null
        }))
      }),
    [
      branchCompare,
      commitCompare,
      entries,
      file.branchCompare?.compareVersion,
      file.combinedAreaFilter,
      file.commitCompare?.compareVersion,
      file.diffSource,
      isBranchMode,
      isCommitMode
    ]
  )

  return {
    allEntries,
    branchCompare,
    commitCompare,
    commitEntries,
    entries,
    entrySignature,
    hasUncommittedEntriesSnapshot,
    isAllMode,
    isBranchMode,
    isCommitMode,
    renderableBranchEntries,
    shouldAutoReloadFromGitStatus,
    treeMode,
    uncommittedEntries,
    unsavedPaths
  }
}

// Staging or committing a file must not take its row, the only editor for its unsaved edits, off the list.
function resolveUncommittedEntries(
  liveSections: readonly DiffSection[],
  {
    areaFilter,
    gitStatusEntries,
    snapshotEntries,
    unsavedPaths
  }: {
    areaFilter: OpenFile['combinedAreaFilter']
    gitStatusEntries: GitStatusEntry[]
    snapshotEntries: GitStatusEntry[] | undefined
    unsavedPaths: ReadonlySet<string>
  }
): GitStatusEntry[] {
  const unlistedPaths = new Set(unsavedPaths)
  if (unlistedPaths.size > 0) {
    for (const entry of gitStatusEntries) {
      if (isEditableDiffSection(entry)) {
        unlistedPaths.delete(entry.path)
      }
    }
  }
  const unlistedEntries = [...unlistedPaths].map<GitStatusEntry>((path) => ({
    path,
    status: 'modified',
    area: 'unstaged'
  }))
  const resolved = snapshotEntries
    ? resolveCombinedUncommittedSnapshotEntries(
        snapshotEntries,
        unlistedEntries.length > 0 ? [...gitStatusEntries, ...unlistedEntries] : gitStatusEntries,
        getRetainedResolvedSnapshotEntries(liveSections)
      )
    : getCombinedUncommittedEntries(gitStatusEntries, areaFilter)
  return appendMissingUncommittedEntries(resolved, unlistedEntries)
}
