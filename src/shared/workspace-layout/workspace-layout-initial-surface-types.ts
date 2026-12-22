import type { LayoutTerminalCreation } from './workspace-layout-model'

/** Restore/activation may request the first surface; both become no-ops once any tab exists. */
export type InitialSurfaceReason = 'restore' | 'activation'

/** The ids are the window's: it keys its spawn inputs by them before main answers. */
export type DefaultTerminalTab = {
  tabId: string
  leafId: string
  title?: string
  color?: string
  creation?: Partial<LayoutTerminalCreation>
}
