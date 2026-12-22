import { Suspense } from 'react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { useTranslate } from '@/i18n/use-translate'
import type { GitDiffResult } from '../../../../shared/git/diff/git-diff-compare-types'
import { DiffTooLargeNotice } from '../editor/diff/large-files/DiffTooLargeNotice'

const ImageDiffViewer = lazy(() => import('../editor/diff/large-files/ImageDiffViewer'))

export function PierreDiffSectionBinary({
  diffResult,
  filePath,
  sideBySide,
  isBranchMode
}: {
  diffResult: Extract<GitDiffResult, { kind: 'binary' }>
  filePath: string
  sideBySide: boolean
  isBranchMode: boolean
}): React.JSX.Element {
  const t = useTranslate()
  if (diffResult.tooLarge) {
    return (
      <div className="py-8">
        <DiffTooLargeNotice forConnection={diffResult.tooLargeForConnection} />
      </div>
    )
  }
  if (diffResult.isImage) {
    return (
      // Why: without a row-local boundary the chunk load hides the whole virtualized list, which
      // then drops this overscan row, un-suspends, re-shows it, and loops into React #185.
      <Suspense fallback={null}>
        <ImageDiffViewer
          originalContent={diffResult.originalContent}
          modifiedContent={diffResult.modifiedContent}
          filePath={filePath}
          mimeType={diffResult.mimeType}
          sideBySide={sideBySide}
          layout="intrinsic"
        />
      </Suspense>
    )
  }
  return (
    <div className="flex items-center justify-center px-6 py-8 text-center">
      <div className="space-y-2">
        <div className="text-sm font-medium text-foreground">
          {t('auto.components.pierre.diff.PierreDiffSection.fe1a0d0906', 'Binary file changed')}
        </div>
        <div className="text-xs text-muted-foreground">
          {isBranchMode
            ? t(
                'auto.components.pierre.diff.PierreDiffSection.1c569d7a56',
                'Text diff is unavailable for this file in branch compare.'
              )
            : t(
                'auto.components.pierre.diff.PierreDiffSection.d66e68d349',
                'Text diff is unavailable for this file.'
              )}
        </div>
      </div>
    </div>
  )
}
