import { describe, expect, it } from 'vitest'
import { nextToggleBackSidebarState } from './sidebar-shortcut-settings'

describe('toggle-back sidebar shortcut', () => {
  it('peeks a closed sidebar as a drawer, then closes it again', () => {
    const peek = nextToggleBackSidebarState({ open: false, drawer: 'closed' }, false)
    expect(peek.next).toEqual({ open: false, drawer: 'held' })
    expect(nextToggleBackSidebarState(peek.next, peek.restoreDocked).next).toEqual({
      open: false,
      drawer: 'closed'
    })
  })

  it('hides a docked sidebar, then re-docks it', () => {
    const hide = nextToggleBackSidebarState({ open: true, drawer: 'closed' }, false)
    expect(hide).toEqual({ next: { open: false, drawer: 'closed' }, restoreDocked: true })
    expect(nextToggleBackSidebarState(hide.next, hide.restoreDocked).next).toEqual({
      open: true,
      drawer: 'closed'
    })
  })
})
