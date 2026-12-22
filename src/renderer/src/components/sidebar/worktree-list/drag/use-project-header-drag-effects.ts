import { useEffect, type RefObject } from 'react'

import {
  PROJECT_HEADER_DRAG_THRESHOLD_PX,
  type ProjectHeaderDragSession
} from './project-header-drag-contract'
import { hasPointerBeenReleased } from './header-drag-pointer-release'
import { attachDragPointerWindowListeners } from './drag-pointer-match'
import { useHeaderDragBodyCursor } from './header-drag-body-cursor'
import { dropProjectOutsideWindow } from './sidebar-window-drop'

type ProjectHeaderDrop = { dropIndex: number; dropIndicatorY: number }

type UseProjectHeaderDragEffectsArgs = {
  sessionArmed: boolean
  draggingRepoId: string | null
  dragSessionRef: RefObject<ProjectHeaderDragSession | null>
  clickSwallowTimeoutRef: RefObject<ReturnType<typeof setTimeout> | null>
  applyDrop: (
    repoId: string,
    drop: ProjectHeaderDrop | null,
    targetProjectGroupId: string | null
  ) => void
  cancelAutoscroll: () => void
  computeDrop: (pointerY: number) => ProjectHeaderDrop | null
  endDrag: (commit: boolean) => void
  ensureAutoscroll: () => void
  getProjectGroupDropTarget: (pointerX: number, pointerY: number) => string | null
  refreshHeaderRects: () => unknown
}

export function useProjectHeaderDragEffects({
  sessionArmed,
  draggingRepoId,
  dragSessionRef,
  clickSwallowTimeoutRef,
  applyDrop,
  cancelAutoscroll,
  computeDrop,
  endDrag,
  ensureAutoscroll,
  getProjectGroupDropTarget,
  refreshHeaderRects
}: UseProjectHeaderDragEffectsArgs): void {
  useEffect(() => {
    if (!sessionArmed) {
      return
    }
    const detachListeners = attachDragPointerWindowListeners({
      getSession: () => dragSessionRef.current,
      onMove: (session, event) => {
        if (hasPointerBeenReleased(event)) {
          endDrag(false)
          return
        }
        session.latestPointerX = event.clientX
        session.latestPointerY = event.clientY
        if (!session.promoted) {
          const dx = event.clientX - session.startX
          const dy = event.clientY - session.startY
          if (
            dx * dx + dy * dy <
            PROJECT_HEADER_DRAG_THRESHOLD_PX * PROJECT_HEADER_DRAG_THRESHOLD_PX
          ) {
            return
          }
          session.promoted = true
          // Virtualization may detach headers; global listeners keep dragging alive without capture.
          if (session.handleEl.isConnected) {
            try {
              session.handleEl.setPointerCapture(session.pointerId)
            } catch {}
          }
        }
        refreshHeaderRects()
        const targetProjectGroupId = getProjectGroupDropTarget(event.clientX, event.clientY)
        applyDrop(
          session.repo.id,
          targetProjectGroupId ? null : computeDrop(event.clientY),
          targetProjectGroupId
        )
        ensureAutoscroll()
      },
      onEnd: (commit, event) => {
        const session = dragSessionRef.current
        const moved = commit && session?.promoted && dropProjectOutsideWindow(event, session.repo)
        endDrag(commit && !moved)
      },
      onCancel: () => endDrag(false)
    })
    return () => {
      detachListeners()
      cancelAutoscroll()
      if (clickSwallowTimeoutRef.current !== null) {
        clearTimeout(clickSwallowTimeoutRef.current)
        clickSwallowTimeoutRef.current = null
      }
    }
  }, [
    applyDrop,
    cancelAutoscroll,
    clickSwallowTimeoutRef,
    computeDrop,
    dragSessionRef,
    endDrag,
    ensureAutoscroll,
    getProjectGroupDropTarget,
    refreshHeaderRects,
    sessionArmed
  ])

  useHeaderDragBodyCursor(draggingRepoId !== null)
}
