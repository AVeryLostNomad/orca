import type { FileDiff as NativeFileDiff, VirtualizedFileDiff } from '@pierre/diffs'
import type { editor } from 'monaco-editor'
import {
  COMBINED_DIFF_HEADER_SELECTOR,
  COMBINED_DIFF_ROW_SELECTOR
} from '../editor/combined-diff/scroll-viewport/combined-diff-viewport'
import type { PierreDiffAnnotationData } from './pierre-diff-comment-annotations'
import { findProjectedLine } from './pierre-monaco-projection-geometry'

const NAVIGATION_KEYS = new Set([
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'End',
  'Home',
  'PageDown',
  'PageUp'
])

// Covers Pierre redrawing the edited rows and then the comparison that follows a pause.
const TYPED_LINE_FOLLOW_MS = 400

/** Scrolls the diff to the caret, which Monaco cannot do: it never scrolls inside Pierre's rows. */
export function installPierreMonacoCaretReveal({
  editor: editorInstance,
  host,
  root,
  nativeFileDiff,
  getScroller,
  requestReconcile
}: {
  editor: editor.IStandaloneCodeEditor
  host: HTMLElement
  root: ShadowRoot | HTMLElement
  nativeFileDiff: NativeFileDiff<PierreDiffAnnotationData>
  getScroller: () => HTMLElement | undefined
  requestReconcile: () => void
}): {
  /** Before Monaco is laid out over the rows: scrolls to a line whose context was just expanded. */
  revealExpandedLine: () => void
  /** After it: keeps the line being typed in view while Pierre redraws around it. */
  followTypedLine: () => void
  dispose: () => void
} {
  let keyboardNavigation = false
  let expandedLine: number | undefined
  let typedLine: { lineNumber: number; until: number; missed: boolean } | undefined

  // The section's or file's header sticks over the rows, so a row is only in view below it.
  const revealRow = (row: HTMLElement): void => {
    const header =
      host
        .closest(COMBINED_DIFF_ROW_SELECTOR)
        ?.querySelector<HTMLElement>(COMBINED_DIFF_HEADER_SELECTOR) ??
      root.querySelector<HTMLElement>('[data-diffs-header][data-sticky]')
    row.style.scrollMarginTop = `${header?.offsetHeight ?? 0}px`
    row.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  const revealLine = (lineNumber: number): void => {
    const row = findProjectedLine(root, lineNumber)
    if (row) {
      revealRow(row)
      requestReconcile()
      return
    }
    if (nativeFileDiff.isLineInCollapsedContext(lineNumber)) {
      if (expandedLine !== lineNumber) {
        expandedLine = lineNumber
        nativeFileDiff.revealLine(lineNumber)
        requestReconcile()
      }
      return
    }
    // The row lies outside the window Pierre keeps drawn, so only its layout knows the position.
    const scroller = getScroller()
    const position =
      'getLinePosition' in nativeFileDiff
        ? (nativeFileDiff as VirtualizedFileDiff<PierreDiffAnnotationData>).getLinePosition(
            lineNumber,
            'additions'
          )
        : undefined
    if (scroller && position) {
      const top =
        host.getBoundingClientRect().top + position.top - scroller.getBoundingClientRect().top
      scroller.scrollBy({ top: top - scroller.clientHeight / 2, behavior: 'auto' })
    }
  }

  const keyDownSubscription = editorInstance.onKeyDown((event) => {
    keyboardNavigation = NAVIGATION_KEYS.has(event.browserEvent.key)
    if (keyboardNavigation) {
      requestAnimationFrame(() => {
        keyboardNavigation = false
      })
    }
  })
  const cursorSubscription = editorInstance.onDidChangeCursorPosition((event) => {
    if (!editorInstance.hasTextFocus()) {
      return
    }
    const { lineNumber } = event.position
    if (keyboardNavigation) {
      typedLine = undefined
      revealLine(lineNumber)
    } else if (event.source === 'keyboard') {
      typedLine = { lineNumber, until: performance.now() + TYPED_LINE_FOLLOW_MS, missed: false }
      requestReconcile()
    } else {
      typedLine = undefined
    }
  })
  // The user's own scrolling wins over following the typed line.
  const stopFollowing = (): void => {
    typedLine = undefined
  }
  host.addEventListener('wheel', stopFollowing, { passive: true })

  return {
    revealExpandedLine: () => {
      if (expandedLine === undefined) {
        return
      }
      const row = findProjectedLine(root, expandedLine)
      if (row) {
        revealRow(row)
        expandedLine = undefined
      } else if (editorInstance.getPosition()?.lineNumber !== expandedLine) {
        expandedLine = undefined
      }
    },
    followTypedLine: () => {
      if (!typedLine) {
        return
      }
      if (performance.now() > typedLine.until) {
        typedLine = undefined
        return
      }
      const row = findProjectedLine(root, typedLine.lineNumber)
      if (row) {
        typedLine.missed = false
        revealRow(row)
      } else if (typedLine.missed) {
        revealLine(typedLine.lineNumber)
      } else {
        // Pierre may draw the edited rows only in its next frame.
        typedLine.missed = true
        requestReconcile()
      }
    },
    dispose: () => {
      host.removeEventListener('wheel', stopFollowing)
      cursorSubscription.dispose()
      keyDownSubscription.dispose()
    }
  }
}
