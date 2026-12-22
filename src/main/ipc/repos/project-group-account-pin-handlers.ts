import type { BrowserWindow } from 'electron'
import { prewarmGithubAccountTokens } from '../../github/github-account-env'
import type { Store } from '../../persistence/loading-store/store'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import {
  ProjectGroupClearDescendantAccountPinsArgs,
  parseProjectGroupIpcArgs
} from './repo-ipc-arg-schemas'
import { notifyReposChanged } from './repos-changed-notification'

export function registerProjectGroupAccountPinHandlers(
  mainWindow: BrowserWindow | null,
  store: Store,
  ipc: IpcHandleRegistrar
): void {
  ipc.handle('projectGroups:clearDescendantAccountPins', (_event, rawArgs: unknown) => {
    const args = parseProjectGroupIpcArgs(
      ProjectGroupClearDescendantAccountPinsArgs,
      rawArgs,
      'invalid_project_group_clear_descendant_account_pins_args'
    )
    const result = store.clearProjectGroupDescendantAccountPins(args.groupId, args.field)
    if (result) {
      notifyReposChanged(mainWindow)
      prewarmGithubAccountTokens()
    }
    return result
  })
}
