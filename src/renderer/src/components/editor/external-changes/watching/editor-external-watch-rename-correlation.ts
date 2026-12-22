import { basename } from '@/lib/path'
import type { FsChangedPayload } from '../../../../../../shared/file-watch/filesystem-change-event'

export function hasRenameCorrelatedCreate(
  payload: FsChangedPayload,
  deletedPaths: readonly string[]
): boolean {
  if (deletedPaths.length === 0) {
    return false
  }
  const deletedBasenames = new Set(deletedPaths.map((path) => basename(path)))
  return payload.events.some(
    (event) =>
      event.kind === 'create' &&
      event.isDirectory !== true &&
      deletedBasenames.has(basename(event.absolutePath))
  )
}
