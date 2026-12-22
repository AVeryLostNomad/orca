import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import {
  describeSharedDropFailureReason,
  describeSharedDropSkipReason
} from '@/lib/files/drop/drop-skip-reason-copy'
import type { ImportItemResult } from '../../../../shared/file-import/filesystem-import-result'

/** Report failed or wholly skipped explorer imports (drops and pastes); full success stays quiet. */
export function toastFileExplorerImportProblems(results: readonly ImportItemResult[]): void {
  const imported = results.filter((r) => r.status === 'imported')
  const skipped = results.filter((r) => r.status === 'skipped')
  const failed = results.filter((r) => r.status === 'failed')

  if (failed.length > 0) {
    toast.error(
      translate(
        'auto.components.right.sidebar.useFileExplorerImport.importFailedCount',
        'Failed to import {{count}} files.',
        { count: failed.length, defaultValue_one: 'Failed to import {{count}} file.' }
      ),
      { description: describeSharedDropFailureReason(failed) }
    )
  } else if (skipped.length > 0 && imported.length === 0) {
    toast.error(
      translate(
        'auto.components.right.sidebar.useFileExplorerImport.importSkippedCount',
        'Skipped {{count}} files.',
        { count: skipped.length, defaultValue_one: 'Skipped {{count}} file.' }
      ),
      { description: describeSharedDropSkipReason(skipped) }
    )
  }
}
