import { mkdir, readdir, rename, rm, rmdir, stat } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import type { Store } from '../persistence/loading-store/store'
import type { Repo } from '../../shared/repository/repo-types'
import type {
  PreflightPrototypePromotionResult,
  PromotePrototypeArgs,
  PromotePrototypeResult,
  PrototypePromotionTarget
} from '../../shared/prototype-types'
import { isPathInsideOrEqual } from '../../shared/file-access/cross-platform-path'
import {
  isValidGithubAccountRefString,
  parseGithubAccountRef
} from '../../shared/github/github-account-ref'
import { gitExecFileAsync } from '../git/command-runner/git-exec-file'
import { ghExecFileAsync } from '../git/command-runner/hosted-cli/gh-exec-file'
import { gitPush } from '../git/remotes/remote'
import { listWorktreesStrict } from '../git/worktrees/catalog/worktree-listing'
import { extractExecError } from '../git/command-runner/process-capture/exec-error'
import { addLocalRepoFromPath } from '../ipc/repos/local-repo-registration'
import {
  findLocalPrototypeRepo,
  getPrototypesRoot,
  isInsidePrototypesRoot,
  isRegisteredRepoPath
} from './prototype-location'
import { stopProcessesUsingPath } from './prototype-process-release'
import { copyPath } from '../../shared/copy-path'

// Why: after stopping a leftover dev server, its npm/cmd/bash wrappers need a moment to exit too.
const MOVE_RETRY_DELAYS_MS = [150, 400, 1000, 2000]

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function errorCode(error: unknown): string | undefined {
  return error && typeof error === 'object' && 'code' in error
    ? (error as NodeJS.ErrnoException).code
    : undefined
}

async function validatePromotionTarget(
  store: Store,
  sourcePath: string,
  { parentPath, name }: PrototypePromotionTarget
): Promise<{ targetPath: string } | { error: string }> {
  const trimmedName = name.trim()
  const trimmedParent = parentPath.trim()
  if (!trimmedName) {
    return { error: 'Name cannot be empty' }
  }
  if (/[\\/]/.test(trimmedName) || trimmedName === '.' || trimmedName === '..') {
    return { error: 'Name cannot contain slashes or be "." / ".."' }
  }
  if (!trimmedParent || !isAbsolute(trimmedParent)) {
    return { error: 'Destination must be an absolute path' }
  }
  const targetPath = join(trimmedParent, trimmedName)
  if (
    isPathInsideOrEqual(getPrototypesRoot(), targetPath) ||
    isPathInsideOrEqual(sourcePath, targetPath)
  ) {
    return { error: 'Choose a destination outside the prototypes folder' }
  }
  if (isRegisteredRepoPath(store, targetPath)) {
    return { error: 'A project is already registered at that location' }
  }
  try {
    const existing = await stat(targetPath)
    if (!existing.isDirectory() || (await readdir(targetPath)).length > 0) {
      return { error: `"${trimmedName}" already exists at this location and is not empty.` }
    }
  } catch (error) {
    if (errorCode(error) !== 'ENOENT') {
      return { error: `Cannot access destination: ${errorMessage(error)}` }
    }
  }
  return { targetPath }
}

export async function preflightPrototypePromotion(
  store: Store,
  args: PrototypePromotionTarget & { repoId: string }
): Promise<PreflightPrototypePromotionResult> {
  const repo = findLocalPrototypeRepo(store, args.repoId)
  if (!repo || !(await isInsidePrototypesRoot(repo.path))) {
    return { error: 'Prototype not found' }
  }
  const target = await validatePromotionTarget(store, repo.path, args)
  return 'error' in target ? target : { sourcePath: repo.path, targetPath: target.targetPath }
}

/** Returns the names of leftover processes that had to be stopped to release the folder. */
async function moveDirectory(sourcePath: string, targetPath: string): Promise<string[]> {
  let stoppedProcesses: string[] | null = null
  for (let attempt = 0; ; attempt++) {
    try {
      await rename(sourcePath, targetPath)
      return stoppedProcesses ?? []
    } catch (error) {
      const code = errorCode(error)
      if (code === 'EXDEV') {
        await copyPath(sourcePath, targetPath, {
          recursive: true,
          errorOnExist: true,
          force: false,
          verbatimSymlinks: true
        })
        await rm(sourcePath, { recursive: true, force: true, maxRetries: 3 })
        return stoppedProcesses ?? []
      }
      // Why: Windows holds directory handles briefly after the prototype's terminals exit.
      const retryable = code === 'EBUSY' || code === 'EPERM' || code === 'EACCES'
      const delay = MOVE_RETRY_DELAYS_MS[attempt]
      if (!retryable || delay === undefined) {
        if (retryable && stoppedProcesses?.length === 0) {
          throw new Error(
            `${errorMessage(error)}. Another program (an editor, Explorer window, or process started from this prototype) still has files open in it; close it and try again.`
          )
        }
        throw error
      }
      // Why: a dev server started from a prototype terminal can outlive the shell that was closed.
      stoppedProcesses ??= await stopProcessesUsingPath(sourcePath)
      await new Promise((resolve) => setTimeout(resolve, delay))
    }
  }
}

