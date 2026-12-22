// Don’t Save must void queued saves, including requests waiting on the remote host before writing.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { requestEditorDocumentSave } from '../../autosave/editor-autosave'
import { attachEditorAutosaveController } from '../../autosave/editor-autosave-controller'
import { discardUnsavedWorkingDocument } from './discard-unsaved-working-document'
import { registerPendingEditorFlush } from '../../editor-pending-flush-registry'
import { __clearSelfWriteRegistryForTests } from '../../external-changes/editor-self-write-registry'
import type * as MutationClient from '@/runtime/files/mutations/runtime-file-mutation-client'
import type { WorkingDocument, WorkingDocumentId } from '@/store/slices/editor/working-document'
import { loadTestDocument } from '@/store/slices/editor/working-document-drafts.test-fixture'
import {
  createEditorStore,
  createFakeEditorDisk,
  stubEditorWindowWithDisk,
  type FakeEditorDisk
} from '../../autosave/editor-autosave-controller-test-fixture'

const storeRef = vi.hoisted((): { current: ReturnType<typeof createEditorStore> | null } => ({
  current: null
}))
vi.mock('@/store/index', () => ({ useAppStore: { getState: () => storeRef.current?.getState() } }))
vi.mock('@/lib/workspace/ownership/connection-context', () => ({
  getConnectionIdForFile: () => undefined
}))
// Hold the remote capability/status round trip before bytes are sent.
const hostCheck = vi.hoisted((): { wait: Promise<void> | null; arrived?: () => void } => ({
  wait: null
}))
vi.mock('@/runtime/files/mutations/runtime-file-mutation-client', async (importOriginal) => {
  const actual = await importOriginal<typeof MutationClient>()
  return {
    ...actual,
    writeRuntimeFile: async (...args: Parameters<typeof actual.writeRuntimeFile>) => {
      hostCheck.arrived?.()
      await hostCheck.wait
      return actual.writeRuntimeFile(...args)
    }
  }
})

const PATH = '/repo/a.ts'

function holdNextWrite(disk: FakeEditorDisk): () => void {
  const { promise, resolve } = Promise.withResolvers<void>()
  // Why: the held write is always the first, so it lands unconditionally.
  disk.fs.writeFile.mockImplementationOnce(
    async ({ filePath, content }: { filePath: string; content: string }) => {
      await promise
      disk.files.set(filePath, content)
      return { ok: true }
    }
  )
  return () => resolve()
}

describe("Don't Save against running and queued saves", () => {
  let disk: FakeEditorDisk
  let store: ReturnType<typeof createEditorStore>
  let detach: () => void
  let documentId: WorkingDocumentId

  const document = (): WorkingDocument => store.getState().workingDocuments[documentId]!
  const edit = (text: string): void => store.getState().setWorkingDocumentContent(documentId, text)
  const written = (): string[] => disk.fs.writeFile.mock.calls.map(([args]) => args.content)
  const openFile = (): void => {
    store.getState().openFile({
      filePath: PATH,
      relativePath: 'a.ts',
      worktreeId: 'wt-1',
      language: 'typescript',
      mode: 'edit'
    })
    documentId = loadTestDocument(store, PATH, disk.files.get(PATH))
  }

  beforeEach(() => {
    vi.useFakeTimers()
    disk = stubEditorWindowWithDisk(createFakeEditorDisk({ [PATH]: '' }))
    store = createEditorStore()
    storeRef.current = store
    store.setState({
      browserTabsByWorktree: {},
      tabsByWorktree: {},
      activeBrowserTabIdByWorktree: {},
      unifiedTabsByWorktree: {}
    })
    openFile()
    detach = attachEditorAutosaveController(store)
  })

  afterEach(() => {
    hostCheck.wait = null
    hostCheck.arrived = undefined
    detach()
    vi.useRealTimers()
    __clearSelfWriteRegistryForTests()
    vi.unstubAllGlobals()
  })

  it('keeps the running save and never writes a queued autosave', async () => {
    edit('a')
    const release = holdNextWrite(disk)
    const running = requestEditorDocumentSave({ documentId })
    await vi.advanceTimersByTimeAsync(0)
    edit('ab')
    // The autosave timer fires and queues behind the running save.
    await vi.advanceTimersByTimeAsync(1000)

    const discard = discardUnsavedWorkingDocument(documentId)
    release()
    expect(await Promise.all([running, discard])).toEqual([undefined, true])
    await vi.advanceTimersByTimeAsync(5000)

    expect(written()).toEqual(['a'])
    expect(document().isDirty).toBe(false)
  })

  it('drops input a view had typed but not handed over yet', async () => {
    edit('a')
    const unregister = registerPendingEditorFlush(documentId, 'cells', document().revision, () =>
      edit('cells')
    )
    try {
      expect(await discardUnsavedWorkingDocument(documentId)).toBe(true)
      await vi.advanceTimersByTimeAsync(5000)
    } finally {
      unregister()
    }

    expect(written()).toEqual([])
    expect(document().isDirty).toBe(false)
  })

  it('never sends a stale Overwrite after discard and reopening the same file', async () => {
    const waiting = Promise.withResolvers<void>()
    const arrived = Promise.withResolvers<void>()
    hostCheck.wait = waiting.promise
    hostCheck.arrived = () => arrived.resolve()
    edit('discarded draft')
    const saving = requestEditorDocumentSave({ documentId, overwrite: true })
    await arrived.promise
    const discarding = discardUnsavedWorkingDocument(documentId)
    hostCheck.wait = null
    waiting.resolve()
    await Promise.all([saving, discarding])
    store.getState().closeFile(PATH)
    openFile()

    edit('new draft')
    expect(disk.files.get(PATH)).toBe('')
    await requestEditorDocumentSave({ documentId })
    expect(disk.files.get(PATH)).toBe('new draft')
  })

  it('a save asked for after the discard still writes', async () => {
    edit('a')
    await discardUnsavedWorkingDocument(documentId)
    edit('fresh')
    await requestEditorDocumentSave({ documentId })

    expect(disk.files.get(PATH)).toBe('fresh')
  })

  it('keeps an edit that arrives while the running save drains, which nobody agreed to lose', async () => {
    edit('a')
    const release = holdNextWrite(disk)
    const running = requestEditorDocumentSave({ documentId })
    await vi.advanceTimersByTimeAsync(0)

    const discard = discardUnsavedWorkingDocument(documentId)
    edit('typed since')
    release()
    expect(await Promise.all([running, discard])).toEqual([undefined, false])

    expect(document()).toMatchObject({ isDirty: true, content: 'typed since' })
  })
})
