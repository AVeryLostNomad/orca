import { diffArrays } from 'diff'
import type { editor } from 'monaco-editor'

/** A run of old lines replaced by new ones; 0-based start, either side may be empty. */
type LinesHunk = { oldStart: number; oldCount: number; newLines: string[] }

/**
 * Most line edits a split may take, counted as jsdiff does (a replaced line is a remove plus an
 * add). Past it, or past the timeout on duplicate-heavy text, the block is edited whole.
 */
const MAX_DIFF_EDITS = 100
const DIFF_TIMEOUT_MS = 10

/**
 * Edit only the lines that changed, so unchanged lines keep their decorations and view zones even
 * between two far-apart edits, and a word-wrapped model does not recompute every line.
 */
export function changedLinesEdits(
  model: editor.ITextModel,
  content: string
): editor.IIdentifiedSingleEditOperation[] {
  const eol = model.getEOL()
  const oldLines = model.getLinesContent()
  const newLines = content.split(eol)
  const commonLimit = Math.min(oldLines.length, newLines.length)
  let prefix = 0
  while (prefix < commonLimit && oldLines[prefix] === newLines[prefix]) {
    prefix++
  }
  let suffix = 0
  while (
    suffix < commonLimit - prefix &&
    oldLines[oldLines.length - 1 - suffix] === newLines[newLines.length - 1 - suffix]
  ) {
    suffix++
  }
  const block: LinesHunk = {
    oldStart: prefix,
    oldCount: oldLines.length - suffix - prefix,
    newLines: newLines.slice(prefix, newLines.length - suffix)
  }
  const hunks = blockHunks(oldLines, block) ?? [block]
  return hunks.flatMap((hunk) => hunkEdits(oldLines, eol, hunk))
}

/** Line-for-line edits need no diff: the runs of differing lines are the hunks. */
function sameLengthHunks(oldLines: string[], block: LinesHunk): LinesHunk[] | null {
  const hunks: LinesHunk[] = []
  let changed = 0
  let open: LinesHunk | null = null
  for (let i = 0; i < block.newLines.length; i++) {
    const line = block.newLines[i]
    if (oldLines[block.oldStart + i] === line) {
      open = null
      continue
    }
    changed += 2
    if (changed > MAX_DIFF_EDITS) {
      return null
    }
    if (!open) {
      open = { oldStart: block.oldStart + i, oldCount: 0, newLines: [] }
      hunks.push(open)
    }
    open.oldCount += 1
    open.newLines.push(line)
  }
  return hunks
}

/** Split the changed block at the unchanged lines inside it, or null to keep it whole. */
function blockHunks(oldLines: string[], block: LinesHunk): LinesHunk[] | null {
  if (block.oldCount < 2 && block.newLines.length < 2) {
    return null
  }
  if (block.oldCount === block.newLines.length) {
    return sameLengthHunks(oldLines, block)
  }
  const oldBlock = oldLines.slice(block.oldStart, block.oldStart + block.oldCount)
  const changes = diffArrays(oldBlock, block.newLines, {
    maxEditLength: MAX_DIFF_EDITS,
    timeout: DIFF_TIMEOUT_MS
  })
  if (!changes) {
    return null
  }
  const hunks: LinesHunk[] = []
  let oldIndex = block.oldStart
  let open: LinesHunk | null = null
  for (const change of changes) {
    if (!change.added && !change.removed) {
      open = null
      oldIndex += change.count
      continue
    }
    if (!open) {
      open = { oldStart: oldIndex, oldCount: 0, newLines: [] }
      hunks.push(open)
    }
    if (change.removed) {
      open.oldCount += change.count
      oldIndex += change.count
    } else {
      open.newLines.push(...change.value)
    }
  }
  return hunks
}

export function lineRange(
  startLine: number,
  startColumn: number,
  endLine: number,
  endColumn: number
) {
  return { startLineNumber: startLine, startColumn, endLineNumber: endLine, endColumn }
}

/**
 * Monaco reports a replacement as one changed event per rewritten line, and a wrapped model
 * re-sums row counts to the end of the file for each (quadratic). So a hunk becomes an in-place
 * rewrite of its first line plus a pure delete of the rest: one changed event, then only inserted
 * or deleted lines. The first line is rewritten in place so a view zone or mark on it stays put.
 */
function hunkEdits(
  oldLines: string[],
  eol: string,
  { oldStart, oldCount, newLines }: LinesHunk
): editor.IIdentifiedSingleEditOperation[] {
  const endOf = (line: number): number => oldLines[line - 1].length + 1
  const first = oldStart + 1
  const last = oldStart + oldCount
  if (oldCount === 0) {
    // Pure insertion: append after the kept line above, or before the kept line below.
    return oldStart > 0
      ? [
          {
            range: lineRange(oldStart, endOf(oldStart), oldStart, endOf(oldStart)),
            text: newLines.map((line) => eol + line).join('')
          }
        ]
      : [{ range: lineRange(1, 1, 1, 1), text: newLines.map((line) => line + eol).join('') }]
  }
  if (newLines.length === 0) {
    // Pure deletion, with the line break that separates the block from a kept line.
    return [
      {
        range:
          oldStart > 0
            ? lineRange(oldStart, endOf(oldStart), last, endOf(last))
            : lineRange(1, 1, last + 1, 1),
        text: ''
      }
    ]
  }
  const edits = [{ range: lineRange(first, 1, first, endOf(first)), text: newLines.join(eol) }]
  if (last > first) {
    edits.push({ range: lineRange(first, endOf(first), last, endOf(last)), text: '' })
  }
  return edits
}
