import type { Theme, ThemeSyntaxSettings } from '@pierre/highlights/core'
import {
  resolveTokenColorScope,
  type TokenColorRule
} from '@/lib/editor/appearance/plugin-monaco-token-rules'

// The scope a VS Code theme colors each Highlights token by, most specific first. A token whose
// scopes the theme leaves unset takes its dotted parent's style (`string.regex` → `string`).
const TOKEN_SCOPES: Record<string, readonly string[]> = {
  attribute: ['entity.other.attribute-name'],
  boolean: ['constant.language.boolean', 'constant.language'],
  comment: ['comment'],
  'comment.doc': ['comment.block.documentation'],
  constant: ['variable.other.constant', 'constant'],
  'constant.builtin': ['constant.language'],
  constructor: ['entity.name.type.class', 'entity.name.type', 'support.class'],
  'diff.minus': ['markup.deleted'],
  'diff.plus': ['markup.inserted'],
  emphasis: ['markup.italic'],
  'emphasis.strong': ['markup.bold'],
  enum: ['entity.name.type.enum', 'entity.name.type'],
  function: ['entity.name.function'],
  hint: ['comment'],
  keyword: ['keyword'],
  'keyword.control': ['keyword.control'],
  'keyword.declaration': ['storage.type', 'storage'],
  'keyword.import': ['keyword.control.import', 'keyword.control'],
  label: ['entity.name.label'],
  link_text: ['string.other.link', 'markup.underline.link'],
  link_uri: ['markup.underline.link', 'string.other.link'],
  'markup.strikethrough': ['markup.strikethrough'],
  namespace: ['entity.name.namespace', 'entity.name.type.module', 'entity.name.type'],
  number: ['constant.numeric'],
  operator: ['keyword.operator'],
  predictive: ['comment'],
  preproc: ['meta.preprocessor', 'keyword.control.directive', 'keyword.control'],
  property: ['variable.other.property', 'support.type.property-name', 'variable'],
  'property.json_key': ['support.type.property-name.json'],
  punctuation: ['punctuation'],
  'punctuation.bracket.html': ['punctuation.definition.tag'],
  'punctuation.bracket.jsx': ['punctuation.definition.tag'],
  'punctuation.list_marker': ['punctuation.definition.list.begin.markdown'],
  'punctuation.special': [
    'punctuation.definition.template-expression',
    'punctuation.section.embedded'
  ],
  selector: ['entity.name.tag.css', 'entity.name.tag'],
  'selector.class': ['entity.other.attribute-name.class.css', 'entity.other.attribute-name'],
  'selector.id': ['entity.other.attribute-name.id.css', 'entity.other.attribute-name'],
  'selector.pseudo': [
    'entity.other.attribute-name.pseudo-class.css',
    'entity.other.attribute-name'
  ],
  string: ['string'],
  'string.escape': ['constant.character.escape'],
  'string.regex': ['string.regexp'],
  'string.special': ['string.other'],
  'string.special.symbol': ['constant.other.symbol'],
  tag: ['entity.name.tag'],
  'tag.component.jsx': ['support.class.component'],
  'text.literal': ['markup.inline.raw'],
  title: ['markup.heading', 'entity.name.section'],
  type: ['entity.name.type', 'support.type', 'support.class'],
  'type.builtin': ['support.type.primitive', 'support.type'],
  'type.class': ['entity.name.type.class'],
  variable: ['variable.other.readwrite', 'variable'],
  'variable.parameter': ['variable.parameter'],
  'variable.special': ['variable.language'],
  variant: ['variable.other.enummember', 'constant']
}

export type TextMateTheme = {
  name: string
  type: 'light' | 'dark'
  colors: Readonly<Record<string, string>>
  /** Entries without a scope hold the theme's default colors. */
  tokenColors: readonly {
    scope?: string | readonly string[]
    settings?: { foreground?: string; background?: string; fontStyle?: string }
  }[]
}

function tokenStyle(
  rules: readonly TokenColorRule[],
  scopes: readonly string[]
): ThemeSyntaxSettings | undefined {
  let foreground: string | undefined
  let fontStyle: string | undefined
  for (const scope of scopes) {
    const resolved = resolveTokenColorScope(rules, scope)
    foreground ??= resolved.foreground
    fontStyle ??= resolved.fontStyle
  }
  if (foreground === undefined && !fontStyle) {
    return undefined
  }
  return {
    ...(foreground === undefined ? {} : { color: foreground }),
    ...(fontStyle?.includes('italic') ? { font_style: 'italic' } : {}),
    ...(fontStyle?.includes('bold') ? { font_weight: 700 } : {})
  }
}

/** A VS Code theme for Pierre's Highlights backend, which cannot match TextMate scopes itself. */
export function highlightsThemeFromTextMate(
  theme: TextMateTheme,
  baseSyntax?: Theme['style']['syntax']
): Theme {
  const rules: TokenColorRule[] = []
  let foreground: string | undefined = theme.colors['editor.foreground']
  let background: string | undefined = theme.colors['editor.background']
  for (const { scope, settings } of theme.tokenColors) {
    if (!settings) {
      continue
    }
    if (scope) {
      rules.push({ scope, settings })
    } else {
      foreground ??= settings.foreground
      background ??= settings.background
    }
  }
  const syntax: NonNullable<Theme['style']['syntax']> = { ...baseSyntax }
  for (const [token, scopes] of Object.entries(TOKEN_SCOPES)) {
    const style = tokenStyle(rules, scopes)
    if (style) {
      syntax[token] = style
    }
  }
  return {
    name: theme.name,
    appearance: theme.type,
    style: {
      ...theme.colors,
      ...(foreground ? { text: foreground, 'editor.foreground': foreground } : {}),
      ...(background ? { background, 'editor.background': background } : {}),
      syntax
    }
  }
}
