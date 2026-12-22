import type * as Monaco from 'monaco-editor'
import type { Theme, ThemeSyntaxSettings } from '@pierre/highlights/core'
import { PIERRE_TOKEN_PREFIX } from '../editor/appearance/plugin-monaco-token-rules'

type ThemeRule = Monaco.editor.ITokenThemeRule
type ThemeBase = 'light' | 'dark'

/** Dark+ / Light+ markdown rules, the colors the stock Dark and Light editors show. */
export type BuiltInMarkdownRules = { rules: ThemeRule[]; plainForeground: string }

/**
 * TextMate scopes shared by Markdown, its fenced code blocks and editor syntax overlays.
 * Prefixing with `md.` lets both Dark+/Light+ and VS Code plugin themes style every token via Monaco's
 * dotted-prefix rule matching.
 */
export const PIERRE_TOKEN_TO_SCOPE: ReadonlyMap<string, string> = new Map([
  // Markdown prose & structure
  ['title', 'markup.heading'],
  ['emphasis', 'markup.italic'],
  ['emphasis.strong', 'markup.bold'],
  ['emphasis.strong.italic', 'markup.bold.italic'],
  ['markup.strikethrough', 'markup.strikethrough'],
  ['text.literal', 'markup.inline.raw'],
  ['link_text', 'string.other.link.title.markdown'],
  ['link_uri', 'markup.underline.link'],
  ['punctuation.list_marker', 'punctuation.definition.list.begin.markdown'],
  ['punctuation.markup', 'markup.quote'],
  // Embedded code & YAML frontmatter
  ['comment', 'comment'],
  ['comment.doc', 'comment'],
  ['string', 'string'],
  ['string.escape', 'constant.character.escape'],
  ['string.regex', 'string.regexp'],
  ['string.special', 'string'],
  ['string.special.symbol', 'string'],
  ['number', 'constant.numeric'],
  ['boolean', 'constant.language'],
  ['constant.builtin', 'constant.language'],
  ['constant', 'variable.other.constant'],
  ['variant', 'variable.other.constant'],
  ['keyword', 'keyword'],
  ['keyword.declaration', 'storage.type'],
  ['keyword.control', 'keyword.control'],
  ['keyword.import', 'keyword.control'],
  ['keyword.operator', 'keyword.operator'],
  ['keyword.jsdoc', 'storage.type.class.jsdoc'],
  ['preproc', 'meta.preprocessor'],
  ['operator', 'keyword.operator'],
  ['function', 'entity.name.function'],
  ['function.definition', 'entity.name.function'],
  ['function.method', 'entity.name.function'],
  ['constructor', 'entity.name.function'],
  ['type', 'entity.name.type'],
  ['type.builtin', 'entity.name.type'],
  ['type.class', 'entity.name.type'],
  ['type.jsdoc', 'entity.name.type'],
  ['enum', 'entity.name.type'],
  ['namespace', 'entity.name.type'],
  ['variable', 'variable'],
  ['variable.jsdoc', 'variable'],
  ['variable.parameter', 'variable.parameter'],
  ['variable.special', 'variable.language'],
  ['property', 'support.type.property-name'],
  ['property.json_key', 'support.type.property-name'],
  ['label', 'entity.name.label'],
  ['tag', 'entity.name.tag'],
  ['tag.jsx', 'entity.name.tag'],
  ['tag.component.jsx', 'support.class.component'],
  ['tag.doctype', 'meta.tag.sgml'],
  ['attribute', 'entity.other.attribute-name'],
  ['attribute.jsx', 'entity.other.attribute-name'],
  ['selector', 'entity.other.attribute-name.class.css'],
  ['selector.class', 'entity.other.attribute-name.class.css'],
  ['selector.id', 'entity.other.attribute-name.id.css'],
  ['selector.pseudo', 'entity.other.attribute-name.pseudo-class.css'],
  ['punctuation.special', 'punctuation.section.embedded'],
  ['punctuation.bracket.html', 'punctuation.definition.tag'],
  ['punctuation.bracket.jsx', 'punctuation.definition.tag'],
  ['punctuation.delimiter.html', 'punctuation.definition.tag'],
  ['punctuation.delimiter.jsx', 'punctuation.definition.tag'],
  ['diff.plus', 'markup.inserted'],
  ['diff.minus', 'markup.deleted']
])

