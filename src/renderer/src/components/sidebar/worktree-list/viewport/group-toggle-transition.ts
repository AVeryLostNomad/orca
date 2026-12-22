import { flushSync } from 'react-dom'
import './group-toggle-motion.css'

const MOTION_TARGETS = [
  {
    selector: '[data-worktree-virtual-row][data-worktree-virtual-row-key]',
    keyAttribute: 'data-worktree-virtual-row-key',
    namePrefix: 'worktree-sidebar-row',
    transitionClass: 'worktree-sidebar-row'
  },
  {
    selector: '[data-project-group-frame]',
    keyAttribute: 'data-project-group-frame',
    namePrefix: 'worktree-sidebar-frame',
    transitionClass: 'worktree-sidebar-frame'
  }
] as const

type SidebarViewTransition = {
  ready?: Promise<unknown>
  finished: Promise<unknown>
  skipTransition: () => void
}

export type ActiveGroupToggleTransition = {
  transition: SidebarViewTransition
  targets: Set<HTMLElement>
}

type ViewTransitionDocument = Document & {
  startViewTransition?: (updateCallback: () => void) => SidebarViewTransition
}

type MotionNameState = {
  names: Map<string, number>
  nextId: number
}

function labelMotionTargets(
  scrollElement: HTMLDivElement,
  motionNames: MotionNameState
): HTMLElement[] {
  const targets: HTMLElement[] = []
  for (const { selector, keyAttribute, namePrefix, transitionClass } of MOTION_TARGETS) {
    for (const target of scrollElement.querySelectorAll<HTMLElement>(selector)) {
      const key = target.getAttribute(keyAttribute)
      if (key === null) {
        continue
      }
      const motionKey = `${namePrefix}:${key}`
      let id = motionNames.names.get(motionKey)
      if (id === undefined) {
        id = motionNames.nextId
        motionNames.names.set(motionKey, id)
        motionNames.nextId += 1
      }
      target.style.setProperty('view-transition-name', `${namePrefix}-${id}`)
      target.style.setProperty('view-transition-class', transitionClass)
      targets.push(target)
    }
  }
  return targets
}

function clearMotionTargets(targets: readonly HTMLElement[]): void {
  for (const target of targets) {
    target.style.removeProperty('view-transition-name')
    target.style.removeProperty('view-transition-class')
  }
}

type ActiveTransitionRef = { current: ActiveGroupToggleTransition | null }

function releaseMotion(targets: Iterable<HTMLElement>): void {
  clearMotionTargets([...targets])
  document.documentElement.removeAttribute('data-worktree-sidebar-group-transition')
}

export function cancelGroupToggleTransition(activeRef: ActiveTransitionRef): void {
  const active = activeRef.current
  if (active === null) {
    return
  }
  activeRef.current = null
  try {
    active.transition.skipTransition()
  } finally {
    releaseMotion(active.targets)
  }
}

/** Runs `toggle`, animating rows and group frames between the two layouts where the browser can. */
export function runGroupToggleTransition(
  scrollElement: HTMLDivElement | null,
  activeRef: ActiveTransitionRef,
  toggle: () => void
): void {
  const startViewTransition = (document as ViewTransitionDocument).startViewTransition?.bind(
    document
  )
  if (
    !scrollElement ||
    !startViewTransition ||
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
  ) {
    toggle()
    return
  }

  // Why: a browser permits one same-document View Transition at a time.
  // Finish the current snapshot before capturing the user's latest toggle.
  cancelGroupToggleTransition(activeRef)
  document.documentElement.setAttribute('data-worktree-sidebar-group-transition', '')
  const motionNames: MotionNameState = { names: new Map(), nextId: 0 }
  const targets = new Set(labelMotionTargets(scrollElement, motionNames))
  let updateStarted = false
  try {
    const transition = startViewTransition(() => {
      updateStarted = true
      flushSync(toggle)
      // The browser captures the after-state when this callback returns.
      for (const target of labelMotionTargets(scrollElement, motionNames)) {
        targets.add(target)
      }
    })
    const active = { transition, targets }
    activeRef.current = active
    const finishTransition = () => {
      if (activeRef.current === active) {
        activeRef.current = null
        releaseMotion(targets)
      }
    }
    // ready rejects when a transition is skipped; consuming it prevents an
    // unhandled rejection and releases temporary names if capture aborts.
    void transition.ready?.catch(finishTransition)
    void transition.finished.then(finishTransition, finishTransition)
  } catch (error) {
    releaseMotion(targets)
    if (updateStarted) {
      throw error
    }
    toggle()
  }
}
