import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { createEditorStore } from '../../autosave/editor-autosave-controller-test-fixture'
import { createEditorSaveQueue } from './editor-save-queue'
import {
  GUARDED_PATH,
  guardedDocument,
  openGuardedFile,
  stubGuardedDisk
} from './editor-save-guarded-disk-fixture'
import { isAutosaveSuspendedForWorkingDocument } from '../../autosave/editor-autosave'
import { __clearNonUtf8AutosavePausesForTests } from '../../autosave/editor-non-utf8-autosave-pause'

vi.mock('sonner', () => ({ toast: { warning: vi.fn() } }))

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.mocked(toast.warning).mockClear()
  __clearNonUtf8AutosavePausesForTests()
})

it('pauses autosave once for a non-UTF-8 file until a confirmed explicit save converts it', async () => {
  const latin1 = Buffer.from([0x63, 0x61, 0x66, 0xe9]).toString('utf8')
  const disk = stubGuardedDisk({ [GUARDED_PATH]: latin1 })
  const store = createEditorStore()
  openGuardedFile(store, { baseline: latin1, draft: `${latin1}!` })
  const queue = createEditorSaveQueue(store)
  const documentId = guardedDocument(store, GUARDED_PATH).id
  try {
    await queue.queueSave(documentId, 'autosave')
    await queue.queueSave(documentId, 'autosave')
    expect(disk.writeFile).toHaveBeenCalledTimes(1)
    expect(toast.warning).toHaveBeenCalledTimes(1)
    expect(vi.mocked(toast.warning).mock.calls[0]?.[0]).toContain("isn't UTF-8 text")

    await expect(queue.queueSave(documentId, 'user')).rejects.toThrow(/isn't UTF-8/)
    expect(disk.files.get(GUARDED_PATH)).toBe(latin1)
    await queue.queueSave(documentId, 'convert')
    expect(disk.files.get(GUARDED_PATH)).toBe(`${latin1}!`)
    expect(isAutosaveSuspendedForWorkingDocument(guardedDocument(store, GUARDED_PATH))).toBe(false)
  } finally {
    queue.dispose()
  }
})
