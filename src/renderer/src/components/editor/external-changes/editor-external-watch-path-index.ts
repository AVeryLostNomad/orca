import { joinPath } from '@/lib/path'
import { getExternalFileChangeRelativePath } from '@/components/right-sidebar/file-explorer/watching/file-explorer-watch-path'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import {
  isWorkingDocumentFile,
  type WorkingDocument,
  type WorkingDocumentId
} from '@/store/slices/editor/working-document'
import type { FsChangedPayload } from '../../../../../shared/file-watch/filesystem-change-event'
import { isCaseInsensitiveRuntimeRoot } from '../../../../../shared/file-access/cross-platform-path'
import type { LocalWindowsWslPathIdentity } from '../../../../../shared/file-access/wsl-path-aliases'
import { externalChangePathKeyFor } from '../external-change-path-key'
import {
  IndexedPathLookup,
  pathBelowFolderIn,
  pathIdentity,
  type IndexedPath
} from './editor-external-watch-path-lookup'

// NFC can only fold a spelling that has a non-ASCII code unit, so ASCII paths skip the cross-spelling index.
const NON_ASCII = /[\u0080-\uffff]/

type WatchScope = {
  worktreeId: string
  worktreePath: string
  runtimeEnvironmentId: string | null
  allowLocalWindowsWslAliases?: true
  /** A single-file watch: only documents and previews on that path match, never diffs keyed by a relative path. */
  documentPath?: string
}

type WorkingDocuments = Readonly<Record<WorkingDocumentId, WorkingDocument>>

export type IndexedExternalWatchChange = IndexedPath & {
  relativePath: string
}

type DeletedWorkingDocument = { documentId: WorkingDocumentId; normalizedDeletePath: string }

export type EditorExternalWatchBatchPathIndex = {
  createOrUpdatePaths: ReadonlyMap<string, string>
  hasFolderCreates: boolean
  changes: readonly IndexedExternalWatchChange[]
  deletedWorkingDocuments: readonly DeletedWorkingDocument[]
  /** Documents whose own path was deleted while this batch created it in another letter case. */
  caseOnlyRenamedDocuments: readonly WorkingDocument[]
  /** Documents whose own path had no delete but an ancestor folder's did. */
  documentsBelowDeletedFolders: readonly DeletedWorkingDocument[]
  matchingDocumentIds: (change: IndexedExternalWatchChange) => WorkingDocumentId[]
  /** Whether a view that reads the disk itself (staged or combined diff, preview, log) may show the change. */
  matchesOtherView: (change: IndexedExternalWatchChange) => boolean
  matchesCreateOrUpdate: (document: WorkingDocument) => boolean
  isBelowCreatedFolder: (document: WorkingDocument) => boolean
}

function addToListMap<T>(map: Map<string, T[]>, key: string, value: T): void {
  const existing = map.get(key)
  if (existing) {
    existing.push(value)
  } else {
    map.set(key, [value])
  }
}

class WorkingDocumentPathLookup {
  private readonly byPath = new Map<string, WorkingDocumentId[]>()
  private readonly byAlias = new Map<string, WorkingDocumentId[]>()
  private readonly byWslAlias = new Map<string, WorkingDocumentId[]>()
  private readonly byRelativePath = new Map<string, WorkingDocumentId[]>()
  // Why: macOS watchers report stored (often NFD) names while Git opens them NFC. Only clean documents
  // join, so a distinct file on a byte-exact filesystem never marks unsaved edits changed on disk.
  private readonly cleanByComposedPath = new Map<string, WorkingDocumentId[]>()
  readonly inScope: { document: WorkingDocument; identity: LocalWindowsWslPathIdentity }[] = []

