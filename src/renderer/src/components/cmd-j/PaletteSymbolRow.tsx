import type { DocumentSymbolKindName } from '@/lib/editor/navigation/tree-sitter-document-queries'
import type { WorkspaceSymbolHit } from '@/lib/editor/navigation/workspace-symbol-resolver'

const KIND_BADGE: Record<DocumentSymbolKindName, string> = {
  function: 'fn',
  method: 'method',
  class: 'class',
  interface: 'iface',
  enum: 'enum',
  struct: 'struct',
  type: 'type',
  module: 'mod',
  property: 'prop',
  constant: 'const',
  variable: 'var'
}

/** A workspace symbol in the command bar's file mode, found by a query starting with #. */
export function PaletteSymbolRow({ hit }: { hit: WorkspaceSymbolHit }): React.JSX.Element {
  return (
    <div className="flex w-full min-w-0 items-center gap-2 px-3 py-1">
      <span className="shrink-0 rounded border border-border/60 bg-muted/50 px-1.5 py-0.5 font-mono text-[10px] leading-none text-muted-foreground">
        {KIND_BADGE[hit.kind]}
      </span>
      <span className="min-w-0 shrink-0 truncate font-medium text-foreground">{hit.name}</span>
      <span className="min-w-0 truncate text-xs text-muted-foreground">
        {hit.relativePath}:{hit.line}
      </span>
    </div>
  )
}
