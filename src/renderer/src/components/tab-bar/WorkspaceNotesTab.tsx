import React from 'react'
import { NotebookPen } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { getTabRootStateClasses } from './strip/drop-indicator'

/** Icon-only chip for the permanent floating-workspace notes tab: no close button,
 *  no context menu, not draggable — it can never be closed or unpinned. */
export function WorkspaceNotesTab({
  tabId,
  isActive,
  onActivate
}: {
  tabId: string
  isActive: boolean
  onActivate: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const label = t('auto.components.tab.bar.WorkspaceNotesTab.a91f4c07d2', 'Notes')
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div
          data-tab-id={tabId}
          data-pinned="true"
          data-workspace-notes-tab="true"
          role="tab"
          aria-label={label}
          aria-selected={isActive}
          className={`titlebar-no-drag group relative my-auto ml-tab-strip-inset flex h-pill shrink-0 cursor-pointer select-none items-center px-2 text-xs ${getTabRootStateClasses(isActive)}`}
          onPointerDown={(e) => {
            if (e.button === 0) {
              onActivate()
            }
          }}
          // Middle-click closes ordinary tabs; the notes tab is permanent.
          onMouseDown={(e) => {
            if (e.button === 1) {
              e.preventDefault()
            }
          }}
          onAuxClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
          }}
        >
          <NotebookPen
            className={`size-3.5 shrink-0 ${isActive ? 'text-foreground' : 'text-muted-foreground'}`}
          />
        </div>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
