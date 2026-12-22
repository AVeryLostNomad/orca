import { expect, type ElectronApplication, type Page } from '@stablyai/playwright-test'
import { test } from './desktop/electron-fixtures/orca-app'
import {
  ensureTerminalVisible,
  waitForActiveWorktree,
  waitForSessionReady
} from './desktop/renderer-probes/store'
import {
  waitForActiveTerminalManager,
  waitForPaneCount
} from './terminal/layout/terminal-pane-operations'
import { openNewTabMenu } from './terminal/layout/terminal-tab-menu'

function popupDialog(page: Page) {
  return page.getByRole('dialog', { name: 'Popup Terminal' })
}

// Reads the popup's own pane: its tab lives only behind the dialog, never in the workspace's tab list.
async function readPopupTerminal(page: Page): Promise<{ ptyCount: number; text: string }> {
  return page.evaluate(() => {
    const tabId = document
      .querySelector('[role="dialog"] [data-terminal-tab-id]')
      ?.getAttribute('data-terminal-tab-id')
    const pane = tabId ? window.__paneManagers?.get(tabId)?.getPanes?.()[0] : undefined
    return {
      ptyCount: tabId ? (window.__store?.getState().ptyIdsByTabId[tabId]?.length ?? 0) : 0,
      text: pane?.serializeAddon?.serialize?.() ?? ''
    }
  })
}

async function expectPopupShellRuns(page: Page, marker: string): Promise<void> {
  await expect
    .poll(async () => (await readPopupTerminal(page)).ptyCount, {
      message: 'popup terminal should bind a live shell',
      timeout: 30_000
    })
    .toBeGreaterThan(0)
  await popupDialog(page).locator('.xterm').click()
  await page.keyboard.type(`echo ${marker}`)
  await page.keyboard.press('Enter')
  await expect
    .poll(async () => (await readPopupTerminal(page)).text.split(marker).length - 1, {
      message: 'marker should render in the popup as both the typed command and its output',
      timeout: 15_000
    })
    .toBeGreaterThanOrEqual(2)
}

async function pressPopupShortcut(electronApp: ElectronApplication): Promise<void> {
  await electronApp.evaluate(({ BrowserWindow }) => {
    const webContents = BrowserWindow.getAllWindows()[0]?.webContents
    const modifier = process.platform === 'darwin' ? 'meta' : 'control'
    webContents?.sendInputEvent({
      type: 'keyDown',
      keyCode: 'Space',
      modifiers: [modifier, 'shift']
    })
    webContents?.sendInputEvent({
      type: 'keyUp',
      keyCode: 'Space',
      modifiers: [modifier, 'shift']
    })
  })
}

test.describe('Popup terminal', () => {
  test.beforeEach(async ({ orcaPage }) => {
    await waitForSessionReady(orcaPage)
    await waitForActiveWorktree(orcaPage)
    await ensureTerminalVisible(orcaPage)
    const hasPaneManager = await waitForActiveTerminalManager(orcaPage, 30_000)
      .then(() => true)
      .catch(() => false)
    test.skip(
      !hasPaneManager,
      'Electron automation in this environment never mounts the live TerminalPane manager.'
    )
    await waitForPaneCount(orcaPage, 1, 30_000)
  })

  test('new-tab menu and repeated shortcut toggle an ephemeral terminal that runs commands', async ({
    orcaPage,
    electronApp
  }) => {
    const readWorkspaceTabCount = (): Promise<number> =>
      orcaPage.evaluate(() => {
        const state = window.__store?.getState()
        return state?.activeWorktreeId
          ? (state.tabsByWorktree[state.activeWorktreeId]?.length ?? 0)
          : 0
      })
    const initialTabCount = await readWorkspaceTabCount()
    const popup = popupDialog(orcaPage)

    await openNewTabMenu(orcaPage)
    await orcaPage
      .getByRole('menu')
      .getByRole('button', { name: /New Popup Terminal/ })
      .click()
    await expect(popup).toBeVisible()
    expect(await readWorkspaceTabCount()).toBe(initialTabCount)
    await expectPopupShellRuns(orcaPage, 'popup-ok-menu')

    // Escape belongs to the shell until it is idle, so a press during shell startup keeps the popup open.
    await expect(async () => {
      await orcaPage.keyboard.press('Escape')
      await expect(popup).toBeHidden({ timeout: 2_000 })
    }).toPass({ timeout: 30_000 })

    // Each reopen is a fresh shell; closing must not leave the next one blank.
    for (const marker of ['popup-ok-shortcut', 'popup-ok-reopen']) {
      await pressPopupShortcut(electronApp)
      await expect(popup).toBeVisible()
      expect(await readWorkspaceTabCount()).toBe(initialTabCount)
      await expectPopupShellRuns(orcaPage, marker)
      await pressPopupShortcut(electronApp)
      await expect(popup).toBeHidden()
    }
  })
})
