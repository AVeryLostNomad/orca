import { expect, type Page } from '@stablyai/playwright-test'
import { test } from './desktop/electron-fixtures/orca-app'
import { ensureTerminalVisible, waitForSessionReady } from './desktop/renderer-probes/store'
import { waitForActivePanePtyId } from './terminal/input/terminal'
import {
  execInTerminal,
  waitForActiveTerminalManager,
  waitForTerminalOutput
} from './terminal/layout/terminal-pane-operations'
import {
  assertInlineImagePixels,
  enableInlineImages,
  inlineImagePayload,
  readInlineImageState
} from './terminal/input/terminal-inline-image-proof'
import { nodeTerminalCommand } from './terminal/input/terminal-node-command'

// Paints the three protocol images after `delayMs`, then keeps writing so a hidden pane accrues
// output that its reveal must restore from main's snapshot.
function imageThenTicksScript(delayMs: number): string {
  const payload = Buffer.from(inlineImagePayload()).toString('base64')
  return [
    `const payload = Buffer.from('${payload}', 'base64')`,
    `setTimeout(() => {`,
    `  process.stdout.write(payload)`,
    `  console.log('IMAGES_' + 'PAINTED')`,
    `  let tick = 0`,
    `  const timer = setInterval(() => {`,
    `    tick += 1`,
    `    process.stdout.write('\\rtick ' + tick)`,
    `    if (tick >= 50) { clearInterval(timer); console.log('\\r\\nTICKS_' + 'DONE') }`,
    `  }, 200)`,
    `}, ${delayMs})`
  ].join('\n')
}

// Twelve noisy 800x360 SIXELs, each drawn omp-style into rows reserved beforehand, so most end
// up in scrollback; then ticks, as above.
function dozenImagesScript(): string {
  return [
    `const palette = Array.from({ length: 64 }, (_, i) => '#' + i + ';2;' + (i * 37) % 100 + ';' + (i * 59) % 100 + ';' + (i * 83) % 100).join('')`,
    `let seed = 7`,
    `function sixel() {`,
    `  let out = '\\x1bP0;1;0q"1;1;800;360' + palette`,
    `  for (let band = 0; band < 60; band++) {`,
    `    for (let x = 0; x < 800; x++) {`,
    `      seed = (seed * 1103515245 + 12345) & 0x7fffffff`,
    `      out += '#' + (seed % 64) + String.fromCharCode(63 + ((seed >> 8) & 63))`,
    `    }`,
    `    out += '-'`,
    `  }`,
    `  return out + '\\x1b\\\\'`,
    `}`,
    `for (let i = 1; i <= 12; i++) {`,
    `  process.stdout.write('image ' + i + '\\r\\n' + '\\r\\n'.repeat(30) + '\\x1b7\\x1b[30A' + sixel() + '\\x1b8')`,
    `}`,
    `console.log('IMAGES_' + 'PAINTED')`,
    `let tick = 0`,
    `const timer = setInterval(() => {`,
    `  tick += 1`,
    `  process.stdout.write('\\rtick ' + tick)`,
    `  if (tick >= 50) { clearInterval(timer); console.log('\\r\\nTICKS_' + 'DONE') }`,
    `}, 200)`
  ].join('\n')
}

// Shells mangle quotes inside -e arguments; ship the script as base64.
function base64Script(script: string): string {
  return `eval(Buffer.from('${Buffer.from(script).toString('base64')}', 'base64').toString())`
}

async function readImageCount(page: Page): Promise<number> {
  return (await readInlineImageState(page))?.images ?? 0
}

async function startImageScript(
  page: Page,
  script: string
): Promise<{ worktreeId: string; tabId: string }> {
  await waitForSessionReady(page)
  await ensureTerminalVisible(page)
  await waitForActiveTerminalManager(page, 30_000)
  await enableInlineImages(page)
  const ptyId = await waitForActivePanePtyId(page)
  await execInTerminal(page, ptyId, nodeTerminalCommand(['-e', script]))
  return page.evaluate(() => {
    const state = window.__store!.getState()
    return { worktreeId: state.activeWorktreeId!, tabId: state.activeTabId! }
  })
}

async function showOtherTab(page: Page, worktreeId: string): Promise<void> {
  await page.evaluate((id) => {
    const tab = window.__store!.getState().createTab(id)
    window.__store!.getState().setActiveTab(tab.id)
  }, worktreeId)
}

