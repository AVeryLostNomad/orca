import { describe, expect, it } from 'vitest'
import { toRuntimeExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import type { BrowserPageAnnotation } from '../../../../../shared/browser/element-grab/browser-grab-types'
import type { BrowserPage } from '../../../../../shared/browser/workspaces/browser-workspace-types'
import {
  pureClientDraftTabKey,
  type PureClientDesktopOverlayPatch
} from '../../../../../shared/workspace-session/pure-client-desktop-overlay'
import { getWorkingDocumentId, type WorkingDocument } from '@/store/slices/editor/working-document'
import { testWorkingDocumentTarget } from '@/store/slices/editor/working-document-drafts.test-fixture'
import type { AppState } from '@/store/types'
import { createPureClientDesktopOverlaySync } from './pure-client-desktop-overlay-sync'

const ENV_ID = 'env-overlay-sync'
const HOST_ID = toRuntimeExecutionHostId(ENV_ID)
const REPO_ID = 'repo-remote'
const WORKTREE_ID = `${REPO_ID}::/srv/ws-1`
const BROWSER_TAB_ID = 'browser-tab-1'
const PAGE_ID = 'page-1'

function makeAnnotation(id: string, comment: string): BrowserPageAnnotation {
  const rect = { x: 0, y: 0, width: 100, height: 24 }
  return {
    id,
    browserPageId: PAGE_ID,
    comment,
    intent: 'fix',
    priority: 'important',
    createdAt: '2026-12-11T00:00:00.000Z',
    payload: {
      page: {
        sanitizedUrl: 'https://example.com',
        title: 'Example',
        viewportWidth: 1280,
        viewportHeight: 800,
        scrollX: 0,
        scrollY: 0,
        devicePixelRatio: 1,
        capturedAt: '2026-12-11T00:00:00.000Z'
      },
      target: {
        tagName: 'button',
        selector: 'button.save',
        textSnippet: 'Save',
        htmlSnippet: '<button class="save">Save</button>',
        attributes: {},
        accessibility: {
          role: 'button',
          accessibleName: 'Save',
          ariaLabel: null,
          ariaLabelledBy: null
        },
        rectViewport: rect,
        rectPage: rect,
        computedStyles: {
          display: 'inline-block',
          position: 'static',
          width: '100px',
          height: '24px',
          margin: '0px',
          padding: '0px',
          color: 'rgb(0, 0, 0)',
          backgroundColor: 'rgb(255, 255, 255)',
          border: '0px none',
          borderRadius: '0px',
          fontFamily: 'sans-serif',
          fontSize: '14px',
          fontWeight: '400',
          lineHeight: '20px',
          textAlign: 'left',
          zIndex: 'auto'
        }
      },
      nearbyText: [],
      ancestorPath: [],
      screenshot: null
    }
  }
}

function makeBaseState(): AppState {
  const page: BrowserPage = {
    id: PAGE_ID,
    workspaceId: BROWSER_TAB_ID,
    worktreeId: WORKTREE_ID,
    url: 'https://example.com',
    title: 'Example',
    loading: false,
    faviconUrl: null,
    canGoBack: false,
    canGoForward: false,
    loadError: null,
    createdAt: 1,
    browserRuntimeEnvironmentId: null
  }
  const partial: Partial<AppState> = {
    repos: [
      {
        id: REPO_ID,
        path: '/srv/repo',
        displayName: 'repo',
        badgeColor: '#000',
        addedAt: 0,
        executionHostId: HOST_ID
      }
    ],
    worktreesByRepo: {
      [REPO_ID]: [
        {
          id: WORKTREE_ID,
          repoId: REPO_ID,
          hostId: HOST_ID,
          path: '/srv/ws-1',
          head: 'abc123',
          branch: 'refs/heads/main',
          isBare: false,
          isMainWorktree: false,
          displayName: 'ws-1',
          comment: '',
          linkedIssue: null,
          linkedLinearIssue: null,
          linkedPR: null,
          isArchived: false,
          isUnread: false,
          isPinned: false,
          sortOrder: 0,
          lastActivityAt: 0
        }
      ]
    },
    detectedWorktreesByRepo: {},
    folderWorkspaces: [],
    projectGroups: [],
    openFiles: [],
    workingDocuments: {},
    workingDocumentIdsByTab: {},
    unifiedTabsByWorktree: {},
    browserTabsByWorktree: {},
    browserPagesByWorkspace: { [BROWSER_TAB_ID]: [page] },
    remoteBrowserPageHandlesByPageId: {},
    browserAnnotationsByPageId: {}
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test fixture supplies every AppState field read by createPureClientDesktopOverlaySync
  return partial as AppState
}

function annotationsOf(patch: PureClientDesktopOverlayPatch): unknown {
  const page = patch.browserPagesSet?.[BROWSER_TAB_ID]?.[0]
  return page && 'annotations' in page ? page.annotations : undefined
}

describe('createPureClientDesktopOverlaySync', () => {
  it('syncs and flushes annotation-only and handle-only browser overlay changes', () => {
    const patches: PureClientDesktopOverlayPatch[] = []
    const overlaySync = createPureClientDesktopOverlaySync(ENV_ID, {
      debounceMs: 0,
      sendPatch: (_envId, patch) => {
        patches.push(patch)
      }
    })

    const initial = makeBaseState()
    overlaySync.sync(initial, true)
    expect(patches).toHaveLength(1)
    expect(annotationsOf(patches[0])).toBeUndefined()

    // Only browserAnnotationsByPageId changes: sync() must not return early.
    const note1 = makeAnnotation('ann-1', 'first note')
    const afterSyncEdit: AppState = {
      ...initial,
      browserAnnotationsByPageId: { [PAGE_ID]: [note1] }
    }
    overlaySync.sync(afterSyncEdit)
    expect(patches).toHaveLength(2)
    expect(annotationsOf(patches[1])).toEqual([note1])

    // Only browserAnnotationsByPageId changes before flush(): flush() must send it.
    const note2 = makeAnnotation('ann-1', 'updated note')
    const afterFlushEdit: AppState = {
      ...afterSyncEdit,
      browserAnnotationsByPageId: { [PAGE_ID]: [note2] }
    }
    overlaySync.flush(afterFlushEdit)
    expect(patches).toHaveLength(3)
    expect(annotationsOf(patches[2])).toEqual([note2])

    // Only remoteBrowserPageHandlesByPageId changes: sync() must remove the now host-backed tab.
    const afterHandleChange: AppState = {
      ...afterFlushEdit,
      remoteBrowserPageHandlesByPageId: {
        [PAGE_ID]: { environmentId: ENV_ID, remotePageId: 'remote-1' }
      }
    }
    overlaySync.sync(afterHandleChange)
    expect(patches).toHaveLength(4)
    expect(patches[3].browserPagesRemove).toEqual([BROWSER_TAB_ID])
  })

  it('keeps text edited only in a diff until it is saved or discarded', () => {
    const patches: PureClientDesktopOverlayPatch[] = []
    const overlaySync = createPureClientDesktopOverlaySync(ENV_ID, {
      debounceMs: 0,
      sendPatch: (_envId, patch) => {
        patches.push(patch)
      }
    })
    const initial = makeBaseState()
    overlaySync.sync(initial, true)
    const target = testWorkingDocumentTarget({
      filePath: '/srv/ws-1/a.ts',
      relativePath: 'a.ts',
      worktreeId: WORKTREE_ID,
      language: 'typescript',
      runtimeEnvironmentId: ENV_ID
    })
    const id = getWorkingDocumentId(target.owner, target.filePath)
    const document: WorkingDocument = {
      id,
      target,
      content: 'unsaved',
      revision: 1,
      isDirty: true,
      loadState: 'ready',
      writable: true,
      alwaysAutoSave: false
    }

    const edited: AppState = { ...initial, workingDocuments: { [id]: document } }
    overlaySync.sync(edited)
    const key = pureClientDraftTabKey(WORKTREE_ID, '/srv/ws-1/a.ts')
    expect(patches[1].draftsSet?.[key]).toMatchObject({
      worktreeId: WORKTREE_ID,
      runtimeEnvironmentId: ENV_ID,
      dirtyDraftContent: 'unsaved'
    })

    overlaySync.sync({ ...edited, workingDocuments: { [id]: { ...document, isDirty: false } } })
    expect(patches[2]).toEqual({ draftsRemove: [key] })
  })
})
