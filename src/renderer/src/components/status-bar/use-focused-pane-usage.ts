import { useEffect } from 'react'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { RateLimitState } from '../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { resolveClaudePaneAccountUsage } from './claude-pane-account-usage'
import { resolveFocusedPaneUsage, type FocusedPaneUsage } from './focused-pane-usage'
import { useFocusedPaneAgent } from './use-focused-pane-agent'

/** Usage for the focused pane: its live report, else (Claude) the account its transcript belongs to. */
export function useFocusedPaneUsage(
  rateLimits: RateLimitState,
  remoteOwned: boolean
): FocusedPaneUsage | null {
  const { paneKey, agent, transcriptPath } = useFocusedPaneAgent()
  const savedAccounts = useAppStoreKey('settings', (settings) => settings?.claudeManagedAccounts)
  const activeAccountId = useAppStoreKey(
    'settings',
    (settings) =>
      settings?.activeClaudeManagedAccountIdsByRuntime?.host ??
      settings?.activeClaudeManagedAccountId ??
      null
  )
  const reported = resolveFocusedPaneUsage(rateLimits, paneKey, agent)
  // Why: transcript folders name this device's accounts, which say nothing about a remote owner's.
  const fallback =
    !reported && !remoteOwned && paneKey && agent === 'claude'
      ? resolveClaudePaneAccountUsage({
          rateLimits,
          paneKey,
          transcriptPath,
          savedAccounts: savedAccounts ?? [],
          activeAccountId
        })
      : null
  const needsInactiveFetch = fallback?.needsInactiveFetch === true
  useEffect(() => {
    if (needsInactiveFetch) {
      void appStoreActions.fetchInactiveClaudeAccountUsage()
    }
  }, [needsInactiveFetch, paneKey])
  return reported ?? fallback?.usage ?? null
}
