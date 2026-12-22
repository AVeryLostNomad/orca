// @vitest-environment happy-dom
import * as monaco from 'monaco-editor'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { createStore, type StoreApi } from 'zustand/vanilla'
import type { AppState } from '@/store/types'
import { createWorkingDocumentState } from '@/store/slices/editor/actions/working-document-actions'
import type {
  WorkingDocumentId,
  WorkingDocumentTarget
} from '@/store/slices/editor/working-document'
import { getDiskBaselineSignature } from './diff/sections/diff-content-signature'

const context = vi.hoisted(() => ({
  store: null as unknown as StoreApi<AppState>,
  saving: false,
  settled: undefined as ((id: WorkingDocumentId) => void) | undefined
}))
vi.mock('@/store', () => ({
  useAppStore: {
    getState: () => context.store.getState(),
    subscribe: (listener: (state: AppState, previous: AppState) => void) =>
      context.store.subscribe(listener)
  }
}))
// The hoisted mock factory runs before static imports initialize.
vi.mock('@/lib/editor/monaco/monaco-setup', async () => ({ monaco: await import('monaco-editor') }))
vi.mock('./save/queue/editor-save-queue', () => ({
  isWorkingDocumentSavePending: () => context.saving,
  subscribeWorkingDocumentSaveSettled: (listener: (id: WorkingDocumentId) => void) => {
    context.settled = listener
    return () => {
      context.settled = undefined
    }
  }
}))
import { acquireWorkingDocumentModel, attachWorkingDocumentEditor } from './working-document-model'

function target(host: 'local' | 'ssh:other' = 'local'): WorkingDocumentTarget {
  return {
    owner: { executionHostId: host, runtimeEnvironmentId: null },
    filePath: '/repo/a.ts',
    worktreeId: 'wt',
    relativePath: 'a.ts',
    language: 'plaintext',
    operationProvenance: {} as WorkingDocumentTarget['operationProvenance']
  }
}

beforeEach(() => {
  context.saving = false
  context.store = createStore<AppState>()(
    (set, get) =>
      ({
        openFiles: [],
        unifiedTabsByWorktree: {},
        makePreviewFilePermanent: () => {},
        ...createWorkingDocumentState(set, get)
      }) as unknown as AppState
  )
})
afterEach(() => {
  const state = context.store.getState()
  for (const id of Object.keys(state.workingDocumentIdsByTab)) {
    state.releaseWorkingDocumentsForTab(id)
  }
  for (const document of Object.values(context.store.getState().workingDocuments)) {
    state.commitWorkingDocumentSave(
      document.id,
      document.content ?? '',
      getDiskBaselineSignature(document.content ?? '')
    )
    state.discardWorkingDocument(document.id)
  }
})

function admit(tab: string, owner = target()) {
  const state = context.store.getState()
  const id = state.retainWorkingDocument(tab, owner)
  state.acceptWorkingDocumentLoad(id, 0, 'const n = 1\n', getDiskBaselineSignature('const n = 1\n'))
  return id
}