  constructor(
    documents: WorkingDocuments,
    scope: WatchScope,
    readonly directKey: (filePath: string) => string,
    private readonly allowAliases: boolean,
    matchesOtherSpellings: boolean
  ) {
    const documentKey = scope.documentPath === undefined ? undefined : directKey(scope.documentPath)
    for (const document of Object.values(documents)) {
      const { target } = document
      if (
        target.worktreeId !== scope.worktreeId ||
        target.owner.runtimeEnvironmentId !== scope.runtimeEnvironmentId ||
        (documentKey !== undefined && directKey(target.filePath) !== documentKey)
      ) {
        continue
      }
      const identity = pathIdentity(target.filePath, allowAliases)
      this.inScope.push({ document, identity })
      addToListMap(this.byPath, directKey(target.filePath), document.id)
      if (documentKey === undefined) {
        addToListMap(this.byRelativePath, target.relativePath, document.id)
      }
      if (matchesOtherSpellings && !document.isDirty && NON_ASCII.test(target.filePath)) {
        addToListMap(this.cleanByComposedPath, identity.normalizedPath, document.id)
      }
      if (allowAliases) {
        addToListMap(this.byAlias, identity.aliasComparisonPath, document.id)
        if (identity.isWslUnc) {
          addToListMap(this.byWslAlias, identity.aliasComparisonPath, document.id)
        }
      }
    }
  }

  matching(change: IndexedExternalWatchChange): WorkingDocumentId[] {
    const aliases = !this.allowAliases
      ? undefined
      : change.identity.isWslUnc
        ? this.byAlias.get(change.identity.aliasComparisonPath)
        : this.byWslAlias.get(change.identity.aliasComparisonPath)
    return [
      ...new Set([
        ...(this.byPath.get(this.directKey(change.absolutePath)) ?? []),
        ...(aliases ?? []),
        ...(this.byRelativePath.get(change.relativePath) ?? []),
        ...(this.cleanByComposedPath.get(change.identity.normalizedPath) ?? [])
      ])
    ]
  }
}

/** Paths of open views that hold no working document, so nothing else reloads them. */
class OtherViewPaths {
  private readonly normalizedPaths = new Set<string>()
  private readonly aliasPaths = new Set<string>()
  private hasCombinedDiff = false

  constructor(
    openFiles: readonly OpenFile[],
    scope: WatchScope,
    directKey: (filePath: string) => string,
    private readonly allowAliases: boolean
  ) {
    const documentKey = scope.documentPath === undefined ? undefined : directKey(scope.documentPath)
    for (const file of openFiles) {
      if (
        file.worktreeId !== scope.worktreeId ||
        (file.runtimeEnvironmentId?.trim() || null) !== scope.runtimeEnvironmentId ||
        isWorkingDocumentFile(file)
      ) {
        continue
      }
      if (file.mode === 'diff') {
        if (documentKey !== undefined) {
          continue
        }
        if (file.diffSource === 'combined-uncommitted' || file.diffSource === 'combined-all') {
          this.hasCombinedDiff = true
        } else if (file.diffSource === 'unstaged' || file.diffSource === 'staged') {
          this.add(joinPath(scope.worktreePath, file.relativePath))
        }
        continue
      }
      if (
        (file.mode === 'edit' || file.mode === 'markdown-preview') &&
        (documentKey === undefined || directKey(file.filePath) === documentKey)
      ) {
        this.add(file.filePath)
      }
    }
  }

  private add(filePath: string): void {
    const identity = pathIdentity(filePath, this.allowAliases)
    this.normalizedPaths.add(identity.normalizedPath)
    this.aliasPaths.add(identity.aliasComparisonPath)
  }

  matches(change: IndexedExternalWatchChange): boolean {
    return (
      this.hasCombinedDiff ||
      this.normalizedPaths.has(change.identity.normalizedPath) ||
      (this.allowAliases && this.aliasPaths.has(change.identity.aliasComparisonPath))
    )
  }
}

