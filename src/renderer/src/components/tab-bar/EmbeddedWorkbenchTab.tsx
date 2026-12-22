import { useEffect, useState } from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CopyX, ListX, Pin, PinOff, X } from 'lucide-react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { CLOSE_ALL_CONTEXT_MENUS_EVENT } from '@/lib/overlay-interaction/close-all-context-menus'
import { keepFocusPressProps } from '@/lib/overlay-interaction/focus-keeping-press'
import { useTranslate } from '@/i18n/use-translate'
import type { TabDragItemData } from '../tab-group/drag/tab-drag-data'
import { TabWorkspaceLayoutMenuSection } from './pane-actions/TabWorkspaceLayoutMenuSection'
import {
  getDropIndicatorClasses,
  getTabRootStateClasses,
  INACTIVE_TAB_CLOSE_BUTTON_CLASSES,
  type DropIndicator
} from './strip/drop-indicator'
import { preventMiddleButtonDefault } from './strip/middle-button-default-guard'
import { TabCloseGlyph } from './strip/TabCloseGlyph'
import { TabHoverCard } from './strip/TabHoverCard'
import { TabLeadingIcon, type TabLeadingIconSpec } from './strip/TabLeadingIcon'
import { useTabContextMenuOpening } from './strip/tab-context-menu-opening'
import { useTabStripActivation } from './strip/tab-strip-activation'
import { TAB_LABEL_WIDTH_CLASSES } from './strip/tab-width-rules'
import { useTabStripSlotProps } from './strip/use-tab-strip-slot-props'

