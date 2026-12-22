// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store'
import type { SearchResult } from '../../../../shared/file-search/code-search-types'
import { hideUnityMetaFiles } from './unity-meta-search-results'

const FOLDER_ID = 'meta-search'
const WORKSPACE_KEY = `folder:${FOLDER_ID}`
const initial = useAppStore.getState()

function hits(...relativePaths: string[]): SearchResult {
  return {
    totalMatches: relativePaths.length,
    truncated: false,
    files: relativePaths.map((relativePath) => ({
      filePath: `/repo/${relativePath}`,
      relativePath,
      matches: [{ line: 1, column: 1, matchLength: 4, lineContent: 'guid' }]
    }))
  }
}

afterEach(() => {
  useAppStore.setState(initial, true)
  vi.unstubAllGlobals()
})

describe('hideUnityMetaFiles', () => {
  it('drops .meta hits under a Unity root still being discovered, and their match count', async () => {
    const findProjectRoots = vi.fn(async () => ['/repo/Game'])
    vi.stubGlobal('window', Object.assign(window, { api: { unity: { findProjectRoots } } }))
    useAppStore.setState({
      folderWorkspaces: [
        {
          id: FOLDER_ID,
          projectGroupId: 'group',
          name: 'repo',
          folderPath: '/repo',
          linkedTask: null,
          comment: '',
          isArchived: false,
          isUnread: false,
          isPinned: false,
          sortOrder: 0,
          lastActivityAt: 0,
          createdAt: 0,
          updatedAt: 0
        }
      ]
    })

    const plain = hits('Game/Assets/A.cs')
    expect(await hideUnityMetaFiles(plain, WORKSPACE_KEY, '/repo')).toBe(plain)
    expect(findProjectRoots).not.toHaveBeenCalled()

    const found = hits('Game/Assets/A.cs', 'Game/Assets/A.cs.meta', 'web/page.meta')
    const shown = await hideUnityMetaFiles(found, WORKSPACE_KEY, '/repo')
    expect(shown.files.map((file) => file.relativePath)).toEqual([
      'Game/Assets/A.cs',
      'web/page.meta'
    ])
    expect(shown.totalMatches).toBe(2)
  })
})
