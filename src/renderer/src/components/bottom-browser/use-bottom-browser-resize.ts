import { useCallback, useState } from 'react'
import { setBottomBrowserDrawer, useBottomBrowserStore } from './bottom-browser-store'

const STORAGE_KEY = 'orca.bottomBrowser.height'
const DEFAULT_HEIGHT = 480
export const MIN_BOTTOM_BROWSER_HEIGHT = 160
/** Space kept above the drawer so the workspace header stays reachable. */
export const BOTTOM_BROWSER_TOP_GAP = 48

function readHeight(): number {
  try {
    const stored = Number(window.localStorage.getItem(STORAGE_KEY))
    return Number.isFinite(stored) && stored >= MIN_BOTTOM_BROWSER_HEIGHT ? stored : DEFAULT_HEIGHT
  } catch {
    return DEFAULT_HEIGHT
  }
}

function writeHeight(height: number): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(Math.round(height)))
  } catch {
    // localStorage may be disabled; the height then lasts only this session.
  }
}

/** Drag the drawer's top edge; the chosen height is kept per device across restarts. */
export function useBottomBrowserResize(): {
  height: number
  resizing: boolean
  onResizeStart: (event: React.PointerEvent<HTMLElement>) => void
} {
  const [height, setHeight] = useState(readHeight)
  const [resizing, setResizing] = useState(false)

  const onResizeStart = useCallback((event: React.PointerEvent<HTMLElement>) => {
    if (event.button !== 0) {
      return
    }
    event.preventDefault()
    const handle = event.currentTarget
    const drawer = handle.parentElement
    const container = drawer?.offsetParent
    if (!drawer || !(container instanceof HTMLElement)) {
      return
    }
    // Why: a hover drawer would close the moment a fast drag outruns the edge.
    if (useBottomBrowserStore.getState().drawer === 'hover') {
      setBottomBrowserDrawer('held')
    }
    const startY = event.clientY
    const startHeight = drawer.getBoundingClientRect().height
    const maxHeight = Math.max(
      MIN_BOTTOM_BROWSER_HEIGHT,
      container.clientHeight - BOTTOM_BROWSER_TOP_GAP
    )
    let latest = startHeight
    handle.setPointerCapture(event.pointerId)
    setResizing(true)

    const onMove = (move: PointerEvent): void => {
      latest = Math.min(
        maxHeight,
        Math.max(MIN_BOTTOM_BROWSER_HEIGHT, startHeight + startY - move.clientY)
      )
      setHeight(latest)
    }
    const onEnd = (): void => {
      handle.removeEventListener('pointermove', onMove)
      handle.removeEventListener('pointerup', onEnd)
      handle.removeEventListener('pointercancel', onEnd)
      setResizing(false)
      writeHeight(latest)
    }
    handle.addEventListener('pointermove', onMove)
    handle.addEventListener('pointerup', onEnd)
    handle.addEventListener('pointercancel', onEnd)
  }, [])

  return { height, resizing, onResizeStart }
}
