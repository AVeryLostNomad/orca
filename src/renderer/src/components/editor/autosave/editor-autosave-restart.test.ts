import { afterEach, expect, it, vi } from 'vitest'
import { requestLazyChunkRecoveryReload } from '@/app-shell/startup/lazy-chunk-recovery-reload'
import { __clearSelfWriteRegistryForTests } from '../external-changes/editor-self-write-registry'
import { attachEditorAutosaveController } from './editor-autosave-controller'
import {
  createEditorStore,
  createFakeEditorDisk,
  stubEditorWindowWithDisk
} from './editor-autosave-controller-test-fixture'
import { setTestDraft } from '@/store/slices/editor/working-document-drafts.test-fixture'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  __clearSelfWriteRegistryForTests()
})

it('autosaves an unstaged diff after a recovery reload fails', async () => {
  vi.useFakeTimers()
  const disk = stubEditorWindowWithDisk(createFakeEditorDisk({ '/repo/file.ts': 'before' }))
  const store = createEditorStore()
  store.setState({ workspaceSessionReady: true, hydrationSucceeded: true })
  store.getState().openDiff('wt-1', '/repo/file.ts', 'file.ts', 'typescript', false)
  const file = store.getState().openFiles[0]
  const detach = attachEditorAutosaveController(store)
  try {
    setTestDraft(store, file.id, 'edited', 'before')

    expect(await requestLazyChunkRecoveryReload(window)).toBe('request-failed')
    await vi.runAllTimersAsync()
    expect(disk.files.get('/repo/file.ts')).toBe('edited')
    expect(store.getState().openFiles[0].isDirty).toBe(false)
  } finally {
    detach()
  }
})