async function showTab(page: Page, tabId: string): Promise<void> {
  await page.evaluate((id) => window.__store!.getState().setActiveTab(id), tabId)
}

test.describe('inline images across snapshot restores', () => {
  // The pixel proof compares sRGB colors; a wide-gamut display would otherwise shift the screenshot.
  test.use({ orcaAppExtraArgs: ['--force-color-profile=srgb'] })

  test('images painted before the pane hid survive its reveal restore', async ({
    orcaPage
  }, testInfo) => {
    const { worktreeId, tabId } = await startImageScript(orcaPage, imageThenTicksScript(0))
    await waitForTerminalOutput(orcaPage, 'IMAGES_PAINTED', 30_000)
    await assertInlineImagePixels(orcaPage, testInfo.outputPath('before-hide.png'))

    await showOtherTab(orcaPage, worktreeId)
    // Hidden output (the ticks) makes the reveal repaint from main's snapshot.
    // ast-grep-ignore: test-no-real-time-wait -- output must arrive while the pane is hidden; a hidden pane exposes nothing to poll.
    await orcaPage.waitForTimeout(3_000)
    await showTab(orcaPage, tabId)
    await waitForTerminalOutput(orcaPage, 'TICKS_DONE', 30_000)
    await assertInlineImagePixels(orcaPage, testInfo.outputPath('after-reveal.png'))
  })

  test('images painted while the pane was hidden appear on reveal', async ({
    orcaPage
  }, testInfo) => {
    const { worktreeId, tabId } = await startImageScript(orcaPage, imageThenTicksScript(3_000))
    await showOtherTab(orcaPage, worktreeId)
    // ast-grep-ignore: test-no-real-time-wait -- the images must paint while the pane is hidden; a hidden pane exposes nothing to poll.
    await orcaPage.waitForTimeout(6_000)
    await showTab(orcaPage, tabId)
    await waitForTerminalOutput(orcaPage, 'IMAGES_PAINTED', 30_000)
    await assertInlineImagePixels(orcaPage, testInfo.outputPath('hidden-paint.png'))
  })

  test('images survive a renderer reload that reattaches to the daemon session', async ({
    orcaPage
  }, testInfo) => {
    const { worktreeId, tabId } = await startImageScript(orcaPage, imageThenTicksScript(0))
    await waitForTerminalOutput(orcaPage, 'IMAGES_PAINTED', 30_000)
    await expect
      .poll(
        () =>
          orcaPage.evaluate(async (id) => {
            const session = await window.api.session.get()
            return Boolean(session.terminalLayoutsByTabId[id])
          }, tabId),
        { timeout: 10_000 }
      )
      .toBe(true)

    await orcaPage.reload()
    await waitForSessionReady(orcaPage)
    await orcaPage.evaluate(
      ({ worktree, tab }) => {
        const state = window.__store!.getState()
        state.setActiveWorktree(worktree)
        state.setActiveTab(tab)
      },
      { worktree: worktreeId, tab: tabId }
    )
    await waitForActiveTerminalManager(orcaPage, 30_000)
    await waitForTerminalOutput(orcaPage, 'IMAGES_PAINTED', 30_000)
    await assertInlineImagePixels(orcaPage, testInfo.outputPath('after-reload.png'))
  })

  test('a dozen images in scrollback all come back after a reveal restore', async ({
    orcaPage
  }, testInfo) => {
    const { worktreeId, tabId } = await startImageScript(
      orcaPage,
      base64Script(dozenImagesScript())
    )
    await waitForTerminalOutput(orcaPage, 'IMAGES_PAINTED', 60_000)
    await expect.poll(() => readImageCount(orcaPage), { timeout: 30_000 }).toBe(12)

    await showOtherTab(orcaPage, worktreeId)
    // ast-grep-ignore: test-no-real-time-wait -- output must arrive while the pane is hidden; a hidden pane exposes nothing to poll.
    await orcaPage.waitForTimeout(3_000)
    await showTab(orcaPage, tabId)
    await waitForTerminalOutput(orcaPage, 'TICKS_DONE', 30_000)
    await expect.poll(() => readImageCount(orcaPage), { timeout: 30_000 }).toBe(12)

    // The oldest image sits in scrollback; scrolling there must show it painted.
    await orcaPage.evaluate((id) => {
      const manager = window.__paneManagers?.get(id)
      manager?.getActivePane()?.terminal.scrollToTop()
    }, tabId)
    await orcaPage.screenshot({ path: testInfo.outputPath('dozen-scrolled-top.png') })
  })
})
