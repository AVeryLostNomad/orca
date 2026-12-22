import { readFileSync, realpathSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { expect, type ElectronApplication, type Page } from '@stablyai/playwright-test'
import { test } from './desktop/electron-fixtures/orca-app'
import {
  createRestartSession,
  attachRepoAndOpenTerminal
} from './desktop/electron-fixtures/orca-restart'
import {
  cleanupGoldenWorktree,
  createGoldenWorktree,
  GOLDEN_CHANGED_PATH,
  openGoldenSourceControl,
  seedGoldenSourceEdit
} from './golden-journeys/golden-source-control'
import { readWorkingDocument } from './editor/live-diff/editor-live-diff-lifetime'
import { waitForSessionReady } from './desktop/renderer-probes/store'

// A second draft with text of its own: an empty one alone could pass for text that was lost.
const SECOND_PATH = 'package.json'
const SECOND_DRAFT = 'draft typed in the combined diff'

/** The tab strip's tab of an edited file; main draws restored drafts as background tabs. */
async function editTabId(page: Page, worktreeId: string, filePath: string): Promise<string | null> {
  return page.evaluate(
    ({ worktreeId, filePath }) => {
      const state = window.__store!.getState()
      const file = state.openFiles.find(
        (entry) => entry.mode === 'edit' && entry.filePath === filePath
      )
      const tabs = state.unifiedTabsByWorktree[worktreeId] ?? []
      return tabs.find((tab) => tab.entityId === file?.id)?.id ?? null
    },
    { worktreeId, filePath }
  )
}

test('@golden recovers an empty combined-only draft after workspace switching and quit/relaunch', async ({
  testRepoPath
}, testInfo) => {
  // Spans workspace switches plus a full quit and relaunch of the app.
  test.setTimeout(240_000)
  const fixture = createGoldenWorktree(testRepoPath, 'combined-draft-restart')
  seedGoldenSourceEdit(fixture.worktreePath)
  const filePath = realpathSync(path.join(fixture.worktreePath, GOLDEN_CHANGED_PATH))
  const diskContent = readFileSync(filePath, 'utf8')
  const secondPath = realpathSync(path.join(fixture.worktreePath, SECOND_PATH))
  writeFileSync(secondPath, `${readFileSync(secondPath, 'utf8').trimEnd()}\n\n`)
  const secondDiskContent = readFileSync(secondPath, 'utf8')
  const session = createRestartSession(testInfo)
  let app: ElectronApplication | null = null

  try {
    const first = await session.launch()
    app = first.app
    await waitForSessionReady(first.page)
    await attachRepoAndOpenTerminal(first.page, testRepoPath)
    await openGoldenSourceControl(first.page, testRepoPath, fixture)
    const { worktreeId, otherId } = await first.page.evaluate((root) => {
      const state = window.__store!.getState()
      const worktreeId = state.activeWorktreeId
      const other = Object.values(state.worktreesByRepo)
        .flat()
        .find((worktree) => worktree.isMainWorktree)
      if (!worktreeId || !other || other.id === worktreeId) {
        throw new Error('Missing distinct workspaces for draft recovery')
      }
      state.openAllDiffs(worktreeId, root, undefined, 'unstaged')
      return { worktreeId, otherId: other.id }
    }, fixture.worktreePath)

    const section = (relativePath: string) =>
      first.page
        .locator('[data-combined-diff-section-row]')
        .filter({ hasText: path.basename(relativePath) })
        .locator('.monaco-editor')
    const secondModified = section(SECOND_PATH)
    await expect(secondModified).toBeVisible({ timeout: 30_000 })
    await secondModified.click()
    await first.page.keyboard.press(
      process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End'
    )
    await first.page.keyboard.insertText(SECOND_DRAFT)
    await expect
      .poll(() => readWorkingDocument(first.page, secondPath))
      .toMatchObject({ content: expect.stringContaining(SECOND_DRAFT), isDirty: true })
    const secondDraft = (await readWorkingDocument(first.page, secondPath))!.content!

    const modified = section(GOLDEN_CHANGED_PATH)
    await expect(modified).toBeVisible({ timeout: 30_000 })
    await modified.click()
    await first.page.keyboard.press('ControlOrMeta+A')
    await first.page.keyboard.press('Backspace')
    await expect
      .poll(() => readWorkingDocument(first.page, filePath))
      .toMatchObject({
        content: '',
        isDirty: true,
        loadState: 'ready'
      })
    expect(
      await first.page.evaluate(
        (id) =>
          window
            .__store!.getState()
            .openFiles.filter((file) => file.worktreeId === id && file.mode === 'edit').length,
        worktreeId
      )
    ).toBe(0)
    expect(readFileSync(filePath, 'utf8')).toBe(diskContent)

    await first.page.locator(`[role="option"][data-worktree-id="${otherId}"]`).click()
    await expect
      .poll(() => first.page.evaluate(() => window.__store!.getState().activeWorktreeId))
      .toBe(otherId)
    await first.page.locator(`[role="option"][data-worktree-id="${worktreeId}"]`).click()
    await expect(modified).toBeVisible({ timeout: 30_000 })
    await expect
      .poll(() => readWorkingDocument(first.page, filePath))
      .toMatchObject({ content: '', isDirty: true })
    expect(readFileSync(filePath, 'utf8')).toBe(diskContent)

    await session.close(app)
    app = null
    const second = await session.launch()
    app = second.app
    await waitForSessionReady(second.page)
    await expect(
      second.page.locator(`[role="option"][data-worktree-id="${worktreeId}"]`)
    ).toHaveAttribute('aria-current', 'page', { timeout: 30_000 })
    // Both drafts are back before anything is opened, each in a dirty background tab of its file.
    for (const [draftPath, content] of [
      [filePath, ''],
      [secondPath, secondDraft]
    ] as const) {
      await expect
        .poll(() => readWorkingDocument(second.page, draftPath), { timeout: 30_000 })
        .toMatchObject({ content, isDirty: true })
      await expect
        .poll(() => editTabId(second.page, worktreeId, draftPath), { timeout: 30_000 })
        .not.toBeNull()
      const tab = second.page.locator(
        `[data-tab-id="${await editTabId(second.page, worktreeId, draftPath)}"]`
      )
      await expect(tab).toBeVisible()
      await expect(tab).toHaveAttribute('data-active', 'false')
    }
    await second.page
      .locator(`[data-tab-id="${await editTabId(second.page, worktreeId, secondPath)}"]`)
      .click()
    await expect(second.page.locator('.monaco-editor').first()).toContainText(SECOND_DRAFT, {
      timeout: 30_000
    })
    expect(readFileSync(secondPath, 'utf8')).toBe(secondDiskContent)

    await second.page
      .locator(`[data-tab-id="${await editTabId(second.page, worktreeId, filePath)}"]`)
      .click()
    await expect(second.page.locator('.editor-header-path').first()).toHaveAttribute(
      'title',
      filePath.replaceAll('\\', '/')
    )
    const ordinary = second.page.locator('.monaco-editor').first()
    await expect(ordinary).toBeVisible({ timeout: 30_000 })
    await expect
      .poll(() => readWorkingDocument(second.page, filePath))
      .toMatchObject({
        content: '',
        isDirty: true,
        loadState: 'ready'
      })
    expect(readFileSync(filePath, 'utf8')).toBe(diskContent)
    await ordinary.click()
    await second.page.keyboard.press('ControlOrMeta+S')
    await expect.poll(() => readFileSync(filePath, 'utf8')).toBe('')
    await expect
      .poll(() => readWorkingDocument(second.page, filePath))
      .toMatchObject({ content: '', isDirty: false })
    await second.page.screenshot({
      path: testInfo.outputPath('recovered-empty-combined-draft.png')
    })
  } finally {
    if (app) {
      await session.close(app).catch(() => undefined)
    }
    await session.dispose()
    cleanupGoldenWorktree(testRepoPath, fixture)
  }
})
