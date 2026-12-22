// @vitest-environment happy-dom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store'
import { makeOpenFile } from '@/store/slices/editor/types/open-file.test-fixture'
import { testWorkingDocumentTarget } from '@/store/slices/editor/working-document-drafts.test-fixture'
import type { GitStatusEntry } from '../../../../../../shared/git/status/git-status-types'
import { getDiskBaselineSignature } from '../../../../../../shared/file-write/disk-baseline-signature'
import type { DiffSection } from '../../diff/sections/diff-section-types'
import { useCombinedDiffSectionLoadRegistry } from '../load-sections/combined-diff-section-load-registry'
import { useCombinedDiffSectionLoader } from '../load-sections/use-combined-diff-section-loader'
import { useCombinedDiffEntrySet } from '../resolve-changes/use-combined-diff-entry-set'
import { useUnsavedCombinedDiffPaths } from '../use-combined-diff-working-documents'
import { clearCombinedDiffViewMemory } from './combined-diff-view-cache'
import { readCombinedDiffViewSeed } from './combined-diff-view-seed'
import { useCombinedDiffViewPersist } from './use-combined-diff-view-persist'
import { useCombinedDiffViewRestore } from './use-combined-diff-view-restore'

vi.mock('../load-sections/combined-diff-section-connection', () => ({
  acquireCombinedDiffSectionOperation: () => ({
    context: { target: { kind: 'local' }, worktreePath: '/repo' },
    assertCurrent: () => {}
  })
}))

const TAB_ID = 'review-tab'
const edited: GitStatusEntry = {
  path: 'edited.ts',
  status: 'modified',
  area: 'unstaged',
  added: 1,
  removed: 1
}
const other: GitStatusEntry = { ...edited, path: 'other.ts' }
const reviewFile = makeOpenFile({
  id: 'all-changes',
  filePath: '/repo',
  relativePath: 'All Changes',
  worktreeId: 'worktree',
  mode: 'diff',
  diffSource: 'combined-uncommitted',
  uncommittedEntriesSnapshot: [edited, other]
})
const savedDiff = {
  kind: 'text',
  originalContent: 'base\n',
  modifiedContent: 'on disk\n',
  originalIsBinary: false,
  modifiedIsBinary: false
}

function publishStatus(entries: GitStatusEntry[]): void {
  useAppStore
    .getState()
    .setGitStatus(reviewFile.worktreeId, { entries, conflictOperation: 'unknown' })
}

async function openReview(file = reviewFile) {
  const view = renderHook(() => {
    const [sections, setSections] = useState<DiffSection[]>([])
    const [sectionHeights, setSectionHeights] = useState<Record<number, number>>({})
    const [generation, setGeneration] = useState(0)
    const gitStatusEntries = useAppStore((state) => state.gitStatusByWorktree[file.worktreeId])
    const [viewSeed] = useState(() => readCombinedDiffViewSeed(file.id, file.worktreeId))
    const registry = useCombinedDiffSectionLoadRegistry(sections)
    const entrySet = useCombinedDiffEntrySet({
      file,
      gitStatusEntries,
      liveBranchEntries: [],
      sectionsRef: registry.sectionsRef,
      unsavedPaths: useUnsavedCombinedDiffPaths(file, TAB_ID)
    })
    const { memoryLeaseRef } = useCombinedDiffViewRestore({
      entrySet,
      file,
      gitStatusEntries,
      registry,
      setGeneration,
      setSectionHeights,
      setSections,
      viewSeed,
      viewStateKey: file.id
    })
    useCombinedDiffSectionLoader({
      entrySet,
      file,
      isVisible: true,
      generation,
      registry,
      sectionCount: sections.length,
      setSectionHeights,
      setSections
    })
    useCombinedDiffViewPersist({
      combinedGitStatusSignature: '',
      entryCount: entrySet.entries.length,
      entrySignature: entrySet.entrySignature,
      loadedIndicesRef: registry.loadedIndicesRef,
      memoryLeaseRef,
      scrollContainerRef: { current: null },
      sectionHeights,
      sections,
      viewStateKey: file.id
    })
    return sections
  })
  await waitFor(() =>
    expect(view.result.current).toMatchObject([
      { path: edited.path, loading: false },
      { path: other.path, modifiedContent: 'on disk\n' }
    ])
  )
  return view
}

/** What typing in the edited file's row records. */
function typeInEditedFile(): { save: () => void } {
  const { retainWorkingDocument, acceptWorkingDocumentLoad, setWorkingDocumentContent } =
    useAppStore.getState()
  const typed = 'typed, not saved\n'
  const id = retainWorkingDocument(
    TAB_ID,
    testWorkingDocumentTarget({
      filePath: `/repo/${edited.path}`,
      relativePath: edited.path,
      worktreeId: reviewFile.worktreeId,
      language: 'typescript'
    })
  )
  act(() => {
    acceptWorkingDocumentLoad(id, 0, 'on disk\n', getDiskBaselineSignature('on disk\n'))
    setWorkingDocumentContent(id, typed)
  })
  return {
    save: () =>
      act(() =>
        useAppStore.getState().commitWorkingDocumentSave(id, typed, getDiskBaselineSignature(typed))
      )
  }
}

const stageEdited = () => act(async () => publishStatus([{ ...edited, area: 'staged' }, other]))
const editableRow = expect.objectContaining({ path: edited.path, area: 'unstaged' })

beforeEach(() => {
  vi.stubGlobal('api', { git: { diff: async () => savedDiff } })
  publishStatus([edited, other])
})

afterEach(() => {
  cleanup()
  clearCombinedDiffViewMemory()
  vi.unstubAllGlobals()
  useAppStore.setState(useAppStore.getInitialState(), true)
})

it('keeps the edited row editable when its file is staged', async () => {
  const { result } = await openReview()
  typeInEditedFile()
  await stageEdited()
  expect(result.current).toMatchObject([
    { path: edited.path, area: 'unstaged', loading: false },
    { path: other.path }
  ])
})

it.each(['before', 'after'])(
  'keeps the edited row when its file is staged %s the tab is left',
  async (moment) => {
    const { unmount } = await openReview()
    typeInEditedFile()
    if (moment === 'before') {
      await stageEdited()
    }
    unmount()
    if (moment === 'after') {
      await stageEdited()
    }
    const reopened = await openReview()
    expect(reopened.result.current).toContainEqual(editableRow)
  }
)

it.each([
  ['staged when the review opened', [{ ...edited, area: 'staged' as const }, other]],
  ['listed from live Git status', undefined]
])('keeps the edited row when a file %s is staged again', async (_case, snapshot) => {
  const { result } = await openReview({ ...reviewFile, uncommittedEntriesSnapshot: snapshot })
  typeInEditedFile()
  await stageEdited()
  expect(result.current).toContainEqual(editableRow)
})

it('drops the kept row once a committed file has no unsaved edits left', async () => {
  const { result } = await openReview({ ...reviewFile, uncommittedEntriesSnapshot: undefined })
  const { save } = typeInEditedFile()
  await act(async () => publishStatus([other]))
  expect(result.current).toContainEqual(editableRow)
  save()
  await waitFor(() => expect(result.current).toMatchObject([{ path: other.path }]))
})