describe('shared working document Monaco lifetime', () => {
  it('shares edits and undo across views and survives releasing one view', async () => {
    const id = admit('ordinary')
    admit('combined')
    const first = acquireWorkingDocumentModel(id)
    const detachFirst = attachWorkingDocumentEditor(id, 'ordinary-pane')
    const detachSecond = attachWorkingDocumentEditor(id, 'combined-row')
    const second = acquireWorkingDocumentModel(id)
    expect(second).toBe(first)
    first.pushStackElement()
    first.pushEditOperations([], [{ range: new monaco.Range(1, 11, 1, 12), text: '2' }], () => null)
    first.pushStackElement()
    expect(context.store.getState().workingDocuments[id].content).toBe('const n = 2\n')
    expect(context.store.getState().workingDocuments[id].revision).toBe(2)
    context.store.getState().releaseWorkingDocumentsForTab('ordinary')
    detachFirst()
    expect(second.isDisposed()).toBe(false)
    await second.undo()
    expect(context.store.getState().workingDocuments[id].content).toBe('const n = 1\n')
    expect(context.store.getState().workingDocuments[id].isDirty).toBe(false)
    context.store.getState().releaseWorkingDocumentsForTab('combined')
    expect(second.isDisposed()).toBe(false)
    detachSecond()
    expect(second.isDisposed()).toBe(true)
  })

  it('isolates equal paths on different hosts and retains a dirty orphan for recovery', () => {
    const local = admit('local')
    const remote = admit('remote', target('ssh:other'))
    const localModel = acquireWorkingDocumentModel(local)
    const remoteModel = acquireWorkingDocumentModel(remote)
    const detach = attachWorkingDocumentEditor(local, 'local-pane')
    localModel.pushEditOperations(
      [],
      [{ range: localModel.getFullModelRange(), text: '' }],
      () => null
    )
    expect(remoteModel.getValue()).toBe('const n = 1\n')
    context.store.getState().releaseWorkingDocumentsForTab('local')
    detach()
    expect(localModel.isDisposed()).toBe(false)
    expect(context.store.getState().workingDocuments[local]).toMatchObject({
      content: '',
      isDirty: true
    })
  })

  it('syncs a still-mounted model to the document readmitted under its id', () => {
    const id = admit('diff-preview')
    const model = acquireWorkingDocumentModel(id)
    const detach = attachWorkingDocumentEditor(id, 'diff-pane')
    const state = context.store.getState()
    // The file's next tab replaces the preview before the old pane unmounts.
    state.releaseWorkingDocumentsForTab('diff-preview')
    state.retainWorkingDocument('edit-preview', target())
    state.acceptWorkingDocumentLoad(
      id,
      0,
      'const n = 2\n',
      getDiskBaselineSignature('const n = 2\n')
    )

    expect(model.getValue()).toBe('const n = 2\n')
    detach()
  })

  it('retains a released model until its in-flight save settles', () => {
    const id = admit('ordinary')
    const model = acquireWorkingDocumentModel(id)
    const detach = attachWorkingDocumentEditor(id, 'pane')
    context.saving = true
    context.store.getState().releaseWorkingDocumentsForTab('ordinary')
    detach()
    expect(model.isDisposed()).toBe(false)
    context.saving = false
    context.settled?.(id)
    expect(model.isDisposed()).toBe(true)
  })
})

describe('line endings of a shared model', () => {
  function openDocument(disk: string) {
    const state = context.store.getState()
    const id = state.retainWorkingDocument('tab', target())
    state.acceptWorkingDocumentLoad(id, 0, disk, getDiskBaselineSignature(disk))
    const document = () => context.store.getState().workingDocuments[id]
    return { id, document, model: acquireWorkingDocumentModel(id) }
  }

  it.each([
    ['changed only the ending', 'one\ntwo\n'],
    ['changed text and the ending', 'one\nTWO\n']
  ])('takes the file’s own ending when a clean reload %s', (_change, disk) => {
    const { id, document, model } = openDocument('one\r\ntwo\r\n')
    context.store
      .getState()
      .acceptWorkingDocumentLoad(id, document().revision, disk, getDiskBaselineSignature(disk))

    expect([model.getEOL(), model.getValue()]).toEqual(['\n', disk])
    expect(document().isDirty).toBe(false)
  })

  it('keeps its own ending under unsaved edits', () => {
    const { id, model } = openDocument('one\r\ntwo\r\n')
    context.store.getState().setWorkingDocumentContent(id, 'one\nTWO\n')

    expect(model.getValue()).toBe('one\r\nTWO\r\n')
  })

  it('is clean again once Undo returns to a file with mixed endings', async () => {
    const disk = 'one\r\ntwo\n'
    const { document, model } = openDocument(disk)
    model.pushStackElement()
    model.pushEditOperations([], [{ range: new monaco.Range(1, 1, 1, 1), text: 'x' }], () => null)
    model.pushStackElement()
    expect(document().isDirty).toBe(true)

    await model.undo()
    expect(document()).toMatchObject({ isDirty: false, content: disk })
  })
})
