// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSidebarDrawerPhase } from './sidebar-drawer'

describe('useSidebarDrawerPhase', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('plays the exit phase after a dismiss, then unmounts the drawer', () => {
    const { result, rerender } = renderHook(
      ({ open, docked }) => useSidebarDrawerPhase(open, docked),
      { initialProps: { open: true, docked: false } }
    )
    expect(result.current).toBe('open')
    rerender({ open: false, docked: false })
    expect(result.current).toBe('closing')
    act(() => {
      vi.advanceTimersByTime(200)
    })
    expect(result.current).toBe('none')
  })

  it('skips the exit when the drawer docks', () => {
    const { result, rerender } = renderHook(
      ({ open, docked }) => useSidebarDrawerPhase(open, docked),
      { initialProps: { open: true, docked: false } }
    )
    rerender({ open: false, docked: true })
    expect(result.current).toBe('none')
  })
})
