import { afterEach, describe, expect, it, vi } from 'vitest'
import { recordSubprocessSpawn } from './main-thread-churn-probe'
import { reportSpawnBlock, setSpawnBlockObserver, type SpawnBlock } from './spawn-block-observer'

afterEach(() => {
  setSpawnBlockObserver(null)
})

describe('spawn block observer', () => {
  it('forwards each reported block to the installed observer', () => {
    const blocks: SpawnBlock[] = []
    setSpawnBlockObserver((block) => blocks.push(block))
    const block = { command: 'wsl.exe', args: ['--list'], blockMs: 7, sync: true, timedOut: true }
    reportSpawnBlock(block)
    expect(blocks).toEqual([block])
  })

  it('keeps whether a process-host spawn was synchronous or timed out', () => {
    const blocks: SpawnBlock[] = []
    setSpawnBlockObserver((block) => blocks.push(block))
    recordSubprocessSpawn('git', ['status'], 3)
    recordSubprocessSpawn('whoami', [], 5000, { sync: true, timedOut: true })
    expect(blocks).toMatchObject([
      { command: 'git', sync: false, timedOut: false },
      { command: 'whoami', sync: true, timedOut: true }
    ])
  })

  it('never lets a throwing observer fail the spawn', () => {
    setSpawnBlockObserver(
      vi.fn(() => {
        throw new Error('observer broke')
      })
    )
    expect(() =>
      reportSpawnBlock({ command: 'git', args: [], blockMs: 1, sync: false, timedOut: false })
    ).not.toThrow()
  })
})
