// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store'
import { makeWorktree } from '@/store/slices/worktrees/worktree.test-fixture'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import { buildOwnedEditorFileId } from '@/store/slices/editor/file-ids/editor-file-ids'
import { getWorkingDocumentForFile } from '@/store/slices/editor/working-document-state'
import {
  loadTestDocument,
  setTestDraft,
  testDraftOf
} from '@/store/slices/editor/working-document-drafts.test-fixture'
import { findWorkspaceFileRoute } from '@/lib/files/access/runtime-workspace-file-route'
import {
  drawTabsFromMain,
  type TabsDrawnFromMain
} from '@/store/slices/tabs/tabs-drawn-from-main.test-fixture'
import { migrateRestoredEditorFileOwner } from './migrate-restored-editor-file-owner'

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

const PATH = '/repo/a.ts'
const MOVED = buildOwnedEditorFileId(PATH, 'wt-1', null)

function view(id: string, worktreeId: string): OpenFile {
  return {
    id,
    filePath: PATH,
    relativePath: 'a.ts',
    worktreeId,
    language: 'typescript',
    isDirty: false,
    mode: 'edit'
  }
}

const state = () => useAppStore.getState()
const file = (id: string) => state().openFiles.find((entry) => entry.id === id)
const documentOf = (id: string) => getWorkingDocumentForFile(state(), id)

/** `a` is wt-1's restored tab; `b` shows the same file from wt-2, on one shared document. */
function openShared(...ids: ('a' | 'b')[]): void {
  useAppStore.setState({
    openFiles: ids.map((id) => view(id, id === 'a' ? 'wt-1' : 'wt-2'))
  })
  for (const id of ids) {
    loadTestDocument(useAppStore, id, 'base')
  }
}

function migrateA() {
  const route = findWorkspaceFileRoute(state(), 'local', PATH)
  expect(route?.worktreeId).toBe('wt-1')
  return migrateRestoredEditorFileOwner('a', route!, null)
}

let main: TabsDrawnFromMain

beforeEach(async () => {
  useAppStore.setState(useAppStore.getInitialState(), true)
  useAppStore.setState({
    worktreesByRepo: {
      'repo-1': [
        makeWorktree({ id: 'wt-1', repoId: 'repo-1', path: '/repo', hostId: 'local' }),
        makeWorktree({ id: 'wt-2', repoId: 'repo-1', path: '/other', hostId: 'local' })
      ]
    }
  })
  main = await drawTabsFromMain(useAppStore)
})

afterEach(() => main.close())

describe('re-owning a restored file shared with another workspace', () => {
  it('leaves the other workspace view able to save', async () => {
    openShared('a', 'b')
    expect(documentOf('a')).toBe(documentOf('b'))

    expect(await migrateA()).toEqual({ ok: true, fileId: MOVED })

    expect(file(MOVED)).toBeDefined()
    expect(documentOf('b')).toMatchObject({ content: 'base', writable: true })
    expect(documentOf('b')?.pendingOwnerMigration).toBeUndefined()
    expect(documentOf(MOVED)).toBe(documentOf('b'))
  })

  it('keeps one shared draft across both views', async () => {
    openShared('a', 'b')
    setTestDraft(useAppStore, 'a', 'unsaved')

    expect((await migrateA()).ok).toBe(true)
    await Promise.resolve()

    expect(testDraftOf(state(), MOVED)).toBe('unsaved')
    expect(documentOf('b')).toBe(documentOf(MOVED))
    expect(documentOf('b')?.pendingOwnerMigration).toBeUndefined()
  })
})

describe('concurrent re-owns of one file', () => {
  it('share one migration instead of the second reading as stale', async () => {
    openShared('a')

    const [first, second] = await Promise.all([migrateA(), migrateA()])

    expect(first).toEqual({ ok: true, fileId: MOVED })
    expect(second).toEqual(first)
  })
})
