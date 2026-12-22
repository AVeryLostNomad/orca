import { getExecutionHostIdForWorktree } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { workspaceOwnerKeys } from '@/lib/workspace/ownership/worktree-runtime-owner-state'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import { resolveVSCodeTabCreateGate, type VSCodeTabCreateGate } from '../vscode-tab-create-gate'

export type EmbeddedTabCreateGates = VSCodeTabCreateGate & { hasNewScratchFile: boolean }

/** Which of VS Code and scratch files this workspace's + menu offers. */
export function useEmbeddedTabCreateGates({
  worktreeId,
  terminalOnly,
  hasVSCodeCallback,
  hasScratchFileCallback
}: {
  worktreeId: string
  terminalOnly: boolean
  hasVSCodeCallback: boolean
  hasScratchFileCallback: boolean
}): EmbeddedTabCreateGates {
  const isLocalWorktree = useAppStoreFields(
    workspaceOwnerKeys,
    (state) => getExecutionHostIdForWorktree(state, worktreeId) === LOCAL_EXECUTION_HOST_ID
  )
  const vscodeEnabled = useAppStoreKey(
    'settings',
    (settings) => settings?.newTabVSCodeEnabled !== false
  )
  return {
    ...resolveVSCodeTabCreateGate({
      terminalOnly,
      isLocalWorktree,
      hasCreateCallback: hasVSCodeCallback,
      settingEnabled: vscodeEnabled
    }),
    // Scratch files live in the local app-owned scratch dir.
    hasNewScratchFile: !terminalOnly && isLocalWorktree && hasScratchFileCallback
  }
}
