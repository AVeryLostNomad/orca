import * as codexHomes from '../../../codex/configuration/homes/codex-home-paths'
import { syncSystemConfigIntoManagedCodexHome } from '../../../codex/configuration/settings/codex-config-mirror'
import type { CodexHomeLaunchOptions } from '../runtime-home-service-types'

/** Brings the system home's resources and config into a managed home ahead of its launch. */
export function materializeManagedCodexHome(
  homePath: string,
  deferConfigSync: CodexHomeLaunchOptions['deferConfigSync']
): void {
  codexHomes.syncSystemCodexResourcesIntoManagedHome(homePath)
  ;(deferConfigSync ?? syncSystemConfigIntoManagedCodexHome)({
    runtimeHomePath: homePath,
    systemHomePath: codexHomes.getSystemCodexHomePath()
  })
}
