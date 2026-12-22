import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import {
  ensurePierreHighlightsLoaded,
  isPierreHighlightsReady,
  subscribePierreHighlightsReady
} from '@/lib/syntax-highlighting/pierre-highlights-loader'

export const PIERRE_HIGHLIGHT_OPTIONS = {
  // Pierre allows one highlighter backend per page; the build stubs out Shiki's.
  preferredHighlighter: 'highlights',
  // Editing can only take over rows that were drawn with per-token positions.
  useTokenTransformer: true
} as const

/** Rows drawn in the page need Orca's highlighter, whose WASM loads apart from Pierre. */
export function usePierreHighlighter(): {
  ready: boolean
  error: string | null
  retry: () => void
} {
  const ready = useSyncExternalStore(subscribePierreHighlightsReady, isPierreHighlightsReady)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = true
    ensurePierreHighlightsLoaded().catch((loadError: unknown) => {
      if (current) {
        setError(loadError instanceof Error ? loadError.message : String(loadError))
      }
    })
    return () => {
      current = false
    }
  }, [attempt])
  const retry = useCallback(() => {
    setError(null)
    setAttempt((previous) => previous + 1)
  }, [])
  return { ready, error: ready ? null : error, retry }
}
