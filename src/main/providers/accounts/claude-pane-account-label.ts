import type { Store } from '../../persistence/loading-store/store'
import { normalizeClaudeConfigDir } from '../../rate-limits/service/service-types'
import { getClaudeProfileRouter } from '../../claude-accounts/profiles/routing/claude-profile-installed-router'

// Statusline posts carry CLAUDE_CONFIG_DIR; name the account that folder signs in.
export function resolveClaudePaneAccountLabel(
  store: Store,
  configDir: string | null
): string | null {
  const normalized = normalizeClaudeConfigDir(configDir)
  const router = getClaudeProfileRouter()
  if (normalized) {
    for (const account of store.getSettings().claudeManagedAccounts) {
      const homes = [
        account.managedAuthPath,
        account.wslLinuxAuthPath,
        router?.accountHome(account.id)
      ]
      if (homes.some((home) => normalizeClaudeConfigDir(home) === normalized)) {
        return account.email
      }
    }
  }
  if (
    !router ||
    (normalized && normalized !== normalizeClaudeConfigDir(router.systemDefaultHome()))
  ) {
    return null
  }
  return router.systemDefaultLogin(60_000)?.email ?? null
}
