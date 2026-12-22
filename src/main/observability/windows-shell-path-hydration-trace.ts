import type { WindowsShellPathHydrationOutcome } from '../startup/shell-environment/windows-shell-path-hydration'
import { startSpan } from './tracer'

// Why: shell segments go ahead of the inherited PATH, and every bare-name spawn stats them
// synchronously, so a network folder there (Git Bash's `~/bin` on a mapped home) stalls main.
const MAX_REPORTED_OFF_SYSTEM_DRIVE_SEGMENTS = 5

function isOffSystemDriveSegment(segment: string, systemDrive: string): boolean {
  const normalized = segment.trim()
  if (normalized.startsWith('\\\\') || normalized.startsWith('//')) {
    return true
  }
  const drive = /^([a-z]):/i.exec(normalized)?.[1]
  return drive !== undefined && `${drive}:`.toLowerCase() !== systemDrive.toLowerCase()
}

export function recordWindowsShellPathHydration(outcome: WindowsShellPathHydrationOutcome): void {
  const segments = outcome.result?.segments ?? []
  const systemDrive = process.env.SystemDrive ?? 'C:'
  const offSystemDrive = segments
    .map((segment, index) => ({ segment, index }))
    .filter(({ segment }) => isOffSystemDriveSegment(segment, systemDrive))
    .slice(0, MAX_REPORTED_OFF_SYSTEM_DRIVE_SEGMENTS)
    .map(({ segment, index }) => `${index}:${segment}`)
  const span = startSpan('shell_path.hydration', {
    attributes: {
      shell: outcome.shell,
      ok: outcome.result?.ok ?? false,
      failureReason: outcome.result ? outcome.result.failureReason : 'threw',
      durationMs: Math.round(outcome.durationMs),
      prependedSegmentCount: segments.length,
      addedSegmentCount: outcome.added.length,
      offSystemDriveSegments: offSystemDrive.join('; ')
    }
  })
  span.end()
}
