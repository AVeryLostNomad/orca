import { describe, expect, it } from 'vitest'
import {
  partitionCurrentProjectFirst,
  prioritizeCurrentProjectWithinQuality,
  resolveCommandBarPreferences
} from './command-bar-preferences'

type Row = { id: string; repo: string; quality: string }
const row = (id: string, repo: string, quality = 'exact'): Row => ({ id, repo, quality })
const ids = (rows: Row[]): string[] => rows.map((entry) => entry.id)
const isCurrent = (entry: Row): boolean => entry.repo === 'current'

describe('command bar project priority', () => {
  it('moves current-project rows first and keeps order within each half', () => {
    const rows = [row('a', 'other'), row('b', 'current'), row('c', 'other'), row('d', 'current')]
    expect(ids(partitionCurrentProjectFirst(rows, isCurrent))).toEqual(['b', 'd', 'a', 'c'])
  })

  it('never lifts a weaker current-project match above a stronger match elsewhere', () => {
    const rows = [
      row('strong-other', 'other', 'exact'),
      row('strong-current', 'current', 'exact'),
      row('weak-other', 'other', 'partial'),
      row('weak-current', 'current', 'partial')
    ]
    expect(
      ids(prioritizeCurrentProjectWithinQuality(rows, (entry) => entry.quality, isCurrent))
    ).toEqual(['strong-current', 'strong-other', 'weak-current', 'weak-other'])
  })

  it('defaults every toggle on and ignores non-boolean stored values', () => {
    const preferences = resolveCommandBarPreferences({
      commandBar: { searchFiles: false, searchTasks: undefined }
    })
    expect(preferences.searchFiles).toBe(false)
    expect(preferences.searchTasks).toBe(true)
    expect(preferences.prioritizeCurrentProject).toBe(true)
  })
})
