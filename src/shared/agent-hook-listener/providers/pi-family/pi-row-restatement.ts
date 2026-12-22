import {
  normalizeAgentStatusPayload,
  type ParsedAgentStatusPayload
} from '../../../agent-status/contracts/agent-status-types'
import type { AgentHookEventPayload } from '../../listener-event'

type PiRowChange = {
  agentType?: unknown
  model?: string
  modelSwitchCommand?: unknown
  subagents?: unknown
}

/** Pi posts that change the model or children of an existing row without stating its turn. */
export function isPiRowRestatement(source: unknown, eventName: unknown): boolean {
  return (
    (source === 'pi' || source === 'omp' || source === 'prime-agent') &&
    (eventName === 'model_select' || eventName === 'subagents_update')
  )
}

/** Restate inter-turn model/child changes on an existing visible row; hidden resume placeholders carry no state. */
export function restatePiRow(
  previous: AgentHookEventPayload | undefined,
  eventName: unknown,
  { agentType, model, modelSwitchCommand, subagents }: PiRowChange
): ParsedAgentStatusPayload | null {
  if (
    !previous ||
    previous.providerSessionOnly === true ||
    previous.payload.agentType !== agentType ||
    (eventName === 'model_select' && !model)
  ) {
    return null
  }
  return normalizeAgentStatusPayload({
    ...previous.payload,
    // OMP stamps its model on every post, so a roster post can outlive the model_select it replaced.
    ...(model ? { model, modelSwitchCommand } : {}),
    subagents,
    ...finishedPiFamilySubagentStamp(previous.payload.subagents, subagents)
  })
}

/** Posts carry the whole live roster, so a child listed before and absent now just finished. */
export function finishedPiFamilySubagentStamp(
  previous: ParsedAgentStatusPayload['subagents'],
  next: unknown
): Pick<ParsedAgentStatusPayload, 'subagentCompletedAt' | 'subagentCompletedLabel'> {
  const nextIds = new Set(
    Array.isArray(next)
      ? next.flatMap((child: unknown) =>
          typeof child === 'object' && child !== null && 'id' in child ? [child.id] : []
        )
      : []
  )
  // Restatements spread the previous row, so clear a stale stamp when nothing finished.
  const finished = previous?.find((child) => !nextIds.has(child.id))
  return finished
    ? {
        subagentCompletedAt: Date.now(),
        subagentCompletedLabel: finished.description ?? finished.agentType
      }
    : { subagentCompletedAt: undefined, subagentCompletedLabel: undefined }
}
