// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store/index'
import { buildWorkspaceSessionPayload } from '@/lib/workspace/persistence/workspace-session'
import {
  forgetWindowLayoutCopies,
  withMainOwnedView
} from '@/lib/workspace/persistence/main-owned-session-saves'
import type { WorkingDocumentId } from '@/store/slices/editor/working-document'
import { getWorkingDocumentForFile } from '@/store/slices/editor/working-document-state'
import {
  setTestDraft,
  testDraftOf
} from '@/store/slices/editor/working-document-drafts.test-fixture'
import {
  drawTabsFromMain,
  type TabsDrawnFromMain
} from '@/store/slices/tabs/tabs-drawn-from-main.test-fixture'
import { makeWorktree } from '@/store/slices/worktrees/worktree.test-fixture'
import { restoreUntabbedEditorDrafts } from './restore-untabbed-editor-drafts'
import { windowViewSaveForMain } from '../../../../../../main/persistence/window-save-view'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../../shared/execution-host/execution-host'
import { parseWorkspaceSession } from '../../../../../../shared/workspace-session/workspace-session-schema'
import type { WorkspaceSessionState } from '../../../../../../shared/workspace-session/workspace-session-state-types'

vi.mock('@/runtime/rpc/calls/runtime-rpc-call', async (importOriginal) =>
  (
    await import('@/runtime/workspace-layout/testing/layout-apply-test-transport.test-fixture')
  ).runtimeRpcClientWithLayoutApply(await importOriginal())
)
vi.mock('@/runtime/workspace-layout/frames/runtime-layout-client', async (importOriginal) =>
  (
    await import('@/runtime/workspace-layout/testing/layout-apply-test-transport.test-fixture')
  ).runtimeLayoutClientWithTestFrames(await importOriginal())
)

const WT = 'repo::/repo'
let main: TabsDrawnFromMain
/** The session as main holds it on disk. */
let stored: WorkspaceSessionState

function startWindow(): void {
  useAppStore.setState(useAppStore.getInitialState(), true)
  useAppStore.setState({
    activeWorktreeId: WT,
    worktreesByRepo: {
      repo: [makeWorktree({ id: WT, repoId: 'repo', path: '/repo', hostId: 'local' })]
    },
    runtimeEnvironmentCatalogHydrated: true
  })
}

function save(): void {
  const { state, view } = withMainOwnedView({
    state: buildWorkspaceSessionPayload(useAppStore.getState()),
    hostId: LOCAL_EXECUTION_HOST_ID
  })
  stored = JSON.parse(
    JSON.stringify(windowViewSaveForMain(stored, state, LOCAL_EXECUTION_HOST_ID, view))
  )
}

async function restart(): Promise<void> {
  main.close()
  startWindow()
  const parsed = parseWorkspaceSession(stored)
  if (!parsed.ok) {
    throw new Error(parsed.error)
  }
  useAppStore.getState().hydrateTabsSession(parsed.value)
  main = await drawTabsFromMain(useAppStore)
  useAppStore.getState().hydrateEditorSession(parsed.value)
  await main.settle()
}

/** Main holds the diff's tab; its text is edited after. */
async function editInDiff(): Promise<{ diffId: string; documentId: WorkingDocumentId }> {
  useAppStore.getState().openDiff(WT, '/repo/a.ts', 'a.ts', 'typescript', false)
  await main.settle()
  stored = buildWorkspaceSessionPayload(useAppStore.getState())
  const diffId = useAppStore.getState().activeFileId!
  const documentId = setTestDraft(useAppStore, diffId, 'unsaved', 'base')
  save()
  return { diffId, documentId }
}

beforeEach(async () => {
  forgetWindowLayoutCopies()
  startWindow()
  main = await drawTabsFromMain(useAppStore)
})

afterEach(() => main.close())

it('brings text edited only in a diff back after a crash, in a background tab of its file', async () => {
  const { diffId, documentId } = await editInDiff()
  const { lastKnownDiskSignature } = useAppStore.getState().workingDocuments[documentId]!
  // An ordinary file row, which every older build restores.
  expect(stored.openFilesByWorktree?.[WT]).toEqual([
    {
      filePath: '/repo/a.ts',
      relativePath: 'a.ts',
      worktreeId: WT,
      language: 'typescript',
      executionHostId: 'local',
      runtimeEnvironmentId: null,
      dirtyDraftContent: 'unsaved',
      lastKnownDiskSignature
    }
  ])
  expect(stored.unifiedTabs?.[WT]?.map((tab) => tab.entityId)).toEqual([diffId])

  await restart()
  const state = useAppStore.getState()
  const restoredFile = state.openFiles.find((file) => file.mode === 'edit')!
  expect(getWorkingDocumentForFile(state, restoredFile.id)).toMatchObject({
    content: 'unsaved',
    isDirty: true,
    lastKnownDiskSignature
  })
  expect(state.unifiedTabsByWorktree[WT]?.map((tab) => tab.entityId)).toContain(restoredFile.id)
})

it.each(['saved', 'discarded'])('leaves nothing of it once it was %s', async (settlement) => {
  const { documentId } = await editInDiff()
  if (settlement === 'saved') {
    useAppStore.getState().commitWorkingDocumentSave(documentId, 'unsaved', undefined)
  } else {
    useAppStore.getState().discardWorkingDocument(documentId)
  }
  save()
  expect(stored.openFilesByWorktree?.[WT] ?? []).toEqual([])

  await restart()
  expect(useAppStore.getState().openFiles.filter((file) => file.mode === 'edit')).toEqual([])
  expect(useAppStore.getState().workingDocuments).toEqual({})
})

it('follows a workspace that moves to a window already drawing its tabs', async () => {
  const { diffId } = await editInDiff()
  main.close()
  startWindow()
  main = await drawTabsFromMain(useAppStore)
  useAppStore.getState().openDiff(WT, '/repo/a.ts', 'a.ts', 'typescript', false)
  await main.settle()

  restoreUntabbedEditorDrafts(useAppStore, stored, [WT], new Set([WT]))
  await main.settle()

  const state = useAppStore.getState()
  const file = state.openFiles.find((entry) => entry.mode === 'edit')!
  expect(testDraftOf(state, file.id)).toBe('unsaved')
  expect(state.unifiedTabsByWorktree[WT]?.map((tab) => tab.entityId)).toEqual([diffId, file.id])
  expect(state.activeFileId).toBe(diffId)
})
