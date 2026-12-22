import { useLayoutEffect, type ReactNode } from 'react'
import { WorkerPoolContextProvider, useWorkerPool } from '@pierre/diffs/react'
import type { ThemesType } from '@pierre/diffs'
import DiffsHighlightWorker from '@pierre/diffs/worker/worker.js?worker'
import { PIERRE_HIGHLIGHT_OPTIONS } from './pierre-diff-highlighter'
import { usePierreSyntaxTheme } from './pierre-diff-theme'

// Why: the pool is shared by every diff, while each FileDiff's `theme` option
// only controls its host CSS. Push the selected syntax pair into the workers.
function PierreDiffWorkerTheme({
  children,
  theme
}: {
  children: ReactNode
  theme: ThemesType
}): React.JSX.Element {
  const workerPool = useWorkerPool()
  useLayoutEffect(() => {
    void workerPool?.setRenderOptions({ theme })
  }, [workerPool, theme])
  return <>{children}</>
}

const POOL_OPTIONS = {
  workerFactory: () => new DiffsHighlightWorker(),
  // Highlighting is bursty and the renderer shares cores with terminals and Monaco's own workers.
  poolSize: 4,
  // Below this a worker round trip costs more than highlighting in place.
  mainThreadMaxCharacters: 4_000
}

export function PierreDiffProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const theme = usePierreSyntaxTheme()
  return (
    <WorkerPoolContextProvider
      poolOptions={POOL_OPTIONS}
      highlighterOptions={{ ...PIERRE_HIGHLIGHT_OPTIONS, theme }}
    >
      <PierreDiffWorkerTheme theme={theme}>{children}</PierreDiffWorkerTheme>
    </WorkerPoolContextProvider>
  )
}
