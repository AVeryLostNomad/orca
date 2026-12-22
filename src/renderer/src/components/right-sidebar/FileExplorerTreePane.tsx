import React, { useCallback } from 'react'
import { FileTree as FileTreeView } from '@pierre/trees/react'
import type {
  ContextMenuItem as TreeContextMenuItem,
  ContextMenuOpenContext as TreeContextMenuOpenContext
} from '@pierre/trees'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { RuntimeFileOperationArgs } from '@/runtime/files/runtime-file-client-types'
import type { WslHostUnavailableReason } from '@/runtime/hosts/wsl/wsl-host-availability'
import type { WslHostReadOutage } from '../wsl-host-stopped/use-stopped-wsl-host'
import { FILE_EXPLORER_TREE_HOST_STYLE } from './file-explorer-tree-theme'
import { FileExplorerBackgroundMenu } from './file-explorer/panel/FileExplorerBackgroundMenu'
import { FileExplorerTreeRowMenu } from './FileExplorerTreeRowMenu'
import {
  FileExplorerStartingWslDistro,
  FileExplorerTreeStatus
} from './file-explorer/tree/FileExplorerTreeStatus'
import { useFileExplorerBackgroundMenu } from './file-explorer/panel/use-file-explorer-background-menu'
import type { FileExplorerTreeState } from './use-file-explorer-tree-state'
import { useFileTreeExpansionSync } from './use-file-tree-expansion-sync'
import { useFileTreeKeyboardCommands } from './use-file-tree-keyboard-commands'
import { useFileTreeReveal } from './use-file-tree-reveal'
import { useFileTreeVersion } from './use-file-tree-version'

type FileExplorerTreePaneProps = {
  treeState: FileExplorerTreeState
  activeWorktreeId: string | null
  worktreePath: string | null
  /** Directory tree paths are relative to (the worktree, or its display scope). */
  treeRootPath: string | null
  /** The tree itself shows; false while search results cover it or the panel is closed. */
  shown: boolean
  readOnly: boolean
  activeFileId: string | null
  connectionId: string | null
  runtimeDownloadContext: RuntimeFileOperationArgs | null
  canOpenInOrcaBrowser: (filePath: string) => boolean
  /** Explicit reveal of a file outside a scoped tree. */
  onRevealOutsideTree?: (absolutePath: string) => void
  wslHostUnavailable?: WslHostUnavailableReason | null
  stoppedWslHost?: WslHostReadOutage | null
}

