import {
  CLAUDE_STATUSLINE_PATHNAME,
  readClaudeStatusLineForm,
  readClaudeStatusLineRateLimits
} from '../../../shared/agent-usage/rate-limits/claude-statusline-rate-limits'
import { readClaudeStatusLineModel } from '../../../shared/agent-hook-listener/providers/claude/lifecycle/claude-statusline-model'
import { parsePaneUsageBody } from '../../../shared/pane-usage-body'
import { OMP_USAGE_PATHNAME } from '../../../shared/pane-usage-types'
import { AgentHookServerClaudeStatusLineModel } from './server-claude-statusline-model'
import type { ServerPaneUsageListener } from './server-types'

/** Usage posts from a pane's agent: Claude's statusline and OMP's reports. */
export abstract class AgentHookServerPaneUsage extends AgentHookServerClaudeStatusLineModel {
  protected onPaneUsage: ServerPaneUsageListener = null

  // Pane-scoped agent usage lets the status bar follow the focused pane's account.
  setPaneUsageListener(listener: ServerPaneUsageListener): void {
    this.onPaneUsage = listener
  }

  /** False when `pathname` is not a usage route. */
  protected receiveUsagePost(pathname: string, body: unknown): boolean {
    if (pathname === CLAUDE_STATUSLINE_PATHNAME) {
      if (this.acceptsClaudeRoute(body)) {
        this.receiveClaudeStatusLine(body)
      }
      return true
    }
    if (pathname === OMP_USAGE_PATHNAME) {
      const snapshot = parsePaneUsageBody(body)
      if (snapshot) {
        this.onPaneUsage?.({ ...snapshot, paneKey: this.resolvePaneKeyAlias(snapshot.paneKey) })
      }
      return true
    }
    return false
  }

  private receiveClaudeStatusLine(body: unknown): void {
    const form = readClaudeStatusLineForm(body)
    if (!form) {
      return
    }
    const statusLineEvent = readClaudeStatusLineRateLimits(form)
    if (statusLineEvent) {
      const { paneKey } = statusLineEvent
      this.onClaudeStatusLine?.({
        ...statusLineEvent,
        paneKey: paneKey ? this.resolvePaneKeyAlias(paneKey) : paneKey
      })
    }
    const modelReport = readClaudeStatusLineModel(form)
    if (modelReport) {
      this.applyClaudeStatusLineModel(modelReport)
    }
  }
}
