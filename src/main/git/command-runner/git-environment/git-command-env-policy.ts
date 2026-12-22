import type { GitSshPolicyMode } from '../../../../shared/git/commands/git-ssh-policy-env'
import {
  gitOptionalLocksDisabledEnv,
  nonInteractiveGitEnv,
  type GitEnvRecipe
} from './git-process-env'

export type GitCommandEnvPolicy = {
  env?: NodeJS.ProcessEnv
  gitEnvRecipe?: GitEnvRecipe
  mode: GitSshPolicyMode
}

/** A command that contacts no remote needs no SSH probe; without caller env, the spawner composes it from a recipe. */
export function localGitCommandEnvPolicy(
  env: NodeJS.ProcessEnv | undefined,
  disableOptionalLocks: boolean
): GitCommandEnvPolicy {
  return env === undefined
    ? {
        gitEnvRecipe: {
          nonInteractive: true,
          ...(disableOptionalLocks ? { optionalLocksDisabled: true } : {})
        },
        mode: 'default'
      }
    : {
        env: disableOptionalLocks
          ? gitOptionalLocksDisabledEnv(nonInteractiveGitEnv(env))
          : nonInteractiveGitEnv(env),
        mode: 'default'
      }
}
