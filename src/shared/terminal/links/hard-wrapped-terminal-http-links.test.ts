import { describe, expect, it } from 'vitest'
import { buildHardWrappedHttpLogicalLineCandidates } from './hard-wrapped-terminal-http-links'
import { extractTerminalHttpLinks } from './terminal-http-url-extraction'
import type { TerminalLinkBufferLine } from './terminal-link-buffer'

function makeBufferLine(text: string): TerminalLinkBufferLine {
  const columns = Array.from({ length: text.length + 1 }, (_, index) => index)
  return {
    isWrapped: false,
    length: text.length,
    translateToString: (
      _trimRight?: boolean,
      startColumn = 0,
      endColumn = text.length,
      outColumns?: number[]
    ) => {
      outColumns?.push(...columns)
      return text.slice(startColumn, endColumn)
    }
  }
}

describe('hard-wrapped terminal HTTP links', () => {
  it('keeps a `#!/` route whole and trims a trailing `!` when the URL wraps inside a box frame', () => {
    const url = 'http://localhost:4200/#!/projects/42/settings/a!b'
    const width = 20
    const rowTexts = [url.slice(0, width), url.slice(width, width * 2), `${url.slice(width * 2)}!`]
    const rows = rowTexts.map((text) => makeBufferLine(`│ ${text.padEnd(width, ' ')} │`))

    const [candidate] = buildHardWrappedHttpLogicalLineCandidates(
      { getLine: (y) => rows[y] },
      rows.length
    )

    expect(candidate?.rows).toHaveLength(3)
    expect(extractTerminalHttpLinks(candidate?.text ?? '').map((link) => link.url)).toEqual([url])
  })

  it('reconstructs parenthesized URLs wrapped at the cell edge with trailing cell text', () => {
    const rows = [
      '│ Pixel 3D RPG Bundle      │ $24.99 │',
      '│ (https://ultimate-end.it │ $24.99 │',
      '│ ch.io/pixel-3d-rpg-bundl │        │',
      '│ e) by Ultimate_End       │        │',
      '├──────────────────────────┼────────┤',
      '│ (https://ultimate-end.it │ $9.99  │',
      '│ ch.io/frost) also sold   │        │',
      '├──────────────────────────┼────────┤',
      '│ (https://asset.store/env │ —      │',
      '│ ironments/pack-290451    │        │',
      '│ ) by August_9            │        │',
      '├──────────────────────────┼────────┤',
      '│ (https://asset.store/env │ —      │',
      '│ ironments/pack-7)        │        │'
    ].map(makeBufferLine)
    const urlAt = (y: number): string | undefined =>
      buildHardWrappedHttpLogicalLineCandidates({ getLine: (row) => rows[row] }, y + 1)[0]?.text

    expect(urlAt(3)).toBe('https://ultimate-end.itch.io/pixel-3d-rpg-bundle')
    expect(urlAt(6)).toBe('https://ultimate-end.itch.io/frost')
    expect(urlAt(9)).toBe('https://asset.store/environments/pack-290451')
    expect(urlAt(13)).toBe('https://asset.store/environments/pack-7')
  })

  it('does not join the next cell word when an unparenthesized URL ends near the edge', () => {
    const rows = ['│ https://a.example/path │', '│ more words here        │'].map(makeBufferLine)

    expect(
      buildHardWrappedHttpLogicalLineCandidates({ getLine: (y) => rows[y] }, 2)[0]?.text
    ).toBeUndefined()
  })
})
