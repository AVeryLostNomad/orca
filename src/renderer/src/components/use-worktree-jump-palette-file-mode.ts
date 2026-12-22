import { useCallback, useMemo } from 'react'
import { toast } from 'sonner'
import { useCommandBarFiles } from '@/components/cmd-j/use-command-bar-files'
import {
  launchQuickAi,
  shouldShowQuickAiRow,
  type QuickAiMatchCounts
} from '@/components/cmd-j/quick-ai'
import type { CommandBarMode } from '@/components/cmd-j/command-bar-mode'
import {
  openWorkspaceSymbolHit,
  useQuickOpenWorkspaceSymbols
} from '@/components/file-actions/quick-open/use-quick-open-workspace-symbols'
import { openQuickOpenFile } from '@/components/file-actions/quick-open/quick-open-file-navigation'
import type { WorkspaceSymbolHit } from '@/lib/editor/navigation/workspace-symbol-resolver'
import { translate } from '@/i18n/i18n'
import { skipPaletteExitAnimation } from './worktree-jump/selection/worktree-jump-palette-exit-animation'
import type { FilePaletteItem } from './worktree-jump/worktree-jump-palette-model'

/** File matches (Cmd+P mode or alongside a query) and the quick-AI fallback row. */
export function useWorktreeJumpPaletteFileMode({
  visible,
  paletteMode,
  searchFiles,
  workspaces,
  activeWorktreeId,
  closeModal,
  query,
  deferredQuery,
  hasUrlIntent,
  hasQuery,
  isLoading,
  otherMatchCounts
}: {
  visible: boolean
  paletteMode: CommandBarMode
  /** Settings > Command Bar; Cmd+P file mode ignores it. */
  searchFiles: boolean
  workspaces: readonly { id: string; path: string }[]
  activeWorktreeId: string | null
  closeModal: () => void
  query: string
  deferredQuery: string
  hasUrlIntent: boolean
  hasQuery: boolean
  isLoading: boolean
  otherMatchCounts: Omit<QuickAiMatchCounts, 'files'>
}) {
  const filesEnabled = paletteMode === 'files' || searchFiles
  const activeWorktreePath = workspaces.find((entry) => entry.id === activeWorktreeId)?.path ?? null
  // File mode searches the workspace's symbols when the query starts with #.
  const symbolText = paletteMode === 'files' ? deferredQuery.trimStart() : ''
  const symbolQuery = symbolText.startsWith('#') ? symbolText.slice(1).trim() : null
  const symbolSearch = useQuickOpenWorkspaceSymbols({
    enabled: visible && symbolQuery !== null,
    worktreeId: activeWorktreeId,
    worktreePath: activeWorktreePath,
    query: symbolQuery ?? ''
  })
  const {
    items: fileMatches,
    loading: filesLoading,
    loadError: filesLoadError,
    target: fileQueryTarget
  } = useCommandBarFiles({
    enabled: visible && activeWorktreeId !== null && filesEnabled && symbolQuery === null,
    worktreeId: activeWorktreeId,
    worktreePath: activeWorktreePath,
    query: deferredQuery,
    limit: paletteMode === 'files' ? 50 : 6
  })
  const symbolItems = useMemo<FilePaletteItem[]>(
    () =>
      symbolSearch.symbols.map((symbol) => ({
        id: `symbol:${symbol.relativePath}:${symbol.line}:${symbol.column}:${symbol.name}`,
        type: 'file',
        path: symbol.relativePath,
        symbol
      })),
    [symbolSearch.symbols]
  )
  const matchedFileItems = useMemo<FilePaletteItem[]>(
    () =>
      activeWorktreeId !== null && filesEnabled && (paletteMode === 'files' || hasQuery)
        ? fileMatches.map((match) => ({ id: `file:${match.path}`, type: 'file', path: match.path }))
        : [],
    [fileMatches, paletteMode, activeWorktreeId, hasQuery, filesEnabled]
  )
  const fileItems = symbolQuery === null ? matchedFileItems : symbolItems
  const { worktrees, openTabs, middle, projectTargets, extras } = otherMatchCounts
  const showQuickAi = useMemo(
    () =>
      shouldShowQuickAiRow({
        query: deferredQuery,
        matchCounts:
          paletteMode === 'files'
            ? {
                worktrees: 0,
                openTabs: 0,
                middle: 0,
                projectTargets: 0,
                extras: 0,
                files: fileItems.length
              }
            : { worktrees, openTabs, middle, projectTargets, extras, files: fileItems.length },
        hasUrlIntent,
        eligible: visible && activeWorktreeId !== null && !isLoading && symbolQuery === null
      }),
    [
      fileItems.length,
      deferredQuery,
      openTabs,
      paletteMode,
      projectTargets,
      extras,
      middle,
      visible,
      activeWorktreeId,
      hasUrlIntent,
      isLoading,
      symbolQuery,
      worktrees
    ]
  )
  const handleSelectFile = useCallback(
    (selectedPath: string) => {
      const worktreeId = activeWorktreeId
      if (!worktreeId || !activeWorktreePath) {
        return
      }
      const rawQuery = deferredQuery
      skipPaletteExitAnimation()
      closeModal()
      // Why: shares Quick Open's opener so runtime/SSH hosts, absolute paths and :line targets work.
      void openQuickOpenFile(
        selectedPath,
        worktreeId,
        activeWorktreePath,
        fileQueryTarget,
        rawQuery
      ).catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : String(error))
      })
    },
    [activeWorktreeId, activeWorktreePath, closeModal, deferredQuery, fileQueryTarget]
  )
  const { runtimeEnvironmentId: symbolEnvironmentId } = symbolSearch
  const handleSelectSymbol = useCallback(
    (hit: WorkspaceSymbolHit) => {
      if (!activeWorktreeId) {
        return
      }
      skipPaletteExitAnimation()
      closeModal()
      openWorkspaceSymbolHit(hit, activeWorktreeId, symbolEnvironmentId)
    },
    [activeWorktreeId, closeModal, symbolEnvironmentId]
  )
  const handleQuickAi = useCallback(() => {
    const result = launchQuickAi({ query })
    if (result.launched) {
      skipPaletteExitAnimation()
      closeModal()
      return
    }
    toast.error(
      result.reason === 'no-agent-available'
        ? translate(
            'auto.components.WorktreeJumpPalette.quickAiNoAgent',
            'No AI agent is available to ask.'
          )
        : translate(
            'auto.components.WorktreeJumpPalette.quickAiNoWorkspace',
            'Open a workspace first to ask an agent.'
          )
    )
  }, [closeModal, query])

  return {
    filePalette: {
      fileItems,
      symbolQuery,
      filesLoading: symbolQuery === null ? filesLoading : symbolSearch.loading,
      filesLoadError: symbolQuery === null ? filesLoadError : symbolSearch.error,
      showQuickAi
    },
    handleSelectFile,
    handleSelectSymbol,
    handleQuickAi
  }
}
