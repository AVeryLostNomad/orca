import { useAppStore } from '@/store'
import { subscribeAppStoreKeys } from '@/store/use-app-store-keys'
import { useCodeEditorThemeStore } from '@/store/appearance/code-editor-theme'
import {
  DEFAULT_EDITOR_THEME_DARK,
  DEFAULT_EDITOR_THEME_LIGHT,
  decodeLocalEditorThemeId,
  getBundledEditorTheme,
  isLocalEditorThemeId,
  monacoThemeNameForEditorTheme
} from './editor-theme-catalog'
import { getShikiHighlighter } from './shiki-highlighter'
import { applyShikiMonacoTheme } from './monaco-shiki-theme'
import { shikiThemeFromPluginMonacoTheme } from './plugin-editor-theme'
import { installShikiTokenization } from './register-shiki-languages'

type EditorThemeTarget = {
  monacoThemeName: string
  /** Panes around the code take this theme's background; plugin and built-in choices paint their own. */
  paintsSurface: boolean
  /** Resolves to the theme's name in the highlighter. */
  load: () => Promise<string>
}

const listeners = new Set<() => void>()
let controllerStarted = false
let applyGeneration = 0
let appliedMonacoThemeName = ''

function prefersDarkQuery(): MediaQueryList {
  return window.matchMedia('(prefers-color-scheme: dark)')
}

type AppTheme = 'system' | 'dark' | 'light'

function currentAppTheme(): AppTheme {
  return useAppStore.getState().settings?.theme ?? 'system'
}

function resolveIsDark(theme: AppTheme): boolean {
  return theme === 'dark' || (theme === 'system' && prefersDarkQuery().matches)
}

// Pre-apply (and load-failure) fallback: the stock Monaco themes match the
// pre-upgrade look, so first paint is never unstyled.
export function getMonacoThemeName(): string {
  return appliedMonacoThemeName || (resolveIsDark(currentAppTheme()) ? 'vs-dark' : 'vs')
}

