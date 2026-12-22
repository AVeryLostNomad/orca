import { isAgentNeedsInputAlert } from './mobile-push-alert'
import type { HostNotificationSettings, NotificationSettings } from './notification-settings-types'

type SourceGateSettings = HostNotificationSettings &
  Pick<NotificationSettings, 'subagentTaskComplete'>

/** The desktop's per-source preferences; paired phones receive an alert only when this allows it. */
export function isNotificationSourceEnabled(
  settings: SourceGateSettings,
  source: string,
  agentState: string | undefined
): boolean {
  if (!settings.enabled) {
    return false
  }
  if (source === 'terminal-bell') {
    return settings.terminalBell
  }
  if (source === 'subagent-task-complete') {
    return settings.subagentTaskComplete === true
  }
  if (source !== 'agent-task-complete') {
    return true
  }
  return isAgentNeedsInputAlert(source, agentState)
    ? settings.agentNeedsInput
    : settings.agentTaskComplete
}

export function alertsOnViewedPrompts(
  settings: Pick<NotificationSettings, 'suppressWhenFocused'> | undefined
): boolean {
  return settings?.suppressWhenFocused === false
}
