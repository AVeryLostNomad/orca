import type React from 'react'
import { sidebarDrawerToggleAttributes } from '@/app-shell/sidebar-drawer'
import { SidebarToggleIcon } from '@/components/icons/SidebarToggleIcon'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { keepPaneFocusPressProps } from '@/lib/overlay-interaction/focus-keeping-press'
import { appStoreActions } from '@/store/actions'

/** Collapses the docked right sidebar, or docks it while it shows as a drawer. */
export function RightSidebarToggleButton({
  shortcutLabel
}: {
  shortcutLabel: string
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          {...sidebarDrawerToggleAttributes('right')}
          className="sidebar-toggle mr-1"
          // Docked: collapse. Drawer: dock it.
          onClick={appStoreActions.cycleRightSidebar}
          {...keepPaneFocusPressProps}
          aria-label={t('auto.components.right.sidebar.index.e8e2e4ce74', 'Toggle right sidebar')}
        >
          <SidebarToggleIcon side="right" size={16} />
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={6}>
        {t('auto.components.right.sidebar.index.9fffaf17c1', 'Toggle right sidebar ({{value0}})', {
          value0: shortcutLabel
        })}
      </TooltipContent>
    </Tooltip>
  )
}
