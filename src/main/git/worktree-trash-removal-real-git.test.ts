// Real Git + real Windows locks: an unforced rename-first removal refuses up front, deleting nothing;
// a forced one ends whatever holds the checkout and only that.
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, mkdtemp, open, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { installRealWorkerThreadChildProcesses } from '../worker-thread-child-process/worker-thread-child-process-real.test-fixtures'
import { removeTree } from '../../shared/file-write/windows-transient-lock-removal'
import { listWorktreesStrict } from './worktrees/catalog/worktree-listing'
import { removeWorktree } from './worktrees/removal/worktree-removal'
import { areWorktreePathsEqual } from './worktrees/catalog/worktree-path-comparison'
import { waitForPendingTrashDeletes } from './worktree-trash-removal'

const execFileAsync = promisify(execFile)

installRealWorkerThreadChildProcesses()

let scratchDir = ''
let repoPath = ''
let worktreePath = ''
const spawned: ChildProcess[] = []

/** Resolves once the OS has created the process, so its cwd handle is held. */
async function startProcess(program: string, args: string[], cwd: string): Promise<ChildProcess> {
  const child = spawn(program, args, { cwd, stdio: 'ignore', windowsHide: true })
  spawned.push(child)
  await once(child, 'spawn')
  return child
}

const IDLE = ['-e', 'setInterval(() => {}, 1000)']

async function git(args: string[], cwd: string): Promise<string> {
  return (await execFileAsync('git', args, { cwd })).stdout
}

const isRegistered = async (path: string) =>
  (await listWorktreesStrict(repoPath)).some((w) => areWorktreePathsEqual(w.path, path))

beforeEach(async () => {
  scratchDir = await realpath(await mkdtemp(join(tmpdir(), 'orca-worktree-trash-')))
  repoPath = join(scratchDir, 'repo')
  worktreePath = join(scratchDir, 'workspaces', 'feature')
  await mkdir(repoPath, { recursive: true })
  await git(['init', '-q'], repoPath)
  await git(['config', 'user.email', 'trash@example.invalid'], repoPath)
  await git(['config', 'user.name', 'Worktree Trash'], repoPath)
  await git(['config', 'gc.auto', '0'], repoPath)
  await writeFile(join(repoPath, 'seed.txt'), 'seed\n')
  await git(['add', '-A'], repoPath)
  await git(['commit', '-qm', 'seed'], repoPath)
  await git(['worktree', 'add', '-q', worktreePath, '-b', 'feature'], repoPath)
})

afterEach(async () => {
  await waitForPendingTrashDeletes()
  for (const child of spawned.splice(0)) {
    child.kill()
  }
  await removeTree(scratchDir)
})

describe.skipIf(process.platform !== 'win32')('rename-first worktree removal on Windows', () => {
  it('returns before the files are gone, then finishes the delete in the background', async () => {
    await mkdir(join(worktreePath, 'node_modules', 'pkg'), { recursive: true })
    await writeFile(join(worktreePath, 'node_modules', 'pkg', 'index.js'), 'x\n')
    await git(['add', '-A'], worktreePath)
    await git(['commit', '-qm', 'deps'], worktreePath)

    await removeWorktree(repoPath, worktreePath, false, { deleteBranch: false })

    expect(existsSync(worktreePath)).toBe(false)
    expect(await isRegistered(worktreePath)).toBe(false)
    await waitForPendingTrashDeletes()
    expect(existsSync(join(scratchDir, 'workspaces', '.orca-worktree-trash'))).toBe(false)
  })

  it('refuses at once, deleting nothing, while a process has its cwd inside the checkout', async () => {
    await startProcess(process.execPath, IDLE, worktreePath)

    await expect(
      removeWorktree(repoPath, worktreePath, false, { deleteBranch: false })
    ).rejects.toThrow(/open in another program[\s\S]*Nothing was deleted/)

    expect(existsSync(join(worktreePath, 'seed.txt'))).toBe(true)
    expect(await isRegistered(worktreePath)).toBe(true)
  })

  it.each([{ force: true }, { force: false, endHolders: true }])(
    'ends the programs using the checkout, and no others, for %o',
    async ({ force, endHolders }) => {
      const nested = join(worktreePath, 'a', 'b')
      const sibling = `${worktreePath}-2`
      await mkdir(nested, { recursive: true })
      await mkdir(sibling)
      // Running from inside the checkout blocks its deletion, not its move.
      const program = join(worktreePath, 'a', 'node-copy.exe')
      await copyFile(process.execPath, program)
      await git(['config', 'core.excludesFile', join(scratchDir, 'ignored')], repoPath)
      await writeFile(join(scratchDir, 'ignored'), 'node-copy.exe\n')
      const shell = await startProcess(process.execPath, IDLE, nested)
      const app = await startProcess(program, IDLE, scratchDir)
      const bystander = await startProcess(process.execPath, IDLE, sibling)
      const exits = Promise.all([once(shell, 'exit'), once(app, 'exit')])

      await removeWorktree(repoPath, worktreePath, force, { deleteBranch: false, endHolders })
      await exits
      await waitForPendingTrashDeletes()

      expect(existsSync(worktreePath)).toBe(false)
      expect(existsSync(join(scratchDir, 'workspaces', '.orca-worktree-trash'))).toBe(false)
      expect(await isRegistered(worktreePath)).toBe(false)
      expect(bystander.exitCode).toBeNull()
      expect(bystander.signalCode).toBeNull()
    }
  )

  it('unregisters a forced delete and frees its branch when the holder cannot be ended', async () => {
    // This process holds the file, and Orca never ends itself.
    const held = await open(join(worktreePath, 'seed.txt'), 'r')
    const cwd = process.cwd()
    await mkdir(join(worktreePath, 'cwd'))
    process.chdir(join(worktreePath, 'cwd'))
    try {
      const result = await removeWorktree(repoPath, worktreePath, true)

      expect(result).toMatchObject({ branchDeleted: true, leftoverFolder: worktreePath })
      expect(await isRegistered(worktreePath)).toBe(false)
      expect(await git(['branch', '--list', 'feature'], repoPath)).toBe('')
      expect(existsSync(join(worktreePath, '.git'))).toBe(false)
    } finally {
      process.chdir(cwd)
      await held.close()
    }
  }, 30_000)
})
