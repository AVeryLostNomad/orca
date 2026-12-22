import {
  requestVirtualizedScrollAnchorRecord,
  supersedeVirtualizedScrollAnchorRestore
} from '@/lib/list-interaction/virtualized-scrolling/requestVirtualizedScrollAnchorRecord'
import { measureRootProjectHeaderDragRects } from './root-project-header-drop'
import { useCallback, useLayoutEffect, useRef, useState } from 'react'

import {
  computeProjectHeaderDropPreview,
  measureProjectHeaderDragRects
} from './project-header-drop'
import { commitProjectHeaderDragDrop } from './project-header-drag-commit'
import {
  INITIAL_REPO_DRAG_STATE,
  type ProjectHeaderDragSession,
  type RepoDragState,
  type RepoHeaderDragController,
  type UseRepoHeaderDragArgs
} from './project-header-drag-contract'
import { createProjectHeaderDragSession } from './project-header-drag-start'
import { getWorktreeSidebarDragAutoscroll } from './worktree-sidebar-drag-autoscroll'
import { swallowNextClickOnDragHandle } from './header-drag-click-swallow'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import { useProjectHeaderDragEffects } from './use-project-header-drag-effects'

// Virtualized rows can unmount during drag; pointer events and cached header geometry avoid stale drop targets.

export function getProjectGroupDropTargetId(
  element: Element | null,
  sourceProjectGroupId: string | null
): string | null {
  const header = element?.closest<HTMLElement>('[data-project-group-header-id]')
  const projectGroupId = header?.getAttribute('data-project-group-header-id') ?? null
  return projectGroupId && projectGroupId !== sourceProjectGroupId ? projectGroupId : null
}

const GROUP_HEADER_EDGE_FRACTION = 0.25

function isOnGroupHeaderEdge(element: Element | null, pointerY: number): boolean {
  const rect = element
    ?.closest<HTMLElement>('[data-project-group-header-id]')
    ?.getBoundingClientRect()
  if (!rect) {
    return false
  }
  const edge = rect.height * GROUP_HEADER_EDGE_FRACTION
  return pointerY < rect.top + edge || pointerY > rect.bottom - edge
}

