import type { FileWatchSnapshot as Snapshot } from '../../../../../../shared/file-watch/file-watch-types'
import { normalizeRuntimePathForComparison } from '../../../../../../shared/file-access/cross-platform-path'
import type { VisibleFileWatchTarget } from './editor-visible-file-watch-targets'

export type ReconciledWatch = { snapshot: Snapshot; document: string; verified: boolean }

export type HeldFileWatch = {
  id: string
  target: VisibleFileWatchTarget
  unavailable: boolean
  snapshotOnly?: boolean
  resyncOnShow?: boolean
  awaitingBaseline?: Snapshot
}

export const sameSnapshot = (a: Snapshot, b: Snapshot): boolean =>
  a.state === 'bound' && b.state === 'bound'
    ? a.identity === b.identity && a.stamp === b.stamp
    : a.state === b.state

export const documentKey = (worktreeId: string, filePath: string): string =>
  `${worktreeId}\0${normalizeRuntimePathForComparison(filePath)}`
