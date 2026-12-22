// Unsaved text no editor tab shows (a file edited only in a diff): the window sends the file with its draft, and main
// keeps both as one saved row until the window stops sending the draft.

import {
  createEditorTabFileResolver,
  editorFileKey
} from '../editor-tabs/workspace-layout-editor-tab-file'
import type {
  LayoutEditorFile,
  WorkspaceLayout,
  WorkspaceLayoutModel
} from '../workspace-layout-model'
import type { PersistedOpenFile } from '../../workspace-session/workspace-session-state-types'
import type { DesktopLayoutView, EditorDraft } from './workspace-layout-beside'
import { setSafeProp } from './stored-record-fields'
import { readStoredEditorDraft, readStoredEditorFile } from './workspace-layout-stored-views'

/** `file`: the draft's own file, sent only while no tab of the window shows it. */
export type WindowEditorDraft = EditorDraft & { file?: LayoutEditorFile }
/** Workspace key → file key → draft. */
export type WindowEditorDrafts = Record<string, Record<string, WindowEditorDraft>>

type FileRecord = Pick<LayoutEditorFile, 'filePath' | 'runtimeEnvironmentId'>

const ownEntry = <T>(record: Readonly<Record<string, T>> | undefined, key: string): T | undefined =>
  record && Object.hasOwn(record, key) ? record[key] : undefined

const holdsText = (draft: EditorDraft | undefined): boolean =>
  draft?.dirtyDraftContent !== undefined

/** The workspace's file records no tab shows. */
export function untabbedEditorFiles<F extends FileRecord>(workspace: {
  worktreeId: string
  tabs: readonly { entityId: string }[]
  editorFiles?: readonly F[]
}): Set<F> {
  const untabbed = new Set(workspace.editorFiles)
  if (untabbed.size > 0) {
    const fileOf = createEditorTabFileResolver(workspace)
    for (const tab of workspace.tabs) {
      const file = fileOf(tab.entityId)
      if (file) {
        untabbed.delete(file)
      }
    }
  }
  return untabbed
}

/** The drafts of a window's own saved rows, each untabbed one with its file. */
export function readWindowEditorDrafts(
  files: readonly PersistedOpenFile[],
  tabs: readonly { entityId: string }[],
  worktreeId: () => string
): Record<string, WindowEditorDraft> | undefined {
  let untabbed: ReadonlySet<PersistedOpenFile> | null = null
  let drafts: Record<string, WindowEditorDraft> | undefined
  for (const file of files) {
    const draft = readStoredEditorDraft(file)
    if (!draft) {
      continue
    }
    if (holdsText(draft) && file.readOnly !== true) {
      untabbed ??= untabbedEditorFiles({ worktreeId: worktreeId(), tabs, editorFiles: files })
    }
    drafts ??= {}
    drafts[editorFileKey(file)] = untabbed?.has(file)
      ? { ...draft, file: readStoredEditorFile(file) }
      : draft
  }
  return drafts
}

/** A loaded workspace's drafts as `readWindowEditorDrafts` reads them from its rows. */
export function windowEditorDraftsOf(
  workspace: WorkspaceLayout | undefined,
  drafts: Record<string, EditorDraft>
): Record<string, WindowEditorDraft> {
  const out: Record<string, WindowEditorDraft> = { ...drafts }
  for (const file of workspace ? untabbedEditorFiles(workspace) : []) {
    const key = editorFileKey(file)
    const draft = ownEntry(drafts, key)
    if (draft && holdsText(draft) && file.readOnly !== true) {
      out[key] = { ...draft, file }
    }
  }
  return out
}

/** The drafts alone, as main keeps them beside its file records. */
export function withoutDraftFiles(
  drafts: Readonly<Record<string, WindowEditorDraft>> | undefined
): Record<string, EditorDraft> | undefined {
  return (
    drafts &&
    Object.fromEntries(
      Object.entries(drafts).map(([key, { file: _file, ...draft }]) => [key, draft])
    )
  )
}

/** `withoutDraftFiles` for every workspace of a record. */
export function withoutDraftFilesByWorkspace(
  drafts: WindowEditorDrafts
): DesktopLayoutView['editorDrafts'] {
  const out: DesktopLayoutView['editorDrafts'] = {}
  for (const [key, entry] of Object.entries(drafts)) {
    setSafeProp(out, key, withoutDraftFiles(entry)!)
  }
  return out
}

/**
 * Main's layout with the files of the untabbed drafts a window sent, and without each untabbed file whose text the
 * window no longer sends (it was saved or discarded). `held`: main's drafts before the record.
 */
export function withUntabbedDraftFiles<Layout extends Pick<WorkspaceLayoutModel, 'workspaces'>>(
  layout: Layout,
  held: DesktopLayoutView['editorDrafts'],
  workspaceKeys: readonly string[],
  sent: WindowEditorDrafts
): Layout {
  let workspaces: Layout['workspaces'] | null = null
  for (const key of workspaceKeys) {
    const workspace = ownEntry(layout.workspaces, key)
    const files = workspace?.editorFiles ?? []
    const sentDrafts = ownEntry(sent, key)
    const heldDrafts = ownEntry(held, key)
    const settled = files.filter((file) => {
      const fileKey = editorFileKey(file)
      return holdsText(ownEntry(heldDrafts, fileKey)) && !holdsText(ownEntry(sentDrafts, fileKey))
    })
    const untabbed =
      workspace && settled.length > 0 ? untabbedEditorFiles(workspace) : new Set<LayoutEditorFile>()
    const kept = files.filter((file) => !untabbed.has(file) || !settled.includes(file))
    const keptKeys = new Set(kept.map(editorFileKey))
    const added = Object.entries(sentDrafts ?? {}).flatMap(([fileKey, { file }]) =>
      file && !keptKeys.has(fileKey) ? [file] : []
    )
    if (added.length === 0 && kept.length === files.length) {
      continue
    }
    const { editorFiles: _files, ...rest } = workspace ?? { worktreeId: key, tabs: [], groups: [] }
    workspaces ??= { ...layout.workspaces }
    setSafeProp(
      workspaces,
      key,
      kept.length + added.length > 0 ? { ...rest, editorFiles: [...kept, ...added] } : rest
    )
  }
  return workspaces ? { ...layout, workspaces } : layout
}
