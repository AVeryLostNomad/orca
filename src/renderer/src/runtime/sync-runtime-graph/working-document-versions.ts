import type { AppState } from '@/store/types'
import { getWorkingDocumentForFile } from '@/store/slices/editor/working-document-state'
import { stableHashString } from './editor-draft-hash'
import { graphState } from './graph-state'
import type { WorkingDocumentVersionCacheEntry } from './types'

/** Projects canonical document revisions onto the existing tab-oriented mobile contract. */
export function getWorkingDocumentVersionByFileId(state: AppState): ReadonlyMap<string, string> {
  const cached = graphState.cachedWorkingDocumentVersions
  if (
    cached?.documentsSource === state.workingDocuments &&
    cached.membershipsSource === state.workingDocumentIdsByTab &&
    cached.openFilesSource === state.openFiles &&
    cached.unifiedTabsSource === state.unifiedTabsByWorktree
  ) {
    return cached.versions
  }

  const entries = new Map<string, WorkingDocumentVersionCacheEntry>()
  const versions = new Map<string, string>()
  const hasDocuments = Object.keys(state.workingDocuments).length > 0
  for (const file of hasDocuments ? state.openFiles : []) {
    const document = getWorkingDocumentForFile(state, file.id)
    if (!document) {
      continue
    }
    const cachedEntry = cached?.entries.get(document.id)
    const entry =
      cachedEntry?.document === document
        ? cachedEntry
        : { document, version: `${document.revision}:${stableHashString(document.content ?? '')}` }
    entries.set(document.id, entry)
    versions.set(file.id, entry.version)
  }
  graphState.cachedWorkingDocumentVersions = {
    documentsSource: state.workingDocuments,
    membershipsSource: state.workingDocumentIdsByTab,
    openFilesSource: state.openFiles,
    unifiedTabsSource: state.unifiedTabsByWorktree,
    entries,
    versions
  }
  return versions
}
