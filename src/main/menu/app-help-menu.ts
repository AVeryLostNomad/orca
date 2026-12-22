import { translateMain } from '../i18n/main-i18n'
import { openLogsDirectory } from '../observability/open-logs-directory'
import { labeledAppMenuRole } from './labeled-app-menu-role'

export function buildHelpMenu(args: {
  isMac: boolean
  onOpenCrashReport: (window?: Electron.BaseWindow | null) => void
  onOpenFeatureTour: (window?: Electron.BaseWindow | null) => void
  onOpenSetupGuide: (window?: Electron.BaseWindow | null) => void
  checkForUpdatesItem: Electron.MenuItemConstructorOptions
}): Electron.MenuItemConstructorOptions {
  const featureTourItem: Electron.MenuItemConstructorOptions = {
    label: translateMain('menu.exploreOrca', 'Explore Orca'),
    click: (_menuItem, window) => args.onOpenFeatureTour(window)
  }

  const setupGuideItem: Electron.MenuItemConstructorOptions = {
    label: translateMain('menu.gettingStarted', 'Getting Started with Orca'),
    click: (_menuItem, window) => args.onOpenSetupGuide(window)
  }

  const crashReportItem: Electron.MenuItemConstructorOptions = {
    label: translateMain('menu.reportCrash', 'Report Crash...'),
    click: (_menuItem, window) => args.onOpenCrashReport(window)
  }

  const openStallLogsItem: Electron.MenuItemConstructorOptions = {
    label: translateMain('menu.openStallLogs', 'Open Local Stall Logs'),
    click: () => void openLogsDirectory()
  }

  return {
    label: translateMain('menu.help', 'Help'),
    submenu: [
      crashReportItem,
      openStallLogsItem,
      { type: 'separator' },
      featureTourItem,
      setupGuideItem,
      ...(args.isMac
        ? []
        : ([
            { type: 'separator' },
            labeledAppMenuRole('about', 'menu.about', 'About Orca'),
            args.checkForUpdatesItem
          ] satisfies Electron.MenuItemConstructorOptions[]))
    ]
  }
}
