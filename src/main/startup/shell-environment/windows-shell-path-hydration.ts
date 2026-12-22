import { resolveWindowsPowerShellSpawnChain } from '../../providers/shell-launch/windows/powershell-executable'
import {
  resolveWindowsGitBashShellPath,
  warmGitBashAvailabilityCache,
  seedDefaultGitBashAvailability
} from '../../pty/shell-startup/git-bash'
import type { WindowsPowerShellImplementation } from '../../providers/shell-launch/windows/powershell'
import {
  windowsDiscovery,
  publishShellConfiguration
} from '../../worker-thread-child-process/windows-discovery'
import { win32 as pathWin32 } from 'node:path'
import { resolveEffectiveWindowsPowerShell } from '../../providers/shell-launch/windows/powershell'
import type { DiscoveryResult } from '../../worker-thread-child-process/worker-thread-child-process-protocol'
import {
  configureWindowsShellPathHydration,
  hydrateShellPath,
  mergePathSegments,
  type HydrationResult
} from './hydrate-shell-path'

export type WindowsShellPathHydrationOutcome = {
  shell: string
  durationMs: number
  result: HydrationResult | null
  added: string[]
}

type WindowsShellPathHydrationOptions = {
  configure?: (
    shell: string | null | undefined,
    gitBashPath: string | null,
    fallbackShell: string | null
  ) => void
  hydrate?: () => Promise<HydrationResult>
  merge?: (segments: string[]) => string[]
  resolveGitBashPath?: (shell: string) => string | null
  resolvePowerShellChain?: (family: 'powershell.exe' | 'pwsh.exe') => string[]
  warn?: (error: unknown) => void
  report?: (outcome: WindowsShellPathHydrationOutcome) => void
}

export function createWindowsShellPathHydration(options: WindowsShellPathHydrationOptions = {}) {
  const configure = options.configure ?? configureWindowsShellPathHydration
  const hydrate = options.hydrate ?? hydrateShellPath
  const merge = options.merge ?? mergePathSegments
  const { report } = options
  const warn =
    options.warn ??
    ((error: unknown) => {
      console.warn('[shell-path] Windows profile hydration failed; using inherited PATH:', error)
    })
  let generation = 0
  let ready = Promise.resolve()
  let configuredShellName = ''
  const worker =
    options.resolveGitBashPath || options.resolvePowerShellChain ? undefined : windowsDiscovery
  if (!worker && !options.resolveGitBashPath) {
    void warmGitBashAvailabilityCache()
  }

  const select = (
    requested: string | null | undefined,
    implementation?: WindowsPowerShellImplementation
  ): Promise<boolean> => {
    const shell = requested?.trim() || 'powershell.exe'
    const version = ++generation
    configuredShellName = pathWin32.basename(shell).toLowerCase()
    if (!worker) {
      const result = selectWindowsShell(
        { shell, implementation },
        options.resolveGitBashPath,
        options.resolvePowerShellChain
      )
      configure(result.shell, result.gitBashPath, result.fallback)
      return Promise.resolve(true)
    }
    const defaultBash = /^(git-bash|bash(?:\.exe)?)$/i.test(shell)
    if (!defaultBash) {
      void warmGitBashAvailabilityCache()
    }
    return publishShellConfiguration(async (signal) => {
      try {
        const result = await worker.query({ kind: 'shell', shell, implementation }, signal)
        if (version !== generation || result.kind !== 'shell') {
          return false
        }
        if (defaultBash) {
          seedDefaultGitBashAvailability(result.gitBashPath)
        }
        configure(result.shell, result.gitBashPath, result.fallback)
        return true
      } catch (error) {
        if (version === generation) {
          warn(error)
        }
        return false
      }
    })
  }

  return {
    configure: (shell, implementation?: WindowsPowerShellImplementation) => {
      ready = select(shell, implementation).then(() => {})
    },
    hydrate: (shell, implementation?: WindowsPowerShellImplementation) => {
      const configured = select(shell, implementation)
      const requestGeneration = generation
      ready = configured.then(async (ok) => {
        if (!ok || requestGeneration !== generation) {
          return
        }
        const startedAt = performance.now()
        let result: HydrationResult | null = null
        let added: string[] = []
        try {
          result = await hydrate()
          if (requestGeneration === generation && result.ok) {
            added = merge(result.segments)
          }
        } catch (error) {
          if (requestGeneration === generation) {
            warn(error)
          }
        }
        if (requestGeneration === generation) {
          try {
            report?.({
              shell: configuredShellName,
              durationMs: performance.now() - startedAt,
              result,
              added
            })
          } catch {
            // Diagnostics must never fail PATH hydration.
          }
        }
      })
      return ready
    },
    whenReady: async () => {
      let pending = ready
      while (true) {
        await pending
        if (pending === ready) {
          return
        }
        pending = ready
      }
    }
  }
}

export function selectWindowsShell(
  { shell, implementation }: { shell: string; implementation?: WindowsPowerShellImplementation },
  resolveGitBashPath: (shell: string) => string | null = resolveWindowsGitBashShellPath,
  resolvePowerShellChain: (
    family: 'powershell.exe' | 'pwsh.exe'
  ) => string[] = resolveWindowsPowerShellSpawnChain
): Extract<DiscoveryResult, { kind: 'shell' }> {
  const basename = pathWin32.basename(shell).toLowerCase()
  const family = resolveEffectiveWindowsPowerShell({
    shellFamily: basename === 'powershell.exe' || basename === 'pwsh.exe' ? basename : undefined,
    implementation,
    pwshAvailable: true
  })
  if (!family) {
    return { kind: 'shell', shell, gitBashPath: resolveGitBashPath(shell), fallback: null }
  }
  const [profile = 'cmd.exe', ...rest] = resolvePowerShellChain(family)
  const fallback = rest.find((candidate) =>
    /^(?:powershell|pwsh)\.exe$/i.test(pathWin32.basename(candidate))
  )
  return { kind: 'shell', shell: profile, gitBashPath: null, fallback: fallback ?? null }
}
