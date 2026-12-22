import { closeTestStores, createStore, testState, writeDataFile } from '../persistence-test-harness'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { getDefaultPersistedState } from '../../../shared/orca-profiles/constants'

vi.mock('electron', () => ({
  app: { getPath: () => testState.dir },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (plaintext: string) => Buffer.from(plaintext, 'utf-8'),
    decryptString: (ciphertext: Buffer) => ciphertext.toString('utf-8')
  }
}))
vi.mock('../../telemetry/client', () => ({ track: vi.fn() }))

beforeEach(() => {
  testState.dir = mkdtempSync(join(tmpdir(), 'orca-editor-theme-'))
})

afterEach(async () => {
  await closeTestStores()
  rmSync(testState.dir, { recursive: true, force: true })
})

it('keeps bundled, local, plugin and built-in editor themes across load, write and restart', async () => {
  const local = 'local:vscode:pub.name-1.2.3:Monokai%3A%20Classic'
  const defaults = getDefaultPersistedState(testState.dir)
  writeDataFile({
    ...defaults,
    settings: { ...defaults.settings, editorThemeDark: 'dracula', editorThemeLight: local }
  })
  const first = await createStore()
  expect(first.getSettings()).toMatchObject({ editorThemeDark: 'dracula', editorThemeLight: local })

  first.updateSettings({ editorThemeLight: 'plugin:acme.themes/dawn' })
  await first.flushPendingOrThrowAsync()
  await closeTestStores()
  const second = await createStore()
  expect(second.getSettings()).toMatchObject({
    editorThemeDark: 'dracula',
    editorThemeLight: 'plugin:acme.themes/dawn'
  })

  second.updateSettings({ editorThemeDark: null, editorThemeLight: 'plugin:not a content id' })
  expect(second.getSettings()).toMatchObject({ editorThemeDark: null, editorThemeLight: null })
})