export function useRepoHeaderDrag({
  orderedRepoIds,
  sidebarRepoHeaderIdsByBucket,
  repoById,
  getLiveRepos,
  usesProjectGroupOrdering,
  onCommitRepoOrder,
  onCommitProjectGroupOrder,
  rootProjectHeaderKeys,
  onCommitRootProjectOrder,
  getScrollContainer
}: UseRepoHeaderDragArgs): RepoHeaderDragController {
  const [state, setState] = useState<RepoDragState>(INITIAL_REPO_DRAG_STATE)
  const [sessionArmed, setSessionArmed] = useState(false)
  const latestDropIndexRef = useRef<number | null>(null)
  const latestTargetProjectGroupIdRef = useRef<string | null>(null)
  latestDropIndexRef.current = state.dropIndex
  const orderedIdsRef = useRef(orderedRepoIds)
  orderedIdsRef.current = orderedRepoIds
  const sidebarRepoHeaderIdsByBucketRef = useRef(sidebarRepoHeaderIdsByBucket)
  sidebarRepoHeaderIdsByBucketRef.current = sidebarRepoHeaderIdsByBucket
  const repoByIdRef = useRef(repoById)
  repoByIdRef.current = repoById
  const usesProjectGroupOrderingRef = useRef(usesProjectGroupOrdering)
  usesProjectGroupOrderingRef.current = usesProjectGroupOrdering
  const onCommitRepoOrderRef = useRef(onCommitRepoOrder)
  onCommitRepoOrderRef.current = onCommitRepoOrder
  // Read once: callers pass a stable store reader.
  const getLiveReposRef = useRef(getLiveRepos)
  const onCommitProjectGroupOrderRef = useRef(onCommitProjectGroupOrder)
  onCommitProjectGroupOrderRef.current = onCommitProjectGroupOrder
  const rootDragRef = useRef({ rootProjectHeaderKeys, onCommitRootProjectOrder })
  useLayoutEffect(() => {
    rootDragRef.current = { rootProjectHeaderKeys, onCommitRootProjectOrder }
  }, [rootProjectHeaderKeys, onCommitRootProjectOrder])
  const getContainerRef = useRef(getScrollContainer)
  getContainerRef.current = getScrollContainer
  const autoscrollLastFrameTimeRef = useRef<number | null>(null)
  const autoscrollFrameIdRef = useRef<number | null>(null)

  const dragSessionRef = useRef<ProjectHeaderDragSession | null>(null)
  const clickSwallowTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const refreshHeaderRects = useCallback(() => {
    const container = getContainerRef.current()
    const session = dragSessionRef.current
    if (!container || !session) {
      return []
    }
    const rects = session.rootProjectHeaderKeys
      ? measureRootProjectHeaderDragRects(
          container,
          session.rootProjectHeaderKeys,
          session.rootProjectHeaderHostId
        ).map((rect) => ({ ...rect, repoId: rect.key }))
      : measureProjectHeaderDragRects(container, session.bucketKey)
    session.headerRects = rects
    return rects
  }, [])

  const getProjectGroupDropTarget = useCallback((pointerX: number, pointerY: number) => {
    const session = dragSessionRef.current
    if (!session || !usesProjectGroupOrderingRef.current) {
      return null
    }
    const element = document.elementFromPoint(pointerX, pointerY)
    // A project ordered among the groups drops beside a group on its header's edges, else into it.
    if (session.rootProjectHeaderKeys && isOnGroupHeaderEdge(element, pointerY)) {
      return null
    }
    return getProjectGroupDropTargetId(element, session.repo.projectGroupId ?? null)
  }, [])

  const computeDrop = useCallback(
    (pointerY: number): { dropIndex: number; dropIndicatorY: number } | null => {
      const session = dragSessionRef.current
      const container = getContainerRef.current()
      if (!session || !container) {
        return null
      }
      return computeProjectHeaderDropPreview({
        pointerY,
        containerTop: container.getBoundingClientRect().top,
        scrollTop: container.scrollTop,
        rects: session.headerRects,
        sidebarRepoHeaderIds: session.sidebarRepoHeaderIds,
        contentBottom: container.scrollHeight
      })
    },
    []
  )

  const applyDrop = useCallback(
    (
      repoId: string,
      drop: { dropIndex: number; dropIndicatorY: number } | null,
      targetProjectGroupId: string | null
    ) => {
      latestDropIndexRef.current = drop?.dropIndex ?? null
      latestTargetProjectGroupIdRef.current = targetProjectGroupId
      const nextState: RepoDragState = {
        draggingRepoId: repoId,
        dropIndex: drop?.dropIndex ?? null,
        dropIndicatorY: drop?.dropIndicatorY ?? null,
        targetProjectGroupId
      }
      setState((prev) =>
        prev.draggingRepoId === nextState.draggingRepoId &&
        prev.dropIndex === nextState.dropIndex &&
        prev.dropIndicatorY === nextState.dropIndicatorY &&
        prev.targetProjectGroupId === nextState.targetProjectGroupId
          ? prev
          : nextState
      )
    },
    []
  )

  const cancelAutoscroll = useCallback(() => {
    if (autoscrollFrameIdRef.current !== null) {
      window.cancelAnimationFrame(autoscrollFrameIdRef.current)
      autoscrollFrameIdRef.current = null
    }
    autoscrollLastFrameTimeRef.current = null
  }, [])

  const endDrag = useCallback(
    (commit: boolean) => {
      cancelAutoscroll()
      const session = dragSessionRef.current
      if (!session) {
        setState(INITIAL_REPO_DRAG_STATE)
        setSessionArmed(false)
        return
      }
      try {
        session.handleEl.releasePointerCapture(session.pointerId)
      } catch {
        // Pointer cancellation or unmount may already have released capture.
      }
      if (session.promoted) {
        clickSwallowTimeoutRef.current = swallowNextClickOnDragHandle(session.handleEl)
      }
      const targetProjectGroupId =
        commit && session.promoted ? latestTargetProjectGroupIdRef.current : null
      const sidebarDropIndex =
        commit && session.promoted && latestDropIndexRef.current !== null
          ? latestDropIndexRef.current
          : null
      dragSessionRef.current = null
      setState(INITIAL_REPO_DRAG_STATE)
      latestTargetProjectGroupIdRef.current = null
      setSessionArmed(false)
      if (targetProjectGroupId !== null) {
        onCommitProjectGroupOrderRef.current(session.repo, targetProjectGroupId)
        return
      }
      if (sidebarDropIndex === null) {
        return
      }

      commitProjectHeaderDragDrop({
        session,
        sidebarDropIndex,
        onCommitRootProjectOrder: rootDragRef.current.onCommitRootProjectOrder,
        orderedRepoIds: orderedIdsRef.current,
        repoById: repoByIdRef.current,
        liveRepos: getLiveReposRef.current(),
        usesProjectGroupOrdering: usesProjectGroupOrderingRef.current,
        onCommitRepoOrder: onCommitRepoOrderRef.current,
        onCommitProjectGroupOrder: onCommitProjectGroupOrderRef.current
      })
    },
    [cancelAutoscroll]
  )

  const runAutoscrollFrame = useCallback(
    function runFrame(frameTime: number) {
      autoscrollFrameIdRef.current = null
      const session = dragSessionRef.current
      const container = getContainerRef.current()
      if (!session?.promoted || !container) {
        cancelAutoscroll()
        return
      }

      const previousFrameTime = autoscrollLastFrameTimeRef.current ?? frameTime
      autoscrollLastFrameTimeRef.current = frameTime
      const autoscroll = getWorktreeSidebarDragAutoscroll({
        point: { clientX: 0, clientY: session.latestPointerY },
        containerRect: container.getBoundingClientRect(),
        scrollTop: container.scrollTop,
        scrollHeight: container.scrollHeight,
        clientHeight: container.clientHeight,
        elapsedMs: frameTime - previousFrameTime
      })
      if (autoscroll) {
        supersedeVirtualizedScrollAnchorRestore(container, autoscroll.scrollTop)
        container.scrollTop = autoscroll.scrollTop
        requestVirtualizedScrollAnchorRecord(container)
        refreshHeaderRects()
      }

      const targetProjectGroupId = getProjectGroupDropTarget(
        session.latestPointerX,
        session.latestPointerY
      )
      applyDrop(
        session.repo.id,
        targetProjectGroupId ? null : computeDrop(session.latestPointerY),
        targetProjectGroupId
      )

      autoscrollFrameIdRef.current = window.requestAnimationFrame(runFrame)
    },
    [applyDrop, cancelAutoscroll, computeDrop, getProjectGroupDropTarget, refreshHeaderRects]
  )

  const ensureAutoscroll = useCallback(() => {
    if (autoscrollFrameIdRef.current !== null) {
      return
    }
    autoscrollLastFrameTimeRef.current = null
    autoscrollFrameIdRef.current = window.requestAnimationFrame(runAutoscrollFrame)
  }, [runAutoscrollFrame])

  useProjectHeaderDragEffects({
    sessionArmed,
    draggingRepoId: state.draggingRepoId,
    dragSessionRef,
    clickSwallowTimeoutRef,
    applyDrop,
    cancelAutoscroll,
    computeDrop,
    endDrag,
    ensureAutoscroll,
    getProjectGroupDropTarget,
    refreshHeaderRects
  })

  const onHandlePointerDown = useCallback((event: React.PointerEvent<HTMLElement>, repo: Repo) => {
    const session = createProjectHeaderDragSession({
      event,
      repo,
      rootProjectHeaderKeys: rootDragRef.current.rootProjectHeaderKeys,
      sidebarRepoHeaderIdsByBucket: sidebarRepoHeaderIdsByBucketRef.current,
      allowSingleHeader: usesProjectGroupOrderingRef.current,
      getScrollContainer: getContainerRef.current
    })
    if (!session) {
      return
    }
    dragSessionRef.current = session
    setSessionArmed(true)
  }, [])

  return { state, onHandlePointerDown }
}
