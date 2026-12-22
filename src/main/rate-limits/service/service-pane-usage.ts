import type { ClaudeStatusLineRateLimits } from '../../../shared/agent-usage/rate-limits/claude-statusline-rate-limits'
import type { PaneUsageLimit, PaneUsageSnapshot } from '../../../shared/pane-usage-types'
import { mapClaudeUsageWindow } from '../providers/claude/claude-usage-window'
import { RateLimitServiceLiveUsage } from './service-live-usage'

/** Usage each agent pane reports for the account it runs on. */
export abstract class RateLimitServicePaneUsage extends RateLimitServiceLiveUsage {
  ingestPaneUsage(snapshot: PaneUsageSnapshot): void {
    if (this.paneUsage.record(snapshot)) {
      this.pushToRenderer()
    }
  }

  /** Every Claude pane reports its own account, including ones the host bar does not select. */
  ingestClaudePaneUsage(event: ClaudeStatusLineRateLimits, label: string | null): void {
    if (!event.paneKey) {
      return
    }
    const now = Date.now()
    const previous = this.paneUsage.get(event.paneKey)
    const previousLimits = previous?.agent === 'claude' ? (previous.accounts[0]?.limits ?? []) : []
    const windows = [
      { id: 'anthropic:5h', label: 'Claude 5 Hour', raw: event.fiveHour, windowMinutes: 300 },
      { id: 'anthropic:7d', label: 'Claude 7 Day', raw: event.sevenDay, windowMinutes: 10080 }
    ]
    const limits: PaneUsageLimit[] = []
    for (const { id, label: limitLabel, raw, windowMinutes } of windows) {
      const window = mapClaudeUsageWindow(raw ?? undefined, windowMinutes)
      // Partial statusline payloads keep the other window until it resets.
      const limit = window
        ? {
            id,
            label: limitLabel,
            usedPercent: window.usedPercent,
            windowMinutes,
            resetsAt: window.resetsAt
          }
        : previousLimits.find((entry) => entry.id === id && (entry.resetsAt ?? Infinity) > now)
      if (limit) {
        limits.push(limit)
      }
    }
    this.ingestPaneUsage({
      paneKey: event.paneKey,
      agent: 'claude',
      updatedAt: now,
      accounts: [{ provider: 'anthropic', label, active: true, limits }],
      session: null
    })
  }
}
