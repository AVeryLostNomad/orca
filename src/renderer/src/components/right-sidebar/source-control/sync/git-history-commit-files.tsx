import { createElement } from 'react'
import type React from 'react'
import { STATUS_COLORS } from '../../../../lib/source-control/paths/git-path-decoration'
import { STATUS_LABELS } from '../../../../../../shared/git/status/git-status-labels'
import {
  toWorkingFileSourceControlRowOpenEvent,
  toSourceControlRowOpenEvent,
  type SourceControlRowOpenEvent
} from '../listing/split-open'
import { FileTypeIcon } from '@/components/icons/FileTypeIcon'
import { basename, dirname } from '@/lib/path'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { formatGitHistoryTimestamp } from './git-history-format'
import type { GitBranchChangeEntry } from '../../../../../../shared/git/diff/git-diff-compare-types'
import type { GitFileStatus } from '../../../../../../shared/git/status/git-status-types'

export type GitHistoryCommitFilesState =
  | { status: 'loading' }
  | { status: 'error'; error: string }
  | { status: 'ready'; entries: GitBranchChangeEntry[] }

const DOUBLE_CLICK_MS = 500

// Git Graph's rows unmount as soon as the first click opens the diff over them, so the second click
// lands on the diff and no dblclick reaches the row.
function onSecondClick(listener: () => void): void {
  const stop = (): void => {
    window.clearTimeout(timer)
    window.removeEventListener('mousedown', handleMouseDown, true)
  }
  const handleMouseDown = (event: MouseEvent): void => {
    stop()
    if (event.detail === 2) {
      // Keep the click from selecting text in the diff that is about to be replaced.
      event.preventDefault()
      event.stopPropagation()
      listener()
    }
  }
  const timer = window.setTimeout(stop, DOUBLE_CLICK_MS)
  window.addEventListener('mousedown', handleMouseDown, true)
}

function CommitFileRow({
  entry,
  onOpen
}: {
  entry: GitBranchChangeEntry
  /** Omitted for read-only listings (e.g. stash contents) where there is no diff to open. */
  onOpen?: (entry: GitBranchChangeEntry, event: SourceControlRowOpenEvent) => void
}): React.JSX.Element {
  const status = entry.status as GitFileStatus
  const fileName = basename(entry.path)
  const parentDir = dirname(entry.path)
  const dirPath = parentDir === '.' ? '' : parentDir
  const content = (
    <>
      {createElement(FileTypeIcon, {
        filePath: entry.path,
        className: 'size-3.5 shrink-0',
        style: { color: STATUS_COLORS[status] }
      })}
      <span className="flex min-w-0 flex-1 items-baseline gap-1.5">
        <span className="min-w-0 truncate text-left text-foreground" dir="rtl">
          <bdi>{fileName}</bdi>
        </span>
        {dirPath && (
          <span
            className="min-w-0 flex-1 truncate text-left text-2xs text-muted-foreground"
            dir="rtl"
          >
            <bdi>{dirPath}</bdi>
          </span>
        )}
      </span>
      <span className="shrink-0 font-mono text-2xs text-[color:var(--git-decoration-added)]">
        {entry.added !== undefined ? `+${entry.added}` : ''}
      </span>
      <span className="shrink-0 font-mono text-2xs text-[color:var(--git-decoration-deleted)]">
        {entry.removed !== undefined ? `−${entry.removed}` : ''}
      </span>
      <span
        className="w-4 shrink-0 text-center text-[10px] font-bold"
        style={{ color: STATUS_COLORS[status] }}
      >
        {STATUS_LABELS[status]}
      </span>
    </>
  )

  if (!onOpen) {
    return (
      <div
        className="flex w-full min-w-0 items-center gap-1 py-1 pl-9 pr-3 text-left text-xs"
        title={entry.path}
        data-testid="git-history-commit-file"
      >
        {content}
      </div>
    )
  }
  return (
    <button
      type="button"
      className="group flex w-full min-w-0 cursor-pointer items-center gap-1 py-1 pl-9 pr-3 text-left text-xs transition-colors hover:bg-accent/40"
      title={entry.path}
      data-testid="git-history-commit-file"
      onClick={(event) => {
        if (event.detail > 1) {
          return
        }
        onOpen(entry, toSourceControlRowOpenEvent(event))
        // Keyboard activation has no click count and no second click to wait for.
        if (event.detail === 1) {
          const workingFileEvent = toWorkingFileSourceControlRowOpenEvent(event)
          onSecondClick(() => onOpen(entry, workingFileEvent))
        }
      }}
    >
      {content}
    </button>
  )
}

function CommitFilesBody({
  state,
  onOpenFile
}: {
  state: GitHistoryCommitFilesState
  onOpenFile?: (entry: GitBranchChangeEntry, event: SourceControlRowOpenEvent) => void
}): React.JSX.Element {
  const t = useTranslate()
  if (state.status === 'loading') {
    return <div className="h-6" />
  }

  if (state.status === 'error') {
    return (
      <div className="py-1 pl-9 pr-3 text-[11px] text-destructive wrap-anywhere">{state.error}</div>
    )
  }

  if (state.entries.length === 0) {
    return (
      <div className="py-1 pl-9 pr-3 text-[11px] text-muted-foreground">
        {t(
          'auto.components.right.sidebar.GitHistoryCommitFiles.b2c3d4e5f6',
          'No file changes in this commit'
        )}
      </div>
    )
  }

  return (
    <>
      {state.entries.map((entry) => (
        <CommitFileRow key={entry.path} entry={entry} onOpen={onOpenFile} />
      ))}
    </>
  )
}

export function GitHistoryCommitFiles({
  state,
  author,
  timestamp,
  onOpenFile
}: {
  state: GitHistoryCommitFilesState
  author?: string
  timestamp?: number
  onOpenFile?: (entry: GitBranchChangeEntry, event: SourceControlRowOpenEvent) => void
}): React.JSX.Element {
  const intlLocale = useIntlLocale()
  const meta = [author, formatGitHistoryTimestamp(timestamp, intlLocale)]
    .filter(Boolean)
    .join(' · ')
  return (
    <div className="border-l border-border/60 bg-muted/20">
      {meta && <div className="py-1 pl-9 pr-3 text-[11px] text-muted-foreground">{meta}</div>}
      <CommitFilesBody state={state} onOpenFile={onOpenFile} />
    </div>
  )
}
