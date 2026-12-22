import { editorFileKey } from '../../../shared/workspace-layout/editor-tabs/workspace-layout-editor-tab-file'
import { untabbedEditorFiles } from '../../../shared/workspace-layout/persistence/untabbed-editor-drafts'
import type { WindowViewRecord } from '../../../shared/workspace-layout/persistence/window-view-record'
import type { LoadedWorkspaceLayout } from '../../../shared/workspace-layout/persistence/workspace-layout-load-types'

/** Which window last sent each untabbed draft: in a split workspace no group says whose it is. */
const untabbedDraftWriters = new Map<string, string>()
const untabbedDraftKey = (partition: string, workspaceKey: string, fileKey: string): string =>
  `${partition}\0${workspaceKey}\0${fileKey}`

export function noteUntabbedDraftWriters(
  partition: string,
  record: WindowViewRecord,
  workspaceKeys: readonly string[],
  senderWindowKey: string
): void {
  for (const workspaceKey of workspaceKeys) {
    for (const [fileKey, draft] of Object.entries(record.editorDrafts?.[workspaceKey] ?? {})) {
      if (draft.file) {
        untabbedDraftWriters.set(
          untabbedDraftKey(partition, workspaceKey, fileKey),
          senderWindowKey
        )
      }
    }
  }
}

/** The files whose drafts the sender writes: its groups' tabs', and those no tab shows that it sends or last sent. */
export function filesSenderWrites(
  partition: string,
  key: string,
  senderWindowKey: string,
  shareFiles: ReadonlySet<string>,
  main: LoadedWorkspaceLayout,
  record: WindowViewRecord
): ReadonlySet<string> {
  const workspace = main.layout.workspaces[key]!
  const files = new Set(shareFiles)
  const untabbed = new Set([...untabbedEditorFiles(workspace)].map(editorFileKey))
  const tabbed = new Set(
    (workspace.editorFiles ?? []).map(editorFileKey).filter((fileKey) => !untabbed.has(fileKey))
  )
  for (const [fileKey, draft] of Object.entries(record.editorDrafts?.[key] ?? {})) {
    if (draft.file && !tabbed.has(fileKey)) {
      files.add(fileKey)
    }
  }
  for (const fileKey of untabbed) {
    if (untabbedDraftWriters.get(untabbedDraftKey(partition, key, fileKey)) === senderWindowKey) {
      files.add(fileKey)
    }
  }
  return files
}