/** Explorer files pane rendered by @pierre/trees; it stays mounted under search results to keep its scroll. */
export function FileExplorerTreePane({
  treeState,
  activeWorktreeId,
  worktreePath,
  treeRootPath,
  shown,
  readOnly,
  activeFileId,
  connectionId,
  runtimeDownloadContext,
  canOpenInOrcaBrowser,
  onRevealOutsideTree,
  wslHostUnavailable = null,
  stoppedWslHost = null
}: FileExplorerTreePaneProps): React.JSX.Element {
  const t = useTranslate()
  const {
    model,
    fileList,
    startingWslDistro,
    selectedPaths,
    activation,
    commands,
    startNew,
    isRenameActive,
    refresh,
    nativeImport
  } = treeState
  useFileTreeExpansionSync({ model, activeWorktreeId, treeRootPath })
  useFileTreeReveal({
    model,
    activeWorktreeId,
    worktreePath,
    treeRootPath,
    activeFileId,
    enabled: shown,
    loadDirs: treeState.loadTreeDirs,
    readOnInDir: treeState.readOnInTreeDir,
    buildNode: commands.buildNode,
    onRevealOutsideTree
  })
  const handleCommandKeyDown = useFileTreeKeyboardCommands({ model, commands, isRenameActive })
  const backgroundMenu = useFileExplorerBackgroundMenu({
    treeRootPath: readOnly ? null : treeRootPath,
    createPending: treeState.isCreatePending,
    startNew
  })

  // Why: the version bump re-renders this pane so visibleCount stays current.
  useFileTreeVersion(model)
  const visibleCount = model?.getVisibleCount() ?? 0

  const { openNode } = activation
  const renderContextMenu = useCallback(
    (item: TreeContextMenuItem, context: TreeContextMenuOpenContext) => (
      <FileExplorerTreeRowMenu
        item={item}
        context={context}
        commands={commands}
        selectionSize={selectedPaths.size}
        connectionId={connectionId}
        runtimeDownloadContext={runtimeDownloadContext}
        canOpenInOrcaBrowser={canOpenInOrcaBrowser}
        onOpenNode={openNode}
        onStartNew={startNew}
      />
    ),
    [
      canOpenInOrcaBrowser,
      commands,
      connectionId,
      openNode,
      runtimeDownloadContext,
      selectedPaths.size,
      startNew
    ]
  )

  const { handleKeyDown: handleActivationKeyDown } = activation
  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      handleCommandKeyDown(event)
      if (!event.defaultPrevented) {
        handleActivationKeyDown(event)
      }
    },
    [handleActivationKeyDown, handleCommandKeyDown]
  )

  const isEmpty = visibleCount === 0
  const isLoading = isEmpty && fileList.loading && fileList.files.length === 0
  const treeError = isLoading ? null : fileList.loadError
  // Retry cannot succeed while the WSL host is off or stopped; the status offers its own way out.
  const wslHostsTurnedOff = isEmpty && treeError !== null && wslHostUnavailable === 'turned-off'
  const wslHostStopped = isEmpty && treeError !== null && stoppedWslHost !== null

  return (
    <div
      ref={nativeImport.fileDropOwnerRef}
      className={cn(
        'relative flex h-full min-h-0 flex-col overflow-hidden',
        nativeImport.isNativeDragOver && shown && !nativeImport.nativeDropDir && 'bg-border'
      )}
      data-file-explorer-drop-dir={
        nativeImport.nativeDropDir ?? (shown ? treeRootPath : null) ?? undefined
      }
      onClick={activation.handleClick}
      onDoubleClick={(event) => {
        activation.handleDoubleClick(event)
        backgroundMenu.handleBackgroundDoubleClick(event)
      }}
      onKeyDown={handleKeyDown}
      onContextMenuCapture={backgroundMenu.handleBackgroundContextMenuCapture}
      // Why: capture phase — the OS drop owner stops native dragover before it bubbles.
      onDragOverCapture={nativeImport.handleNativeDragOver}
      onDragLeave={nativeImport.handleNativeDragLeave}
      onDragStartCapture={treeState.onRowDragStartCapture}
      onDragEndCapture={treeState.onRowDragEndCapture}
    >
      {treeError !== null && !wslHostsTurnedOff && !wslHostStopped && (
        <div className="relative z-20 px-2 py-1 text-xs text-muted-foreground" role="status">
          {!isEmpty && <p className="wrap-anywhere">{treeError}</p>}
          <Button variant="ghost" size="xs" onClick={() => void refresh({ wakeWslDistro: true })}>
            {t('fileExplorer.root.retry', 'Retry')}
          </Button>
        </div>
      )}
      {!isEmpty && startingWslDistro && (
        <FileExplorerStartingWslDistro key={startingWslDistro} distro={startingWslDistro} strip />
      )}
      {isEmpty && (
        <div className="absolute inset-0 z-10">
          <FileExplorerTreeStatus
            isLoading={isLoading}
            error={treeError}
            isEmpty={!isLoading && treeError === null}
            scopedToFolder={treeRootPath !== worktreePath}
            wslHostsTurnedOff={wslHostsTurnedOff}
            stoppedWslHost={stoppedWslHost}
            startingWslDistro={startingWslDistro}
            onWslHostStarted={() => void refresh()}
          />
        </div>
      )}
      {model && (
        <FileTreeView
          model={model}
          renderContextMenu={renderContextMenu}
          className="min-h-0 flex-1 py-1"
          style={FILE_EXPLORER_TREE_HOST_STYLE}
        />
      )}
      {commands.rootNode && !readOnly && (
        <FileExplorerBackgroundMenu
          open={backgroundMenu.bgMenuOpen}
          onOpenChange={backgroundMenu.setBgMenuOpen}
          point={backgroundMenu.bgMenuPoint}
          rootNode={commands.rootNode}
          commands={commands}
          connectionId={connectionId}
          runtimeDownloadContext={runtimeDownloadContext}
          onStartNew={startNew}
        />
      )}
    </div>
  )
}
