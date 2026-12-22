import type { WslHookRelayManager } from '../../../agent-hooks/wsl-relay/wsl-hook-relay-manager'
import type { PiAgentKind } from '../../../../shared/agent-launch/catalog/pi-agent-kind'

/** Points an explicit Pi/OMP launch at the agent files the relay installed inside the distro. */
export function applyWslGuestPiAgentPaths(
  baseEnv: Record<string, string>,
  wslHookRelay: WslHookRelayManager,
  distro: string | null,
  agentKind: PiAgentKind | null
): void {
  if (agentKind === 'pi') {
    const guestPiDir = wslHookRelay.getGuestAgentPath(distro, 'pi')
    if (guestPiDir) {
      baseEnv.ORCA_PI_SOURCE_AGENT_DIR = guestPiDir
    }
  } else if (agentKind === 'omp') {
    const guestOmpExtension = wslHookRelay.getGuestAgentPath(distro, 'omp')
    if (guestOmpExtension) {
      baseEnv.ORCA_OMP_STATUS_EXTENSION = guestOmpExtension
    }
  }
}