/** The tab of an embedded VS Code or Data Studio workbench: BrowserTab's shell without its page controls. */
export function EmbeddedWorkbenchTab({
  kind,
  label,
  isActive,
  isPinned,
  hasTabsToRight,
  tabCount,
  onActivate,
  onClose,
  onCloseOthers,
  onCloseToRight,
  onTogglePin,
  dragData,
  dropIndicator
}: {
  kind: 'vscode' | 'datastudio'
  label: string
  isActive: boolean
  isPinned: boolean
  hasTabsToRight: boolean
  hasTabsToLeft: boolean
  tabCount: number
  onActivate: () => void
  onClose: () => void
  onCloseOthers: () => void
  onCloseToRight: () => void
  onCloseToLeft: () => void
  onCloseSplitPane?: () => void
  onTogglePin: () => void
  dragData: TabDragItemData
  dropIndicator?: DropIndicator
}): React.JSX.Element {
  const t = useTranslate()
  const [menuOpen, setMenuOpen] = useState(false)
  const leadingIcon: TabLeadingIconSpec = { kind }
  const tabId = dragData.visibleTabId
  // Keep dragged tabs anchored; only the insertion bar moves.
  const { attributes, listeners, setNodeRef } = useSortable({
    id: tabId,
    data: { ...dragData, leadingIcon }
  })

  // Webview clicks bypass renderer pointerdown, so window blur dismisses menus Radix cannot detect as outside clicks.
  useEffect(() => {
    if (!menuOpen) {
      return
    }
    const dismiss = (): void => setMenuOpen(false)
    window.addEventListener(CLOSE_ALL_CONTEXT_MENUS_EVENT, dismiss)
    window.addEventListener('blur', dismiss)
    return () => {
      window.removeEventListener(CLOSE_ALL_CONTEXT_MENUS_EVENT, dismiss)
      window.removeEventListener('blur', dismiss)
    }
  }, [menuOpen])

  const {
    onPointerDown: onTabPointerDown,
    retirePendingActivation,
    onKeyDown: onTabKeyDown
  } = useTabStripActivation({ onActivate })
  const handleMenuOpenChange = useTabContextMenuOpening(setMenuOpen, retirePendingActivation)
  const slotProps = useTabStripSlotProps(tabId, isActive)

  const tabRoot = (
    <div
      ref={setNodeRef}
      data-tab-id={tabId}
      data-active={isActive ? 'true' : 'false'}
      data-closes-on-middle-click={!isPinned}
      data-pinned={isPinned ? 'true' : 'false'}
      {...attributes}
      {...listeners}
      className={`w-full group relative flex items-center h-pill px-2 text-xs cursor-pointer select-none ${getDropIndicatorClasses(dropIndicator ?? null)} ${getTabRootStateClasses(isActive)}`}
      onKeyDown={onTabKeyDown}
      onPointerDown={(e) => {
        onTabPointerDown(
          e,
          listeners?.onPointerDown as ((event: React.PointerEvent<Element>) => void) | undefined
        )
      }}
      onMouseDown={preventMiddleButtonDefault}
      onMouseUp={preventMiddleButtonDefault}
      onAuxClick={(e) => {
        if (e.button !== 1) {
          return
        }
        e.preventDefault()
        e.stopPropagation()
        if (!isPinned) {
          onClose()
        }
      }}
    >
      <TabLeadingIcon spec={leadingIcon} isActive={isActive} />
      <span className={`${TAB_LABEL_WIDTH_CLASSES} mr-1`}>{label}</span>
      <button
        type="button"
        aria-label={t('auto.components.tab.bar.SortableTab.95db5f2f7d', 'Close tab')}
        className={`flex items-center justify-center w-4 h-4 rounded-sm shrink-0 ${
          isActive || isPinned
            ? 'text-muted-foreground hover:text-foreground hover:bg-muted'
            : INACTIVE_TAB_CLOSE_BUTTON_CLASSES
        }`}
        data-tab-close-button="true"
        {...keepFocusPressProps}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation()
          onClose()
        }}
      >
        <TabCloseGlyph isPinned={isPinned} />
      </button>
    </div>
  )

  return (
    <ContextMenu open={menuOpen} onOpenChange={handleMenuOpenChange} modal={false}>
      <ContextMenuTrigger asChild>
        <div
          {...slotProps}
          onContextMenu={() => {
            window.dispatchEvent(new Event(CLOSE_ALL_CONTEXT_MENUS_EVENT))
            handleMenuOpenChange(true)
          }}
        >
          {menuOpen ? (
            tabRoot
          ) : (
            <TabHoverCard
              title={label}
              icon={<TabLeadingIcon spec={leadingIcon} isActive={isActive} />}
              programName={
                kind === 'vscode'
                  ? t('auto.components.tab.bar.CodeServerTab.title', 'VS Code')
                  : t('auto.components.tab.bar.DataStudioTab.title', 'Data Studio')
              }
            >
              {tabRoot}
            </TabHoverCard>
          )}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent
        animation="none"
        className="min-w-[13rem] max-w-[calc(100vw-1rem)] whitespace-nowrap"
      >
        <TabWorkspaceLayoutMenuSection
          unifiedTabId={dragData.unifiedTabId}
          groupId={dragData.groupId}
          moveToSplitLabel={t('components.tab.bar.BrowserTab.moveToSplit', 'Move to split')}
        />
        <ContextMenuItem onSelect={onTogglePin}>
          {isPinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
          {isPinned
            ? t('auto.components.tab.bar.BrowserTab.c5aaee8c39', 'Unpin')
            : t('auto.components.tab.bar.BrowserTab.911542656f', 'Pin')}
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={onClose}>
          <X className="size-3.5" />
          {t('auto.components.tab.bar.BrowserTab.1611a1324b', 'Close')}
        </ContextMenuItem>
        <ContextMenuItem onSelect={onCloseOthers} disabled={tabCount <= 1}>
          <CopyX className="size-3.5" />
          {t('components.tab.bar.BrowserTab.closeOthers', 'Close others')}
        </ContextMenuItem>
        <ContextMenuItem onSelect={onCloseToRight} disabled={!hasTabsToRight}>
          <ListX className="size-3.5" />
          {t('auto.components.tab.bar.CodeServerTab.9dd880bd56', 'Close Tabs To The Right')}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}
