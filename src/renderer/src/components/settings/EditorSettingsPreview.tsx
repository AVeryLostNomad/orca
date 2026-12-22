import type React from 'react'
import { useMemo, useState } from 'react'
import Editor from '@monaco-editor/react'
import '@/lib/editor/monaco/monaco-setup'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import { useEditorTypography } from '@/lib/editor/appearance/use-editor-typography'
import { useMonacoTheme } from '@/lib/editor/appearance/use-monaco-theme'
import { useTranslate } from '@/i18n/use-translate'
import { buildFileEditorWordWrapOptions } from '../editor/monaco/file-editor-word-wrap-options'
import { Label } from '../ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import { EDITOR_PREVIEW_SAMPLES, type EditorPreviewLanguageId } from './editor-preview-sample'

type EditorSettingsPreviewProps = {
  settings: GlobalSettings
}

export function EditorSettingsPreview({ settings }: EditorSettingsPreviewProps): React.JSX.Element {
  const t = useTranslate()
  const [sampleId, setSampleId] = useState<EditorPreviewLanguageId>('typescript')
  const monacoTheme = useMonacoTheme()
  const { fontFamily, fontSize, fontWeight, lineHeight, fontLigatures } = useEditorTypography()
  const sample =
    EDITOR_PREVIEW_SAMPLES.find((entry) => entry.id === sampleId) ?? EDITOR_PREVIEW_SAMPLES[0]
  const minimapEnabled = settings.editorMinimapEnabled
  const editorWordWrap = settings.editorWordWrap

  // Memoized so @monaco-editor/react calls updateOptions() only when a shown setting changes.
  const options = useMemo(
    () => ({
      readOnly: true,
      contextmenu: false,
      scrollBeyondLastLine: false,
      fontFamily,
      fontSize,
      fontWeight,
      lineHeight,
      fontLigatures,
      minimap: { enabled: minimapEnabled },
      ...buildFileEditorWordWrapOptions(editorWordWrap),
      lineNumbers: 'on' as const,
      renderLineHighlight: 'none' as const,
      overviewRulerLanes: 0,
      hideCursorInOverviewRuler: true,
      scrollbar: { alwaysConsumeMouseWheel: false }
    }),
    [fontFamily, fontSize, fontWeight, lineHeight, fontLigatures, minimapEnabled, editorWordWrap]
  )

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <Label className="text-xs font-medium text-muted-foreground">
          {t('auto.components.settings.EditorSettingsPreview.title', 'Preview')}
        </Label>
        <Select
          value={sample.id}
          onValueChange={(value) => setSampleId(value as EditorPreviewLanguageId)}
        >
          <SelectTrigger size="sm" className="h-7 w-36 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {EDITOR_PREVIEW_SAMPLES.map((entry) => (
              <SelectItem key={entry.id} value={entry.id} className="text-xs">
                {entry.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="h-[420px]" style={{ background: 'var(--editor-surface)' }}>
        <Editor
          key={sample.id}
          path={`orca-settings-preview.${sample.id}`}
          language={sample.language}
          value={sample.content}
          theme={monacoTheme}
          options={options}
        />
      </div>
    </div>
  )
}
