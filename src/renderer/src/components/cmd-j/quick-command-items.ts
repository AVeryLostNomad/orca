import { Play } from 'lucide-react'
import {
  getTerminalQuickCommandScope,
  normalizeTerminalQuickCommands
} from '../../../../shared/terminal/quick-commands/terminal-quick-commands'
import { partitionCurrentProjectFirst } from '../../../../shared/command-bar-preferences'
import type { TerminalQuickCommand } from '../../../../shared/terminal/quick-commands/terminal-quick-command-types'
import type { HostedTerminalQuickCommand } from '@/lib/terminal/quick-commands/use-terminal-quick-command-hosts'
import { runQuickCommandInNewTab } from '@/lib/terminal/quick-commands/run-quick-command-in-new-tab'
import { translate } from '@/i18n/i18n'
import type { CmdJQuickAction } from './quick-actions'
import { getWorkspaceScopedActionAvailability } from './quick-action-context'

export const QUICK_COMMAND_ACTION_ID_PREFIX = 'quick-command:'

/** One "Run: <label>" palette item per quick command for the active repo: saved project, saved global, then package.json scripts. */
export function buildQuickCommandItems(args: {
  activeRepoId: string | null
  quickCommands: unknown
  packageScripts?: readonly HostedTerminalQuickCommand[]
}): CmdJQuickAction[] {
  const matching = normalizeTerminalQuickCommands(args.quickCommands).filter((command) => {
    const scope = getTerminalQuickCommandScope(command)
    return scope.type === 'global' || scope.repoId === args.activeRepoId
  })
  // The active project's own commands lead its global ones.
  const commands = partitionCurrentProjectFirst(
    matching,
    (command) => getTerminalQuickCommandScope(command).type === 'repo'
  )

  return [
    ...commands.map((command) => buildQuickCommandItem({ command })),
    ...(args.packageScripts ?? []).map((entry) =>
      buildQuickCommandItem({
        command: entry.command,
        idSuffix: `auto:${entry.key}`,
        historyId: entry.key,
        description: translate(
          'auto.components.cmd.j.quickCommands.packageScriptDesc',
          'Run this script from {{value0}} in a new terminal tab.',
          { value0: entry.source?.packageJsonPath ?? 'package.json' }
        )
      })
    )
  ]
}

function buildQuickCommandItem({
  command,
  idSuffix = command.id,
  historyId,
  description
}: {
  command: TerminalQuickCommand
  idSuffix?: string
  historyId?: string
  description?: string
}): CmdJQuickAction {
  return {
    id: `${QUICK_COMMAND_ACTION_ID_PREFIX}${idSuffix}`,
    kind: 'action',
    title: translate('auto.components.cmd.j.quickCommands.run', 'Run: {{value0}}', {
      value0: command.label
    }),
    description:
      description ??
      (command.action === 'agent-prompt'
        ? translate(
            'auto.components.cmd.j.quickCommands.agentDesc',
            'Start {{value0}} with this saved prompt.',
            { value0: command.agent }
          )
        : translate(
            'auto.components.cmd.j.quickCommands.terminalDesc',
            'Run this saved command in a new terminal tab.'
          )),
    icon: Play,
    verbKeywords: [
      command.label,
      translate('auto.components.cmd.j.quickCommands.kw.run', 'run'),
      translate('auto.components.cmd.j.quickCommands.kw.quickCommand', 'quick command'),
      ...(command.action === 'agent-prompt' ? [] : [command.command])
    ],
    isAvailable: (ctx) => getWorkspaceScopedActionAvailability(ctx),
    run: async (ctx) => {
      const availability = getWorkspaceScopedActionAvailability(ctx)
      if (!availability.available) {
        return { status: 'unavailable', reason: availability.reason }
      }
      if (!ctx.activeWorktreeId) {
        return { status: 'unavailable', reason: 'no-active-workspace' }
      }
      runQuickCommandInNewTab({
        command,
        worktreeId: ctx.activeWorktreeId,
        groupId: ctx.activeGroupId ?? undefined,
        ...(historyId ? { historyId } : {})
      })
      return { status: 'ok' }
    }
  }
}
