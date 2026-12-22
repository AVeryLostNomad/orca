import type { GlobalSettings } from '../../../shared/settings/global-settings-types'

/** The provider accounts the runtime reads from settings: which exist, which are active, and how they switch. */
export type RuntimeAccountSettings = {
  githubPatAccounts?: GlobalSettings['githubPatAccounts']
  claudeManagedAccounts?: GlobalSettings['claudeManagedAccounts']
  activeClaudeManagedAccountId?: GlobalSettings['activeClaudeManagedAccountId']
  activeClaudeManagedAccountIdsByRuntime?: GlobalSettings['activeClaudeManagedAccountIdsByRuntime']
  activeCodexManagedAccountId?: GlobalSettings['activeCodexManagedAccountId']
  activeCodexManagedAccountIdsByRuntime?: GlobalSettings['activeCodexManagedAccountIdsByRuntime']
  codexManagedAccounts?: GlobalSettings['codexManagedAccounts']
  codexShareHistoryAcrossAccounts?: GlobalSettings['codexShareHistoryAcrossAccounts']
  providerAccountOrder?: GlobalSettings['providerAccountOrder']
  automaticAccountSwitching?: GlobalSettings['automaticAccountSwitching']
  pausedAccounts?: GlobalSettings['pausedAccounts']
  automaticAccountSwitchHistory?: GlobalSettings['automaticAccountSwitchHistory']
  automaticAccountSwitchFloors?: GlobalSettings['automaticAccountSwitchFloors']
  managedAccountDisplayNames?: GlobalSettings['managedAccountDisplayNames']
}
