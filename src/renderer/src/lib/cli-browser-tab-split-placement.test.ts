import { describe, expect, it } from 'vitest'
import { resolveCliBrowserTabSplitPlacement } from './cli-browser-tab-split-placement'

const WT = 'wt-1'
const split = {
  type: 'split',
  direction: 'horizontal',
  first: { type: 'leaf', groupId: 'left' },
  second: { type: 'leaf', groupId: 'right' }
} as const

describe('resolveCliBrowserTabSplitPlacement', () => {
  it('splits beside the active pane in the requested direction', () => {
    expect(
      resolveCliBrowserTabSplitPlacement(
        {
          layoutByWorktree: { [WT]: split },
          activeGroupIdByWorktree: { [WT]: 'right' },
          groupsByWorktree: {
            [WT]: [
              { id: 'left', activeTabId: 'a' },
              { id: 'right', activeTabId: 'b' }
            ]
          }
        },
        WT,
        'down',
        false
      )
    ).toEqual({ split: { sourceGroupId: 'right', splitDirection: 'down', activate: false } })
  })

  it('fills an empty active pane instead of splitting beside it', () => {
    expect(
      resolveCliBrowserTabSplitPlacement(
        {
          activeGroupIdByWorktree: { [WT]: 'only' },
          groupsByWorktree: { [WT]: [{ id: 'only', activeTabId: null }] }
        },
        WT,
        'right',
        false
      )
    ).toEqual({ targetGroupId: 'only' })
  })

  it('falls back to a visible pane when the active group is no longer in the layout', () => {
    expect(
      resolveCliBrowserTabSplitPlacement(
        {
          layoutByWorktree: { [WT]: split },
          activeGroupIdByWorktree: { [WT]: 'gone' },
          groupsByWorktree: {
            [WT]: [
              { id: 'left', activeTabId: 'a' },
              { id: 'right', activeTabId: 'b' }
            ]
          }
        },
        WT,
        'right',
        true
      )
    ).toEqual({ split: { sourceGroupId: 'left', splitDirection: 'right', activate: true } })
  })
})