function toGithubRepoName(name: string): string {
  const slug = name
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return slug || 'prototype'
}

async function publishToGithub(
  targetPath: string,
  name: string,
  args: PromotePrototypeArgs
): Promise<{ url?: string; warning?: string }> {
  const parsedRef =
    args.githubAccountRef && isValidGithubAccountRefString(args.githubAccountRef)
      ? parseGithubAccountRef(args.githubAccountRef)
      : null
  const host = parsedRef?.kind === 'gh-cli' ? parsedRef.host : undefined
  let url: string | undefined
  try {
    // Why: no --push; gh's push ignores Orca's per-project credential, gitPush below honors it.
    const { stdout } = await ghExecFileAsync(
      [
        'repo',
        'create',
        toGithubRepoName(name),
        args.githubVisibility === 'public' ? '--public' : '--private',
        '--source',
        targetPath,
        '--remote',
        'origin'
      ],
      {
        cwd: targetPath,
        idempotent: false,
        ...(host && host !== 'github.com' ? { env: { ...process.env, GH_HOST: host } } : {})
      }
    )
    url = stdout.match(/https?:\/\/\S+/)?.[0]
  } catch (error) {
    const { stderr } = extractExecError(error)
    return { warning: `GitHub repository was not created: ${stderr.trim() || errorMessage(error)}` }
  }
  try {
    await gitPush(targetPath)
  } catch (error) {
    return {
      url,
      warning: `Created ${url ?? 'the GitHub repository'} but push failed: ${errorMessage(error)}`
    }
  }
  return { url }
}

/** Caller must have already unregistered the prototype and stopped its terminals. */
export async function promotePrototype(
  store: Store,
  args: PromotePrototypeArgs
): Promise<PromotePrototypeResult> {
  const sourcePath = args.sourcePath
  if (!(await isInsidePrototypesRoot(sourcePath)) || isRegisteredRepoPath(store, sourcePath)) {
    return { error: 'Prototype not found' }
  }
  const target = await validatePromotionTarget(store, sourcePath, args)
  if ('error' in target) {
    return { ...target, ...(await restorePrototype(store, args)) }
  }
  const { targetPath } = target
  const name = args.name.trim()
  const warnings: string[] = []

  const linkedWorktreePaths = await listWorktreesStrict(sourcePath)
    .then((worktrees) =>
      worktrees
        .filter((worktree) => !worktree.isMainWorktree && !worktree.isBare && !worktree.prunable)
        .map((worktree) => worktree.path)
    )
    .catch(() => [] as string[])

  try {
    await mkdir(args.parentPath.trim(), { recursive: true })
    // Why: rename cannot replace a directory on Windows, and validation already proved it empty.
    await rmdir(targetPath).catch(() => {})
    const stopped = await moveDirectory(sourcePath, targetPath)
    if (stopped.length > 0) {
      warnings.push(
        `Stopped processes still running from the prototype folder: ${[...new Set(stopped)].join(', ')}`
      )
    }
  } catch (error) {
    return {
      error: `Failed to move prototype: ${errorMessage(error)}`,
      ...(await restorePrototype(store, args))
    }
  }

  if (linkedWorktreePaths.length > 0) {
    try {
      // `git worktree repair` needs Git 2.29+; older hosts get a manual-recovery warning.
      await gitExecFileAsync(['worktree', 'repair', ...linkedWorktreePaths], { cwd: targetPath })
    } catch (error) {
      warnings.push(
        `Moved, but its other worktrees could not be relinked. Run "git worktree repair" in ${targetPath}. (${errorMessage(error)})`
      )
    }
  }

  const registered = await addLocalRepoFromPath(
    store,
    targetPath,
    'git',
    name,
    args.githubAccountRef && isValidGithubAccountRefString(args.githubAccountRef)
      ? { newRecordFields: { githubAccountRef: args.githubAccountRef } }
      : undefined
  )
  if ('error' in registered) {
    return {
      error: `Moved to ${targetPath}, but adding it as a project failed: ${registered.error}`
    }
  }

  let githubUrl: string | undefined
  if (args.publishToGithub) {
    const published = await publishToGithub(targetPath, name, args)
    githubUrl = published.url
    if (published.warning) {
      warnings.push(published.warning)
    }
  }
  return { repo: registered.repo, ...(githubUrl ? { githubUrl } : {}), warnings }
}

async function restorePrototype(
  store: Store,
  args: PromotePrototypeArgs
): Promise<{ restoredPrototype?: Repo }> {
  try {
    await stat(args.sourcePath)
  } catch {
    return {}
  }
  const restored = await addLocalRepoFromPath(
    store,
    args.sourcePath,
    'git',
    args.prototypeDisplayName,
    { newRecordFields: { isPrototype: true } }
  )
  return 'error' in restored ? {} : { restoredPrototype: restored.repo }
}