const FONT_STYLE_OVERRIDES: Readonly<Record<string, string>> = {
  'emphasis.strong.italic': 'bold italic',
  'markup.strikethrough': 'strikethrough',
  link_uri: 'underline'
}

const loaded: Partial<Record<ThemeBase, Promise<BuiltInMarkdownRules>>> = {}

/** `#rrggbb` for an opaque `#rrggbb` / `#rrggbbff`, as Monaco reads a rule color; else null. */
function opaqueHex(value: string | undefined): string | null {
  const match = /^#([0-9a-f]{6})(?:ff)?$/i.exec(value ?? '')
  return match ? `#${match[1].toLowerCase()}` : null
}

function resolveSyntaxEntry(
  syntax: Readonly<Record<string, string | ThemeSyntaxSettings>>,
  tokenName: string
): ThemeSyntaxSettings | undefined {
  for (let end = tokenName.length; end > 0; end = tokenName.lastIndexOf('.', end - 1)) {
    const entry = syntax[tokenName.slice(0, end)]
    if (entry !== undefined) {
      return typeof entry === 'string' ? { color: entry } : entry
    }
  }
  return undefined
}

function toMonacoFontStyle(
  tokenName: string,
  entry: ThemeSyntaxSettings | undefined
): string | undefined {
  const override = FONT_STYLE_OVERRIDES[tokenName]
  if (override) {
    return override
  }
  const styles: string[] = []
  if (entry?.font_style === 'italic') {
    styles.push('italic')
  }
  if (entry?.font_weight !== undefined && entry.font_weight >= 600) {
    styles.push('bold')
  }
  return styles.length > 0 ? styles.join(' ') : undefined
}

export function buildMarkdownRulesFromPierreTheme(theme: Theme): BuiltInMarkdownRules {
  const syntax = theme.style.syntax ?? {}
  const plainForeground = opaqueHex(theme.style['editor.foreground']) ?? ''
  const seen = new Set<string>()
  const rules: ThemeRule[] = []

  // The editor emits a more specific scope for primitive types than Markdown fences.
  for (const [pierreToken, tmScope] of [
    ...PIERRE_TOKEN_TO_SCOPE,
    ['type.builtin', 'support.type.primitive']
  ]) {
    const token = `${PIERRE_TOKEN_PREFIX}${tmScope}`
    if (seen.has(token)) {
      continue
    }
    const entry = resolveSyntaxEntry(syntax, pierreToken)
    const foreground = opaqueHex(entry?.color) ?? undefined
    const fontStyle = toMonacoFontStyle(pierreToken, entry)
    if (foreground === undefined && fontStyle === undefined) {
      continue
    }
    seen.add(token)
    rules.push({
      token,
      ...(foreground !== undefined ? { foreground } : {}),
      ...(fontStyle !== undefined ? { fontStyle } : {})
    })
  }
  return { rules, plainForeground }
}

export function loadBuiltInMarkdownRules(base: ThemeBase): Promise<BuiltInMarkdownRules> {
  loaded[base] ??= (
    base === 'dark'
      ? import('@pierre/highlights/themes/dark-plus')
      : import('@pierre/highlights/themes/light-plus')
  ).then(({ default: theme }) => buildMarkdownRulesFromPierreTheme(theme))
  loaded[base].catch(() => {
    // Why: a failed chunk load must not stick; the next theme definition retries.
    delete loaded[base]
  })
  return loaded[base]
}

let stockThemes: Promise<void> | undefined

export function ensurePierreThemes(monaco: {
  editor: Pick<typeof Monaco.editor, 'defineTheme'>
}): Promise<void> {
  stockThemes ??= Promise.all([loadBuiltInMarkdownRules('dark'), loadBuiltInMarkdownRules('light')])
    .then(([dark, light]) => {
      for (const [base, theme] of [
        ['vs-dark', dark],
        ['vs', light]
      ] as const) {
        monaco.editor.defineTheme(base, { base, inherit: true, rules: theme.rules, colors: {} })
      }
    })
    .catch((error: unknown) => {
      stockThemes = undefined
      throw error
    })
  return stockThemes
}
