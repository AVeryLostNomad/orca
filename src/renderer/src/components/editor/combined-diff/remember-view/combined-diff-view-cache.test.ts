import { afterEach, expect, it } from 'vitest'
import type { DiffSection } from '../../diff/sections/diff-section-types'
import { buildCombinedDiffSections } from './build-combined-diff-sections'
import {
  claimCombinedDiffView,
  clearCombinedDiffViewMemory,
  markCombinedDiffViewForReload,
  readCombinedDiffViewMemory,
  releaseCombinedDiffView,
  rememberCombinedDiffView
} from './combined-diff-view-cache'

// Two of these together pass the 6M inactive body budget; one alone does not.
const body = 'x'.repeat(3_500_000)

function loadedSection(path: string, edit: Partial<DiffSection> = {}): DiffSection {
  return {
    key: path,
    path,
    status: 'modified',
    originalContent: '',
    modifiedContent: body,
    collapsed: false,
    loading: false,
    diffResult: null,
    largeDiffRenderLimit: null,
    ...edit
  }
}

function rememberLoadedView(viewKey: string, sections: DiffSection[]) {
  const lease = claimCombinedDiffView(viewKey, 'worktree')
  rememberCombinedDiffView(lease, {
    view: {
      entrySignature: '',
      gitStatusSignature: '',
      sections,
      sectionHeights: {},
      loadedIndices: []
    }
  })
  return lease
}

afterEach(() => clearCombinedDiffViewMemory())

it('keeps an older inactive view loaded when a reload-marked view is closed', () => {
  releaseCombinedDiffView(rememberLoadedView('older', [loadedSection('older.ts')]))
  const sections = [loadedSection('newer.ts')]
  const lease = rememberLoadedView('reloaded', sections)
  markCombinedDiffViewForReload(lease, sections)
  releaseCombinedDiffView(lease)

  expect(readCombinedDiffViewMemory('older')?.view?.sections[0]?.modifiedContent).toBe(body)
})

it('keeps the loaded body of a file with unsaved edits while the other rows load again', () => {
  const edited = loadedSection('edited.ts', {
    key: 'unstaged:edited.ts',
    area: 'unstaged',
    modifiedContent: 'on disk\n',
    diffResult: {
      kind: 'text',
      originalContent: '',
      modifiedContent: 'on disk\n',
      originalIsBinary: false,
      modifiedIsBinary: false
    }
  })
  const other = { ...edited, key: 'unstaged:other.ts', path: 'other.ts' }
  const sections = buildCombinedDiffSections({
    treeMode: 'uncommitted',
    entries: [edited, other].map(({ path }) => ({
      path,
      status: 'modified',
      area: 'unstaged',
      added: 1,
      removed: 1
    })),
    previousSections: [edited, other],
    unsavedPaths: new Set(['edited.ts'])
  })
  expect(sections).toMatchObject([
    { path: 'edited.ts', loading: false, modifiedContent: 'on disk\n' },
    { path: 'other.ts', loading: true, modifiedContent: '' }
  ])
})
