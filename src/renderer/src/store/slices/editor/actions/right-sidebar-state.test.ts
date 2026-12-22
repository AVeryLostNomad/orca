import { describe, expect, it } from 'vitest'
import { create } from 'zustand'
import {
  createRightSidebarState,
  type RightSidebarState
} from '../../right-sidebar/right-sidebar-state'
import type { EditorGet, EditorSet } from '../types/editor-set-get'

function createStore() {
  return create<RightSidebarState>()(
    (set, get) =>
      createRightSidebarState(
        set as unknown as EditorSet,
        get as unknown as EditorGet
      ) as RightSidebarState
  )
}

describe('right sidebar drawer cycle', () => {
  it('goes collapsed → held drawer → docked → collapsed', () => {
    const store = createStore()
    store.getState().cycleRightSidebar()
    expect(store.getState()).toMatchObject({ rightSidebarOpen: false, rightSidebarDrawer: 'held' })
    store.getState().cycleRightSidebar()
    expect(store.getState()).toMatchObject({ rightSidebarOpen: true, rightSidebarDrawer: 'closed' })
    store.getState().cycleRightSidebar()
    expect(store.getState()).toMatchObject({
      rightSidebarOpen: false,
      rightSidebarDrawer: 'closed'
    })
  })

  it('docks straight from a hover drawer and ignores hover while docked', () => {
    const store = createStore()
    store.getState().setRightSidebarDrawer('hover')
    store.getState().cycleRightSidebar()
    expect(store.getState()).toMatchObject({ rightSidebarOpen: true, rightSidebarDrawer: 'closed' })
    store.getState().setRightSidebarDrawer('hover')
    expect(store.getState().rightSidebarDrawer).toBe('closed')
  })
})
