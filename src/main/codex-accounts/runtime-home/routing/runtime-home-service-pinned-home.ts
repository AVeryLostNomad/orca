import { normalizeCodexRuntimeSelection } from '../../account-management/runtime-selection'
import { ManagedCodexHomeTemporarilyUnavailableError } from '../../managed-homes/host-codex-managed-home-ownership'
import type { CodexHomeLaunchOptions } from '../runtime-home-service-types'
import { materializeManagedCodexHome } from './managed-codex-home-materialization'
import { CodexRuntimeHomeManagedHome } from './runtime-home-service-managed-home'

export abstract class CodexRuntimeHomePinnedHome extends CodexRuntimeHomeManagedHome {
  /**
   * Launch home for a project-pinned host account that is not the global
   * selection. Unlike the selected-account path this leaves selection/sync
   * state alone, so other panes keep following the global selection.
   * Null = no usable pin (unknown, WSL, already selected, or untrusted home).
   */
  protected async preparePinnedManagedHostHomeForLaunch(
    accountId: string,
    deferConfigSync?: CodexHomeLaunchOptions['deferConfigSync']
  ): Promise<string | null> {
    const settings = this.store.getSettings()
    const account = this.getActiveAccount(settings.codexManagedAccounts, accountId)
    if (
      !account ||
      this.getWslManagedHomePath(account) ||
      normalizeCodexRuntimeSelection(settings).host === account.id
    ) {
      return null
    }
    const resolved = await this.resolveSelfContainedManagedHomeAsync(account)
    if (resolved.kind === 'indeterminate') {
      throw new ManagedCodexHomeTemporarilyUnavailableError()
    }
    if (resolved.kind !== 'owned') {
      console.warn('[codex-project-pin] pinned account home is not Orca-owned; using selection')
      return null
    }
    await this.prepareAccountHistory(resolved.homePath, { forLaunch: true })
    materializeManagedCodexHome(resolved.homePath, deferConfigSync)
    return resolved.homePath
  }
}