export function subscribeMonacoThemeName(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function publishTheme(monacoThemeName: string, surface: string | undefined): void {
  // Why body: plugin app themes own the root's inline value and derive editor colors from it.
  if (surface) {
    document.body.style.setProperty('--editor-surface', surface)
  } else {
    document.body.style.removeProperty('--editor-surface')
  }
  appliedMonacoThemeName = monacoThemeName
  for (const listener of listeners) {
    listener()
  }
}

async function loadCatalogTheme(id: string): Promise<string> {
  const highlighter = await getShikiHighlighter()
  if (isLocalEditorThemeId(id)) {
    const localId = decodeLocalEditorThemeId(id)
    if (!localId) {
      throw new Error(`Malformed local editor theme id: ${id}`)
    }
    const shikiThemeName = monacoThemeNameForEditorTheme(id)
    if (!highlighter.getLoadedThemes().includes(shikiThemeName)) {
      const theme = await window.api.editorThemes.read(localId)
      highlighter.loadThemeSync({
        ...theme,
        // Why: entries without settings are legal in theme JSON but violate
        // shiki's normalized shape.
        tokenColors: (theme.tokenColors ?? []).filter((entry) => entry.settings),
        name: shikiThemeName
      } as Parameters<typeof highlighter.loadThemeSync>[0])
    }
    return shikiThemeName
  }
  const bundled = getBundledEditorTheme(id)
  if (!bundled) {
    throw new Error(`Unknown bundled editor theme: ${id}`)
  }
  if (!highlighter.getLoadedThemes().includes(id)) {
    const themeModule = await bundled.loadTheme()
    highlighter.loadThemeSync(themeModule.default)
  }
  return id
}

function catalogTarget(id: string, paintsSurface: boolean): EditorThemeTarget {
  return {
    monacoThemeName: monacoThemeNameForEditorTheme(id),
    paintsSurface,
    load: () => loadCatalogTheme(id)
  }
}

function defaultTarget(isDark: boolean): EditorThemeTarget {
  return catalogTarget(isDark ? DEFAULT_EDITOR_THEME_DARK : DEFAULT_EDITOR_THEME_LIGHT, false)
}

/** The chosen editor theme, else the plugin or app theme the editor follows, else VS Code's default. */
function selectedTarget(): EditorThemeTarget {
  const settings = useAppStore.getState().settings
  const isDark = resolveIsDark(currentAppTheme())
  const choice = isDark ? settings?.editorThemeDark : settings?.editorThemeLight
  if (choice === 'light' || choice === 'dark') {
    return defaultTarget(choice === 'dark')
  }
  if (choice && (isLocalEditorThemeId(choice) || getBundledEditorTheme(choice))) {
    return catalogTarget(choice, true)
  }
  // Unset is a profile from before the setting; null follows the app theme.
  const pluginTheme = choice === undefined ? null : useCodeEditorThemeStore.getState().monaco
  if (!pluginTheme) {
    return defaultTarget(isDark)
  }
  return {
    monacoThemeName: pluginTheme.name,
    paintsSurface: false,
    load: async () => {
      const highlighter = await getShikiHighlighter()
      if (!highlighter.getLoadedThemes().includes(pluginTheme.name)) {
        const isLight = pluginTheme.data.base === 'vs'
        const base = await loadCatalogTheme(
          isLight ? DEFAULT_EDITOR_THEME_LIGHT : DEFAULT_EDITOR_THEME_DARK
        )
        highlighter.loadThemeSync(
          shikiThemeFromPluginMonacoTheme(pluginTheme, highlighter.getTheme(base))
        )
      }
      return pluginTheme.name
    }
  }
}

async function applyTarget(target: EditorThemeTarget, isCurrent: () => boolean): Promise<void> {
  const shikiThemeName = await target.load()
  const { monaco } = await import('@/lib/editor/monaco/monaco-setup')
  if (!isCurrent()) {
    return
  }
  const themeData = await applyShikiMonacoTheme(monaco, shikiThemeName, target.monacoThemeName)
  if (!isCurrent()) {
    return
  }
  installShikiTokenization(monaco)
  publishTheme(
    target.monacoThemeName,
    target.paintsSurface ? themeData.colors['editor.background'] : undefined
  )
}

async function applyCurrentEditorTheme(): Promise<void> {
  const generation = ++applyGeneration
  const isCurrent = (): boolean => generation === applyGeneration
  const target = selectedTarget()
  try {
    await applyTarget(target, isCurrent)
  } catch (error) {
    console.warn(`Failed to apply editor theme ${target.monacoThemeName}`, error)
    if (!isCurrent()) {
      return
    }
    // The stored setting stays, so a reinstalled theme comes back by itself.
    publishTheme('', undefined)
    const fallback = defaultTarget(resolveIsDark(currentAppTheme()))
    if (fallback.monacoThemeName !== target.monacoThemeName) {
      await applyTarget(fallback, isCurrent).catch((fallbackError: unknown) => {
        console.warn('Failed to apply the default editor theme', fallbackError)
      })
    }
  }
}

function selectionKey(): string {
  const { monacoThemeName, paintsSurface } = selectedTarget()
  return `${monacoThemeName} ${paintsSurface}`
}

export function ensureEditorThemeController(): void {
  if (controllerStarted) {
    return
  }
  controllerStarted = true

  let lastKey = selectionKey()
  const applyWhenChanged = (): void => {
    const key = selectionKey()
    if (key !== lastKey) {
      lastKey = key
      void applyCurrentEditorTheme()
    }
  }
  subscribeAppStoreKeys(['settings'], applyWhenChanged)
  useCodeEditorThemeStore.subscribe(applyWhenChanged)
  prefersDarkQuery().addEventListener('change', applyWhenChanged)

  void applyCurrentEditorTheme()
}
