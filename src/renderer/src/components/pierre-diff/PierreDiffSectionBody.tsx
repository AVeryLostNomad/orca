import { AlertCircle, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type { WorkingDocument } from '@/store/slices/editor/working-document'
import type { LargeDiffRenderLimit } from '../../../../shared/source-control/diff/large-diff-render-limit'
import { isCombinedDiffSizeUnknown } from '../editor/combined-diff/load-sections/combined-diff-on-demand-load'
import { LargeDiffFallback } from '../editor/diff/large-files/LargeDiffFallback'
import { LargeDiffLoadPrompt } from '../editor/diff/large-files/LargeDiffLoadPrompt'
import type { DiffSection } from '../editor/diff/sections/diff-section-types'
import { EditorFileLoadErrorView } from '../editor/loading/EditorFileLoadErrorView'
import { loadWorkingDocument } from '../editor/working-document-loader'
import { PierreDiffSectionBinary } from './PierreDiffSectionBinary'

const NOTICE_ROW_CLASS =
  'flex h-10 items-center gap-2 bg-muted/10 px-3 text-[11px] text-muted-foreground'

/** An open section's diff, or what stands in for it while there is none to draw. */
export function PierreDiffSectionBody({
  section,
  index,
  isBranchMode,
  sideBySide,
  workingDocument,
  renderLimit,
  renderError,
  onRetryRender,
  onSaveLimitedDraft,
  loadDeferredSection,
  retrySection,
  children
}: {
  section: DiffSection
  index: number
  isBranchMode: boolean
  sideBySide: boolean
  workingDocument?: WorkingDocument
  renderLimit: LargeDiffRenderLimit
  renderError: string | null
  onRetryRender: () => void
  onSaveLimitedDraft?: () => void
  loadDeferredSection?: (index: number) => void
  retrySection: (index: number) => void
  /** The diff; null until its comparison settles. */
  children: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const loadingLabel = (
    <>
      <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/50" />
      <span>
        {t('auto.components.pierre.diff.PierreDiffSection.8954354a5b', 'Loading diff...')}
      </span>
    </>
  )
  if (section.loadOnDemand && loadDeferredSection) {
    return (
      <LargeDiffLoadPrompt
        sizeUnknown={isCombinedDiffSizeUnknown(section)}
        onLoad={() => loadDeferredSection(index)}
      />
    )
  }
  if (section.loading) {
    return <div className={NOTICE_ROW_CLASS}>{loadingLabel}</div>
  }
  if (workingDocument?.loadState === 'error') {
    return (
      <EditorFileLoadErrorView
        message={
          workingDocument.loadError ??
          t(
            'auto.components.pierre.diff.PierreDiffSection.workingFileUnavailable',
            'Unable to load the working file.'
          )
        }
        onRetry={() => {
          void loadWorkingDocument(workingDocument.id, { force: true }).catch(() => undefined)
        }}
      />
    )
  }
  if (section.error) {
    return (
      <div className="flex h-10 items-center justify-between gap-3 bg-muted/10 px-3 text-[11px] text-muted-foreground">
        <div className="flex min-w-0 items-center gap-2">
          <AlertCircle className="size-3.5 shrink-0 text-destructive" />
          <span className="truncate">{section.error}</span>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          className="h-6 shrink-0 px-2 text-[11px]"
          onClick={(event) => {
            event.stopPropagation()
            retrySection(index)
          }}
        >
          <RefreshCw className="size-3" />
          {t('auto.components.pierre.diff.PierreDiffSection.1f5066e25c', 'Retry')}
        </Button>
      </div>
    )
  }
  if (section.diffResult?.kind === 'binary') {
    return (
      <PierreDiffSectionBinary
        diffResult={section.diffResult}
        filePath={section.path}
        sideBySide={sideBySide}
        isBranchMode={isBranchMode}
      />
    )
  }
  if (renderLimit.limited) {
    return (
      <LargeDiffFallback
        filePath={section.path}
        renderLimit={renderLimit}
        action={
          onSaveLimitedDraft
            ? {
                label: t('auto.components.editor.DiffSectionBody.b5675b0694', 'Save'),
                description: t(
                  'auto.components.editor.DiffSectionBody.593f2193f6',
                  'This draft crossed the safe display limit, but it can still be saved.'
                ),
                onClick: onSaveLimitedDraft
              }
            : undefined
        }
      />
    )
  }
  if (renderError) {
    return <EditorFileLoadErrorView message={renderError} onRetry={onRetryRender} />
  }
  return children ? (
    <>{children}</>
  ) : (
    // Marks a loaded section awaiting its comparison; virtualizers must not size the row from it.
    <div data-pierre-diff-pending="" className={NOTICE_ROW_CLASS}>
      {loadingLabel}
    </div>
  )
}
