import {
  isGitConfigEnvKey,
  readValidGitConfigEnvCount
} from '../../../../shared/git/commands/git-credential-prompt-env'

/** Append Git >= 2.31 config-env entries after the caller's own; malformed inherited entries are dropped. */
export function appendGitConfigEnv(
  env: NodeJS.ProcessEnv,
  entries: readonly (readonly [key: string, value: string])[]
): NodeJS.ProcessEnv {
  const next = { ...env }
  let count = readValidGitConfigEnvCount(next)
  if (count === null) {
    for (const key of Object.keys(next)) {
      if (isGitConfigEnvKey(key)) {
        delete next[key]
      }
    }
    count = 0
  }
  for (const [index, [key, value]] of entries.entries()) {
    next[`GIT_CONFIG_KEY_${count + index}`] = key
    next[`GIT_CONFIG_VALUE_${count + index}`] = value
  }
  next.GIT_CONFIG_COUNT = String(count + entries.length)
  return next
}
