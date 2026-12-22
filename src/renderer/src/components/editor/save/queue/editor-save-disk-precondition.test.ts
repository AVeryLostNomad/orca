import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  requestEditorDocumentSave,
  type EditorDocumentSaveTarget
} from '../../autosave/editor-autosave'
import { attachEditorAutosaveController } from '../../autosave/editor-autosave-controller'
import { __clearSelfWriteRegistryForTests } from '../../external-changes/editor-self-write-registry'
import { createEditorStore } from '../../autosave/editor-autosave-controller-test-fixture'
import { getDiskBaselineSignature } from '../../../../../../shared/file-write/disk-baseline-signature'
import { makeWorktree } from '@/store/slices/worktrees/worktree.test-fixture'
import { overwriteDiskWithWorkingDocument } from '../../external-changes/ExternalFileChangeBanner'
import {
  GUARDED_PATH,
  guardedDocument,
  openGuardedFile,
  retainGuardedDocument,
  stubGuardedDisk
} from './editor-save-guarded-disk-fixture'

const mocks = vi.hoisted(() => ({
  getConnectionIdForFile: vi.fn(),
  readRuntimeFileContent: vi.fn()
}))
const storeRef = vi.hoisted((): { current: ReturnType<typeof createEditorStore> | null } => ({
  current: null
}))

vi.mock('@/lib/workspace/ownership/connection-context', () => ({
  getConnectionIdForFile: mocks.getConnectionIdForFile
}))
vi.mock('@/store/index', () => ({ useAppStore: { getState: () => storeRef.current?.getState() } }))
vi.mock('@/runtime/files/reads/runtime-file-read-client', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  readRuntimeFileContent: mocks.readRuntimeFileContent
}))

const PATH = GUARDED_PATH

type Store = ReturnType<typeof createEditorStore>

function newStore(): Store {
  const store = createEditorStore()
  storeRef.current = store
  return store
}

function save(
  store: Store,
  fileId: string,
  options: Omit<EditorDocumentSaveTarget, 'documentId'> = {}
): Promise<void> {
  return requestEditorDocumentSave({ documentId: guardedDocument(store, fileId).id, ...options })
}

function edit(store: Store, fileId: string, content: string): void {
  store.getState().setWorkingDocumentContent(guardedDocument(store, fileId).id, content)
}

/** Opens one file from two workspaces; both views share its owner/path working document. */
function openInTwoWorkspaces(store: Store, filePath: string, language: string): string[] {
  store.setState({
    worktreesByRepo: {
      'repo-1': [
        makeWorktree({ id: 'wt-1', repoId: 'repo-1', path: '/repo', hostId: 'local' }),
        makeWorktree({ id: 'wt-2', repoId: 'repo-1', path: '/repo', hostId: 'local' })
      ]
    }
  })
  for (const worktreeId of ['wt-1', 'wt-2']) {
    store.getState().openFile({
      filePath,
      relativePath: filePath.slice('/repo/'.length),
      worktreeId,
      language,
      mode: 'edit'
    })
  }
  const ids = store.getState().openFiles.map((file) => file.id)
  for (const id of ids) {
    retainGuardedDocument(store, id)
  }
  return ids
}

function loadShared(store: Store, fileId: string, loaded: string): void {
  const document = guardedDocument(store, fileId)
  store
    .getState()
    .acceptWorkingDocumentLoad(
      document.id,
      document.revision,
      loaded,
      getDiskBaselineSignature(loaded)
    )
}

describe('editor saves guarded by the disk precondition', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    mocks.getConnectionIdForFile.mockReset()
    mocks.getConnectionIdForFile.mockReturnValue(undefined)
    mocks.readRuntimeFileContent.mockReset()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    __clearSelfWriteRegistryForTests()
  })

  // Why: a granted host path must never become a write of this computer's same path.
  it('refuses to save a host-granted tab whose owner resolves to this computer', async () => {
    const disk = stubGuardedDisk({ [PATH]: 'original' })
    const store = newStore()
    openGuardedFile(store, { baseline: 'original', draft: 'user edit' })
    store.getState().openFile({
      filePath: PATH,
      relativePath: PATH,
      worktreeId: 'wt-1',
      language: 'typescript',
      mode: 'edit',
      terminalArtifactGrantId: 'g-1'
    })

    const cleanup = attachEditorAutosaveController(store)
    try {
      await expect(save(store, PATH)).rejects.toThrow(/no longer this tab/)
      expect(disk.writeFile).not.toHaveBeenCalled()
      expect(disk.files.get(PATH)).toBe('original')
    } finally {
      cleanup()
    }
  })

  it('refuses a save with no known disk version instead of writing unchecked', async () => {
    const disk = stubGuardedDisk({ [PATH]: 'someone else' })
    const store = newStore()
    openGuardedFile(store, { draft: 'mine' })

    const cleanup = attachEditorAutosaveController(store)
    try {
      await expect(save(store, PATH)).rejects.toThrow(/changed on disk/)
      await vi.advanceTimersByTimeAsync(1500)

      expect(disk.writeFile).not.toHaveBeenCalled()
      expect(disk.files.get(PATH)).toBe('someone else')
      expect(guardedDocument(store, PATH).externalMutation).toBe('changed')

      expect(await overwriteDiskWithWorkingDocument(guardedDocument(store, PATH))).toBe(true)
      expect(disk.files.get(PATH)).toBe('mine')
    } finally {
      cleanup()
    }
  })

  it('does not let autosave recreate a file deleted behind the editor', async () => {
    const disk = stubGuardedDisk({})
    const store = newStore()
    openGuardedFile(store, { baseline: 'original', draft: 'user edit' })

    const cleanup = attachEditorAutosaveController(store)
    try {
      await vi.advanceTimersByTimeAsync(1500)
      expect(disk.files.has(PATH)).toBe(false)
      expect(guardedDocument(store, PATH).externalMutation).toBe('deleted')

      await save(store, PATH)
      expect(disk.files.get(PATH)).toBe('user edit')
    } finally {
      cleanup()
    }
  })

  it('moves the shared baseline for a view typing during the save, so it saves next', async () => {
    let release = (): void => undefined
    let released = false
    const held = new Promise<void>((resolve) => {
      release = () => {
        released = true
        resolve()
      }
    })
    const disk = stubGuardedDisk({ [PATH]: 'A' }, () => (released ? Promise.resolve() : held))
    const store = newStore()
    const [saver, typer] = openInTwoWorkspaces(store, PATH, 'typescript')
    loadShared(store, saver, 'A')
    edit(store, saver, 'X')

    const cleanup = attachEditorAutosaveController(store)
    try {
      const pending = save(store, saver)
      for (let tick = 0; tick < 20 && disk.writeFile.mock.calls.length === 0; tick += 1) {
        await vi.advanceTimersByTimeAsync(0)
      }
      edit(store, typer, 'X and more')
      release()
      await pending

      await save(store, typer)
      expect(disk.files.get(PATH)).toBe('X and more')
      expect(guardedDocument(store, typer).externalMutation).toBeUndefined()
    } finally {
      cleanup()
    }
  })
})
