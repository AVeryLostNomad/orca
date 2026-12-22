import type { EditorGet, EditorSet } from '../types/editor-set-get'
import type { EditorSlice } from '../types/editor-slice'
import { withoutRecoveredStrandedDrafts } from '@/lib/workspace/persistence/stranded-editor-drafts'
import { addAdditionalValidWorkspaceKeys } from '@/lib/workspace/persistence/workspace-session-hydration-keys'
import { FLOATING_TERMINAL_WORKTREE_ID } from '../../../../../../shared/workspace/identity/floating-workspace-id'
import { folderWorkspaceKey } from '../../../../../../shared/workspace/identity/workspace-scope'
import { buildValidWorktreeIdsForSessionHydration } from '../../../../../../shared/worktree/catalog/degraded-repo-worktree-validity'
import { migrateHydratedEditorTabsAndGroups } from '../file-ids/hydrated-editor-file-ids'
import { buildHydratedEditorSessionState } from './hydrated-editor-session-state'
import { selectFolderWorkspaces } from '../../../workspaces/catalog/workspace-record-fields'
import { openWorkspaceEditorItem } from '../tabs/workspace-editor-item'
import { buildHydratedWorkingDocument } from '../actions/hydrated-working-document'

export function createHydrateEditorSession(
  set: EditorSet,
  get: EditorGet
): Pick<
  EditorSlice,
  'hydrateEditorSession' | 'strandedEditorDrafts' | 'settleRecoveredStrandedEditorDrafts'
> {
  return {
    strandedEditorDrafts: {},
    settleRecoveredStrandedEditorDrafts: (recovered) =>
      set((s) => {
        const next = withoutRecoveredStrandedDrafts(s.strandedEditorDrafts, recovered)
        return next === s.strandedEditorDrafts ? s : { strandedEditorDrafts: next }
      }),
    hydrateEditorSession: (session, options) => {
      set((s) => {
        const validWorktreeIds = buildValidWorktreeIdsForSessionHydration(
          s,
          Object.keys(session.openFilesByWorktree ?? {})
        )
        validWorktreeIds.add(FLOATING_TERMINAL_WORKTREE_ID)
        for (const workspace of selectFolderWorkspaces(s)) {
          validWorktreeIds.add(folderWorkspaceKey(workspace.id))
        }
        addAdditionalValidWorkspaceKeys(validWorktreeIds, options)
        const replaceKeys = options?.replaceWorkspaceKeys
          ? new Set(options.replaceWorkspaceKeys)
          : null
        if (replaceKeys) {
          for (const key of replaceKeys) {
            validWorktreeIds.add(key)
          }
        }

        const { state, editorFileIdMigrationsByWorktree } = buildHydratedEditorSessionState(
          session,
          validWorktreeIds,
          // Why: use the store's activeWorktreeId — hydrateWorkspaceSession may have nulled an invalid ID, and we must respect that.
          s.activeWorktreeId,
          (file, persisted) => buildHydratedWorkingDocument(s, file, persisted),
          new Set(options?.wslMovedChatWorkspaceKeys),
          replaceKeys
            ? {
                current: s,
                replaceWorkspaceKeys: replaceKeys,
                preserveActiveSelection: options?.preserveActiveSelection
              }
            : undefined
        )
        return {
          ...state,
          ...migrateHydratedEditorTabsAndGroups(s, editorFileIdMigrationsByWorktree)
        }
      })
      // A restored dirty document must stay reachable from a visible tab, or its recovery text is unclosable.
      const memberships = { ...get().workingDocumentIdsByTab }
      let recoveredMemberships = false
      for (const file of get().openFiles) {
        const documentIds = memberships[file.id]
        if (!file.isDirty || !documentIds?.length) {
          continue
        }
        const tabs = (get().unifiedTabsByWorktree[file.worktreeId] ?? []).filter(
          (tab) => tab.contentType === 'editor' && tab.entityId === file.id
        )
        if (tabs.length === 0) {
          // The file itself holds its document until main draws the tab.
          openWorkspaceEditorItem(
            get(),
            file.id,
            file.worktreeId,
            file.relativePath,
            'editor',
            false,
            undefined,
            'none'
          )
          continue
        }
        for (const tab of tabs) {
          memberships[tab.id] = documentIds
        }
        if (!tabs.some((tab) => tab.id === file.id)) {
          delete memberships[file.id]
        }
        recoveredMemberships = true
      }
      if (recoveredMemberships) {
        set({ workingDocumentIdsByTab: memberships })
      }
    }
  }
}