export function indexEditorExternalWatchBatchPaths(
  payload: FsChangedPayload,
  workingDocuments: WorkingDocuments,
  openFiles: readonly OpenFile[],
  scope: WatchScope
): EditorExternalWatchBatchPathIndex {
  const allowAliases = scope.allowLocalWindowsWslAliases === true
  const createOrUpdateLookup = new IndexedPathLookup<IndexedPath>(allowAliases)
  const deleteLookup = new IndexedPathLookup<IndexedPath>(allowAliases)
  const folderCreateLookup = new IndexedPathLookup<IndexedPath>(allowAliases)
  const createOrUpdatePaths = new Map<string, string>()
  let hasDeletes = false
  let hasFolderCreates = false
  const changesByRelativePath = new Map<string, IndexedExternalWatchChange>()

  for (const event of payload.events) {
    if (event.kind === 'overflow') {
      continue
    }
    const eventPath: IndexedPath = {
      absolutePath: event.absolutePath,
      identity: pathIdentity(event.absolutePath, allowAliases)
    }
    if (event.kind === 'delete') {
      deleteLookup.add(eventPath, eventPath)
      hasDeletes = true
      continue
    }
    if (event.isDirectory !== true) {
      createOrUpdatePaths.set(eventPath.identity.normalizedPath, event.absolutePath)
      createOrUpdateLookup.add(eventPath, eventPath)
    }
    // Why: a create whose stat failed carries no isDirectory and may be a folder moved back.
    if (event.kind === 'create' && event.isDirectory !== false) {
      folderCreateLookup.add(eventPath, eventPath)
      hasFolderCreates = true
    }
    const relativePath = getExternalFileChangeRelativePath(
      scope.worktreePath,
      event.absolutePath,
      event.isDirectory
    )
    if (relativePath && !changesByRelativePath.has(relativePath)) {
      changesByRelativePath.set(relativePath, {
        relativePath,
        absolutePath: joinPath(scope.worktreePath, relativePath),
        identity: eventPath.identity
      })
    }
  }

  const directKey = externalChangePathKeyFor(scope.worktreePath)
  const lookup = new WorkingDocumentPathLookup(
    workingDocuments,
    scope,
    directKey,
    allowAliases,
    // NTFS keeps NFC and NFD names as two files, and normalizedPath folds Windows path case.
    !isCaseInsensitiveRuntimeRoot(scope.worktreePath)
  )
  let otherViews: OtherViewPaths | undefined
  const documentKey = scope.documentPath === undefined ? undefined : directKey(scope.documentPath)
  const identityOf = (document: WorkingDocument): LocalWindowsWslPathIdentity =>
    pathIdentity(document.target.filePath, allowAliases)
  const matchesCreateOrUpdate = (document: WorkingDocument): boolean =>
    (documentKey === undefined || directKey(document.target.filePath) === documentKey) &&
    createOrUpdateLookup.get(identityOf(document)) !== undefined
  const rootPrefix = `${pathIdentity(scope.worktreePath, allowAliases).normalizedPath}/`
  const isBelowCreatedFolder = (document: WorkingDocument): boolean =>
    pathBelowFolderIn(folderCreateLookup, identityOf(document), rootPrefix) !== undefined

  const deletedWorkingDocuments: DeletedWorkingDocument[] = []
  const documentsBelowDeletedFolders: DeletedWorkingDocument[] = []
  const caseOnlyRenamedDocuments: WorkingDocument[] = []
  let createsByLowerCasePath: Map<string, string> | undefined
  if (hasDeletes) {
    for (const { document, identity } of lookup.inScope) {
      const deletedPath = deleteLookup.get(identity)
      if (deletedPath && createOrUpdatePaths.size > 0) {
        createsByLowerCasePath ??= new Map(
          Array.from(createOrUpdatePaths, ([path, created]) => [path.toLowerCase(), created])
        )
        const createdPath = createsByLowerCasePath.get(
          deletedPath.identity.normalizedPath.toLowerCase()
        )
        if (createdPath !== undefined) {
          // Why: direct keys keep NFC/NFD apart; only the disk knows whether the volume folds case.
          const createdKey = directKey(createdPath)
          const ownKey = directKey(document.target.filePath)
          if (createdKey !== ownKey && createdKey.toLowerCase() === ownKey.toLowerCase()) {
            caseOnlyRenamedDocuments.push(document)
            continue
          }
        }
      }
      if (deletedPath) {
        deletedWorkingDocuments.push({
          documentId: document.id,
          normalizedDeletePath: deletedPath.identity.normalizedPath
        })
        continue
      }
      const normalizedDeletePath = pathBelowFolderIn(deleteLookup, identity, rootPrefix)
      if (normalizedDeletePath) {
        documentsBelowDeletedFolders.push({ documentId: document.id, normalizedDeletePath })
      }
    }
  }

  return {
    createOrUpdatePaths,
    hasFolderCreates,
    changes: [...changesByRelativePath.values()],
    deletedWorkingDocuments,
    caseOnlyRenamedDocuments,
    documentsBelowDeletedFolders,
    matchingDocumentIds: (change) => lookup.matching(change),
    matchesOtherView: (change) =>
      (otherViews ??= new OtherViewPaths(openFiles, scope, directKey, allowAliases)).matches(
        change
      ),
    matchesCreateOrUpdate,
    isBelowCreatedFolder
  }
}
