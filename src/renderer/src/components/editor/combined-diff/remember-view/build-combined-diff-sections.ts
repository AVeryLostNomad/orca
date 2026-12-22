import { isEditableDiffSection, type DiffSection } from '../../diff/sections/diff-section-types'
import {
  collectCountedCombinedDiffPasses,
  getCombinedDiffCountingPassKey,
  shouldLoadCombinedDiffOnDemand
} from '../load-sections/combined-diff-on-demand-load'
import {
  getCombinedDiffFileTreeSectionKey,
  type CombinedDiffFileTreeEntry,
  type CombinedDiffFileTreeMode
} from '../resolve-changes/combined-diff-section-identity'
import { combinedDiffViewPreferences } from './combined-diff-view-memory'

/** Sections that load from disk again. A row with unsaved edits keeps its body meanwhile, so typing is not interrupted. */
export function buildCombinedDiffSections({
  entries,
  previousSections,
  treeMode,
  unsavedPaths
}: {
  entries: readonly CombinedDiffFileTreeEntry[]
  previousSections: readonly DiffSection[]
  treeMode: CombinedDiffFileTreeMode
  unsavedPaths: ReadonlySet<string>
}): DiffSection[] {
  const isUnsaved = (section: Pick<DiffSection, 'area' | 'path'>): boolean =>
    isEditableDiffSection(section) && unsavedPaths.has(section.path)
  const loadedUnsavedSections = new Map(
    previousSections
      .filter((section) => section.diffResult && isUnsaved(section))
      .map((section) => [section.key, section])
  )
  // Count evidence belongs to each independent pass; all mode must not treat compare success as proof uncommitted rows were counted.
  const countedPasses = collectCountedCombinedDiffPasses(entries)
  return entries.map<DiffSection>((entry) => {
    const key = getCombinedDiffFileTreeSectionKey(treeMode, entry)
    const metadata = {
      key,
      path: entry.path,
      status: entry.status,
      area: 'area' in entry ? entry.area : undefined,
      oldPath: entry.oldPath,
      submodule: 'submodule' in entry ? entry.submodule : undefined,
      submoduleRoot: 'submoduleRoot' in entry ? entry.submoduleRoot : undefined,
      added: entry.added,
      removed: entry.removed
    }
    const loadedUnsaved = loadedUnsavedSections.get(key)
    if (loadedUnsaved) {
      return { ...loadedUnsaved, ...metadata }
    }
    const loadOnDemand =
      !isUnsaved(metadata) &&
      shouldLoadCombinedDiffOnDemand({
        added: entry.added,
        removed: entry.removed,
        path: entry.path,
        area: metadata.area,
        submodule: metadata.submodule,
        hasCountedSiblings: countedPasses.has(getCombinedDiffCountingPassKey(entry))
      })
    return {
      ...metadata,
      originalContent: '',
      modifiedContent: '',
      collapsed: combinedDiffViewPreferences.collapsed ?? false,
      loading: !loadOnDemand,
      loadOnDemand,
      error: undefined,
      diffResult: null,
      largeDiffRenderLimit: null
    }
  })
}
