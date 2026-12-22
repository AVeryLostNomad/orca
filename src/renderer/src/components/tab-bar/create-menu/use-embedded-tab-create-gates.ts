import { getExecutionHostIdForWorktree } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { workspaceOwnerKeys } from '@/lib/workspace/ownership/worktree-runtime-owner-state'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import { getRepoIdFromWorktreeId } from '../../../../../shared/worktree/id'
import {
  resolveDataStudioTabCreateGate,
  type DataStudioTabCreateGate
} from '../data-studio-tab-create-gate'
import { resolveVSCodeTabCreateGate, type VSCodeTabCreateGate } from '../vscode-tab-create-gate'

export type EmbeddedTabCreateGates = VSCodeTabCreateGate &
  DataStudioTabCreateGate & { hasNewScratchFile: boolean }

/** Which of VS Code, Data Studio and scratch files this workspace's + menu offers. */
export function useEmbeddedTabCreateGates({
  worktreeId,
  terminalOnly,
  hasVSCodeCallback,
  hasDataStudioCallback,
  hasScratchFileCallback
}: {
  worktreeId: string
  terminalOnly: boolean
  hasVSCodeCallback: boolean
  hasDataStudioCallback: boolean
  hasScratchFileCallback: boolean
}): EmbeddedTabCreateGates {
  const isLocalWorktree = useAppStoreFields(
    workspaceOwnerKeys,
    (state) => getExecutionHostIdForWorktree(state, worktreeId) === LOCAL_EXECUTION_HOST_ID
  )
  // Data Studio scopes connections per repo; workspaces without a real repo id
  // (floating terminal's synthetic id, group folder workspaces) never offer it.
  const hasRepoId = useAppStoreKey('repos', (repos) => {
    const candidate = getRepoIdFromWorktreeId(worktreeId)
    return repos.some((repo) => repo.id === candidate)
  })
  const vscodeEnabled = useAppStoreKey(
    'settings',
    (settings) => settings?.newTabVSCodeEnabled !== false
  )
  const dataStudioEnabled = useAppStoreKey(
    'settings',
    (settings) => settings?.newTabDataStudioEnabled !== false
  )
  return {
    ...resolveVSCodeTabCreateGate({
      terminalOnly,
      isLocalWorktree,
      hasCreateCallback: hasVSCodeCallback,
      settingEnabled: vscodeEnabled
    }),
    ...resolveDataStudioTabCreateGate({
      terminalOnly,
      isLocalWorktree,
      hasRepoId,
      hasCreateCallback: hasDataStudioCallback,
      settingEnabled: dataStudioEnabled
    }),
    // Scratch files live in the local app-owned scratch dir.
    hasNewScratchFile: !terminalOnly && isLocalWorktree && hasScratchFileCallback
  }
}
