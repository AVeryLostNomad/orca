import { workspaceFileRoot } from '@/lib/files/search/workspace-file-root'
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useAppStore } from '@/store/index'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { runtimeEnvironmentIdOrLocalUnlessTwin } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { getWorkspaceFileRevealOwner } from '@/lib/files/os-open/reveal-in-file-manager'
import { getRouteForLocalPathOpenOwner } from '@/lib/files/os-open/local-path-open-guard'
import { useActiveWorktree } from '@/store/workspaces/selection/use-selected-worktree'
import { useRepoById } from '@/store/repos/use-repository-catalog'
import {
  getExplorerDisplayRootOptions,
  resolveExplorerDisplayRootChoice,
  getExplorerDisplayRootPath
} from '../navigation/file-explorer-display-root'
import { FileExplorerScopeNotice } from './FileExplorerScopeNotice'
import { useFileExplorerRootNavigation } from '../navigation/use-file-explorer-root-navigation'
import { basename } from '@/lib/path'
import { isGitRepoKind } from '../../../../../../shared/repository/repo-kind'
import {
  getListeningFileExplorerWorktreePath,
  getVisibleFileExplorerWorktreePath
} from '../navigation/file-explorer-reset'
import { FileExplorerToolbar } from './FileExplorerToolbar'
import {
  FileExplorerSearchPane,
  type FileExplorerSearchControl
} from '../combined-search/FileExplorerSearchPane'
import { useNameMatchRowActions } from '../combined-search/use-name-match-row-actions'
import { useCompactFolders } from '../tree/use-compact-folders'
import { useFileExplorerManualRefresh } from './useFileExplorerManualRefresh'
import { getFileExplorerOperationOwnerFromState } from '../navigation/file-explorer-operation-owner'
import { fileExplorerOwnerReadOnly } from '../tree/file-explorer-types'
import type { OpenExplorerSearchOptions } from '../selection/file-explorer-search-shortcut'
import { useWslHostUnavailableReason } from '../../../../runtime/hosts/wsl/wsl-host-availability'
import { useWslHostReadOutage } from '../../../wsl-host-stopped/use-stopped-wsl-host'
import { EmptyFileExplorer } from './EmptyFileExplorer'
import { clearFileExplorerUndoHistory } from '../mutations/fileExplorerUndoRedo'
import { useWorkspaceFileBrowserActionPredicate } from '@/lib/browser/documents/file-preview'
import { runtimeTargetForOwnerEnvironment } from '@/runtime/rpc/targets/runtime-client-target'
import { isRightSidebarShown } from '@/components/right-sidebar/visibility/right-sidebar-visibility'
import { FILE_EXPLORER_FULL_ROOT } from '../../../../../../shared/file-listing/file-explorer-display-root'
import { FileExplorerTreePane } from '../../FileExplorerTreePane'
import { FileExplorerUnityScopeSelect } from '../../FileExplorerUnityScopeSelect'
import { useFileExplorerUnityScope } from '../../use-file-explorer-unity-scope'
import { useFileExplorerShellShortcuts } from '../../use-file-explorer-shell-shortcuts'
import { useSelectedTreeFolderIncludeGlob } from '../../use-file-explorer-tree-root'
import { useFileExplorerTreeState } from '../../use-file-explorer-tree-state'
import { useUiLanguageRevision } from '@/i18n/use-ui-language-revision'
import { appStoreActions } from '@/store/actions'

