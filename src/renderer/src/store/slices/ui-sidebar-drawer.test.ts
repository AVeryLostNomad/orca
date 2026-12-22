import { describe, expect, it } from 'vitest'
import { createUIStore } from './ui/ui-slice-test-harness'

describe('left sidebar drawer cycle', () => {
  it('goes collapsed → held drawer → docked → collapsed', () => {
    const store = createUIStore()
    store.getState().setSidebarOpen(false)

    store.getState().cycleSidebar()
    expect(store.getState()).toMatchObject({ sidebarOpen: false, sidebarDrawer: 'held' })

    store.getState().cycleSidebar()
    expect(store.getState()).toMatchObject({ sidebarOpen: true, sidebarDrawer: 'closed' })

    store.getState().cycleSidebar()
    expect(store.getState()).toMatchObject({ sidebarOpen: false, sidebarDrawer: 'closed' })
  })

  it('docks straight from a hover drawer', () => {
    const store = createUIStore()
    store.getState().setSidebarOpen(false)
    store.getState().setSidebarDrawer('hover')

    store.getState().cycleSidebar()
    expect(store.getState()).toMatchObject({ sidebarOpen: true, sidebarDrawer: 'closed' })
  })

  it('ignores drawer changes while docked', () => {
    const store = createUIStore()
    store.getState().setSidebarOpen(true)
    store.getState().setSidebarDrawer('hover')
    expect(store.getState().sidebarDrawer).toBe('closed')
  })
})
