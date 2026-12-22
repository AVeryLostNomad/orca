import { afterEach, expect, it, vi } from 'vitest'
import { getWorkingDocumentId, type WorkingDocument } from '@/store/slices/editor/working-document'
import { testWorkingDocumentTarget } from '@/store/slices/editor/working-document-drafts.test-fixture'
import {
  __clearNonUtf8AutosavePausesForTests,
  isAutosavePausedForNonUtf8Document,
  pauseAutosaveForNonUtf8Document
} from './editor-non-utf8-autosave-pause'

vi.mock('sonner', () => ({ toast: { warning: vi.fn() } }))

afterEach(() => __clearNonUtf8AutosavePausesForTests())

it('shares a non-UTF-8 pause across views of one host file but not the same path on another host', () => {
  const documentOf = (
    worktreeId: string,
    externalSshTargetId?: string
  ): Pick<WorkingDocument, 'id' | 'target'> => {
    const target = testWorkingDocumentTarget({
      filePath: '/repo/file.ts',
      relativePath: 'file.ts',
      worktreeId,
      language: 'typescript',
      externalSshTargetId
    })
    return { id: getWorkingDocumentId(target.owner, target.filePath), target }
  }
  pauseAutosaveForNonUtf8Document(documentOf('wt-1'))

  expect(isAutosavePausedForNonUtf8Document(documentOf('wt-2').id)).toBe(true)
  expect(isAutosavePausedForNonUtf8Document(documentOf('wt-1', 'dev').id)).toBe(false)
})