/** Coordinates scoped navigation while retaining the actual worktree root for file operations and runtime routing. */
function FileExplorerFiles(): React.JSX.Element {
  useUiLanguageRevision()
  const activeWorktreeId = useAppStoreKey('activeWorktreeId')
  // An agent's folder shared with this account: browsed and opened here, never changed.
  const readOnly = useAppStore((s) =>
    fileExplorerOwnerReadOnly(getFileExplorerOperationOwnerFromState(s, activeWorktreeId))
  )
  const runtimeEnvironmentId = useAppStore((s) =>
    runtimeEnvironmentIdOrLocalUnlessTwin(s, activeWorktreeId)
  )
  const wslHostUnavailable = useWslHostUnavailableReason(activeWorktreeId)
  const stoppedWslHost = useWslHostReadOutage(activeWorktreeId)
  const activeWorktree = useActiveWorktree()
  const activeRepo = useRepoById(activeWorktree?.repoId ?? null)
  // Why: a folder workspace has no repo row, so only the catalog owner names its SSH host.
  const openInOwner = useAppStore((s) =>
    getWorkspaceFileRevealOwner(s, activeWorktreeId, {
      connectionId: activeRepo?.connectionId,
      runtimeEnvironmentId
    })
  )
  const hasExpandedDirs = useAppStoreKey('expandedDirs', (expandedDirs) =>
    activeWorktreeId ? (expandedDirs[activeWorktreeId]?.size ?? 0) > 0 : false
  )
  const activeFileId = useAppStoreKey('activeFileId')
  const rightSidebarOpen = useAppStoreFields(
    ['rightSidebarOpen', 'rightSidebarDrawer'],
    isRightSidebarShown
  )
  const showDotfiles = useAppStoreKey('showDotfilesByWorktree', (showDotfilesByWorktree) =>
    activeWorktreeId ? (showDotfilesByWorktree[activeWorktreeId] ?? true) : true
  )
  const toggleShowDotfilesForWorktree = appStoreActions.toggleShowDotfilesForWorktree

  const savedRoot = useAppStoreKey(
    'explorerDisplayRootByWorktree',
    (explorerDisplayRootByWorktree) =>
      activeWorktreeId ? explorerDisplayRootByWorktree[activeWorktreeId] : undefined
  )
  const rootOptions = useMemo(() => getExplorerDisplayRootOptions(activeWorktree), [activeWorktree])
  const rootChoice = resolveExplorerDisplayRootChoice(rootOptions, savedRoot)
  const rootNavigation = useFileExplorerRootNavigation(activeWorktreeId, rootChoice, rootOptions)
  const worktreePath = workspaceFileRoot(activeWorktree)
  const unityScope = useFileExplorerUnityScope(activeWorktreeId, worktreePath)
  const sparseRootPath = getExplorerDisplayRootPath(worktreePath, rootChoice)
  // Both pickers save one choice per workspace, so a Unity project's scopes win over sparse folders.
  const displayRootPath = unityScope.options ? unityScope.treeRootPath : sparseRootPath
  // Search results cover the tree; treat that like the old search view so hidden tree work pauses.
  const searchActive = useAppStoreKey('fileSearchStateByWorktree', (fileSearchStateByWorktree) =>
    activeWorktreeId ? fileSearchStateByWorktree[activeWorktreeId]?.active === true : false
  )
  const hasPendingSearchTrigger = useAppStoreKey(
    'fileSearchStateByWorktree',
    (fileSearchStateByWorktree) => {
      const state = activeWorktreeId ? fileSearchStateByWorktree[activeWorktreeId] : undefined
      return state?.seedRequestId !== undefined || state?.focusRequestId !== undefined
    }
  )
  const hasActiveSearchFilters = useAppStoreKey(
    'fileSearchStateByWorktree',
    (fileSearchStateByWorktree) => {
      const state = activeWorktreeId ? fileSearchStateByWorktree[activeWorktreeId] : undefined
      return Boolean(state?.includePattern.trim() || state?.excludePattern.trim())
    }
  )
  const [searchOpenState, setSearchOpenState] = useState<{
    worktreeId: string | null
    open: boolean
  }>(() => ({ worktreeId: activeWorktreeId, open: searchActive || hasPendingSearchTrigger }))
  if (searchOpenState.worktreeId !== activeWorktreeId) {
    setSearchOpenState({
      worktreeId: activeWorktreeId,
      open: searchActive || hasPendingSearchTrigger
    })
  } else if (hasPendingSearchTrigger && !searchOpenState.open) {
    setSearchOpenState({ worktreeId: activeWorktreeId, open: true })
  }
  const searchOpen =
    searchOpenState.worktreeId === activeWorktreeId
      ? searchOpenState.open || hasPendingSearchTrigger
      : searchActive || hasPendingSearchTrigger
  const searchRegionId = useId()
  const searchToggleRef = useRef<HTMLButtonElement>(null)
  const treeView = searchActive ? 'search' : 'files'
  const visibleFilesWorktreePath = getVisibleFileExplorerWorktreePath({
    explorerView: treeView,
    rightSidebarOpen,
    worktreePath
  })
  const isLocalHost = useAppStore(
    (s) => getFileExplorerOperationOwnerFromState(s, s.activeWorktreeId).kind === 'local'
  )
  const listeningFilesWorktreePath = getListeningFileExplorerWorktreePath({
    rightSidebarOpen,
    worktreePath,
    searchActive,
    isLocalHost
  })
  const repoName = activeRepo?.displayName ?? (worktreePath ? basename(worktreePath) : '')
  const activeRepoSupportsGit = activeRepo ? isGitRepoKind(activeRepo) : false

  const showGitIgnoredFiles = useAppStoreKey(
    'settings',
    (settings) => settings?.showGitIgnoredFiles ?? true
  )
  const [compactFolders, handleCompactFoldersChange] = useCompactFolders()
  const treeState = useFileExplorerTreeState({
    activeWorktreeId,
    activeRepo,
    worktreePath,
    treeRootPath: displayRootPath,
    listening: listeningFilesWorktreePath !== null,
    readOnly,
    activeRepoSupportsGit,
    showDotfiles,
    showGitIgnoredFiles,
    compactFolders,
    pathOwner: openInOwner
  })
  const { model, selectedPaths, activation, commands, startNew, isRenameActive } = treeState

  // Undo must not reach into the workspace this panel showed before.
  useEffect(() => clearFileExplorerUndoHistory(), [activeWorktreeId, worktreePath])

  const searchControlRef = useRef<FileExplorerSearchControl>(null)
  const clearSearch = useCallback(() => searchControlRef.current?.clear(), [])
  const refreshSearch = useCallback(() => searchControlRef.current?.refresh(), [])
  const openSearch = useCallback(
    (options?: OpenExplorerSearchOptions) => {
      setSearchOpenState({ worktreeId: activeWorktreeId, open: true })
      searchControlRef.current?.open(options)
    },
    [activeWorktreeId]
  )
  const closeSearch = useCallback(
    (restoreFocus = true) => {
      setSearchOpenState({ worktreeId: activeWorktreeId, open: false })
      if (restoreFocus) {
        searchToggleRef.current?.focus({ preventScroll: true })
      }
    },
    [activeWorktreeId]
  )
  const toggleSearch = useCallback(() => {
    if (searchOpen) {
      searchControlRef.current?.clear()
      setSearchOpenState({ worktreeId: activeWorktreeId, open: false })
    } else {
      openSearch()
    }
  }, [activeWorktreeId, openSearch, searchOpen])

  const { refresh, collapseAll } = treeState
  const refreshTree = useCallback(() => refresh({ wakeWslDistro: true }), [refresh])
  const manualRefresh = useFileExplorerManualRefresh(refreshTree, refreshSearch)
  const canCollapseAll = !searchActive && hasExpandedDirs
  const handleCollapseAll = useCallback(() => {
    if (!searchActive) {
      collapseAll()
    }
  }, [collapseAll, searchActive])
  const handleToggleDotfiles = useCallback(() => {
    if (activeWorktreeId) {
      toggleShowDotfilesForWorktree(activeWorktreeId)
    }
  }, [activeWorktreeId, toggleShowDotfilesForWorktree])
  const toggleGitIgnoredFiles = useCallback(() => {
    void appStoreActions.updateSettings({ showGitIgnoredFiles: !showGitIgnoredFiles })
  }, [showGitIgnoredFiles])

  const shellRef = useRef<HTMLDivElement>(null)
  useFileExplorerShellShortcuts({
    containerRef: shellRef,
    activeWorktreeId,
    panelShown: rightSidebarOpen,
    searchActive,
    isRenameActive,
    onOpenSearch: openSearch
  })
  // The global "find in folder" shortcut reads the selected folder off the explorer shell element.
  const selectedFolderIncludeGlob = useSelectedTreeFolderIncludeGlob(
    model,
    selectedPaths,
    displayRootPath,
    worktreePath
  )
  const canOpenInOrcaBrowser = useWorkspaceFileBrowserActionPredicate(activeWorktreeId)
  const connectionId = activeRepo?.connectionId ?? null
  const runtimeDownloadContext = useMemo(
    () =>
      runtimeEnvironmentId && activeWorktreeId && worktreePath
        ? {
            target: runtimeTargetForOwnerEnvironment(runtimeEnvironmentId),
            worktreeId: activeWorktreeId,
            worktreePath,
            connectionId: connectionId ?? undefined
          }
        : null,
    [activeWorktreeId, connectionId, runtimeEnvironmentId, worktreePath]
  )

  const nameRowActions = useNameMatchRowActions({
    activeWorktreeId,
    searchActive,
    clearSearch,
    pathOwner: openInOwner,
    displayRootPath,
    connectionId,
    runtimeDownloadContext,
    deleteShortcutLabel: commands.deleteShortcutLabel,
    canOpenInOrcaBrowser,
    openNode: activation.openNode,
    pinNode: activation.pinNode,
    startNewInTree: startNew,
    startRenameInTree: commands.handleStartRename,
    duplicate: commands.handleDuplicate,
    paste: commands.handlePaste,
    requestDelete: commands.requestDelete
  })

  if (!worktreePath) {
    return <EmptyFileExplorer />
  }

  const isTreeScoped = displayRootPath !== worktreePath
  const scopeLabel = unityScope.options
    ? unityScope.choice === FILE_EXPLORER_FULL_ROOT
      ? undefined
      : unityScope.options.find((option) => option.value === unityScope.choice)?.label
    : rootOptions?.find((option) => option.value === rootChoice)?.label
  const scopeChangeBlocked = treeState.nativeImport.isNativeDragOver

  return (
    <div
      ref={shellRef}
      tabIndex={-1}
      data-orca-explorer-shell
      data-selected-folder-include-glob={selectedFolderIncludeGlob}
      className="flex min-h-0 flex-1 flex-col outline-none"
    >
      <FileExplorerToolbar
        repoName={repoName}
        worktreePath={worktreePath}
        {...getRouteForLocalPathOpenOwner(openInOwner)}
        workspaceId={activeWorktreeId}
        hostOnly={readOnly}
        refresh={manualRefresh}
        canCollapseAll={canCollapseAll}
        onCollapseAll={handleCollapseAll}
        showGitIgnoredFilesToggle={activeRepoSupportsGit}
        showGitIgnoredFiles={showGitIgnoredFiles}
        onToggleGitIgnoredFiles={toggleGitIgnoredFiles}
        compactFolders={compactFolders}
        onCompactFoldersChange={handleCompactFoldersChange}
        showDotfiles={showDotfiles}
        onToggleDotfiles={handleToggleDotfiles}
        searchOpen={searchOpen}
        hasActiveSearchFilters={hasActiveSearchFilters}
        searchRegionId={searchRegionId}
        searchToggleRef={searchToggleRef}
        onToggleSearch={toggleSearch}
        scopeSelect={<FileExplorerUnityScopeSelect scope={unityScope} />}
      />
      {activeWorktree?.isSparse && (
        <FileExplorerScopeNotice
          rootSelect={
            rootOptions && !unityScope.options
              ? {
                  options: rootOptions,
                  value: rootChoice,
                  onValueChange: rootNavigation.selectRoot,
                  disabled: scopeChangeBlocked
                }
              : null
          }
          returnRoot={rootNavigation.returnRoot}
          onSelectRoot={rootNavigation.selectRoot}
          disabled={scopeChangeBlocked}
          sparse={!!activeWorktree?.isSparse}
        />
      )}
      <FileExplorerSearchPane
        // Local worktrees share one owner key, so the draft is owned per worktree here.
        key={activeWorktreeId ?? ''}
        controlRef={searchControlRef}
        activeWorktreeId={activeWorktreeId}
        worktreePath={worktreePath}
        displayRootPath={displayRootPath}
        showDotfiles={showDotfiles}
        showGitIgnoredFiles={showGitIgnoredFiles}
        activeRepoSupportsGit={activeRepoSupportsGit}
        scopeLabel={scopeLabel}
        searchOpen={searchOpen}
        searchRegionId={searchRegionId}
        onCloseSearch={closeSearch}
        rowActions={nameRowActions}
        tree={
          // Kept mounted under results so clearing the query restores its scroll and caches.
          <FileExplorerTreePane
            treeState={treeState}
            activeWorktreeId={activeWorktreeId}
            worktreePath={worktreePath}
            treeRootPath={displayRootPath}
            shown={visibleFilesWorktreePath !== null}
            readOnly={readOnly}
            activeFileId={activeFileId}
            connectionId={connectionId}
            runtimeDownloadContext={runtimeDownloadContext}
            canOpenInOrcaBrowser={canOpenInOrcaBrowser}
            onRevealOutsideTree={
              unityScope.options
                ? unityScope.revealOutsideScope
                : isTreeScoped
                  ? () => rootNavigation.revealOutsideRoot()
                  : undefined
            }
            wslHostUnavailable={wslHostUnavailable}
            stoppedWslHost={stoppedWslHost}
          />
        }
      />
    </div>
  )
}

const FileExplorerFilesMemo = React.memo(FileExplorerFiles)

function FileExplorer({ onMount }: { onMount?: () => void }): React.JSX.Element {
  React.useLayoutEffect(() => onMount?.(), [onMount])
  const ownerKey = useAppStore((state) =>
    JSON.stringify(getFileExplorerOperationOwnerFromState(state, state.activeWorktreeId))
  )
  // Different hosts can expose the same path; their explorer caches must have separate lifetimes.
  return <FileExplorerFilesMemo key={ownerKey} />
}

export default React.memo(FileExplorer)
