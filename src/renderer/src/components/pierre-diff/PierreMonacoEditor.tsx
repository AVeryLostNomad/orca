import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { FileDiff as NativeFileDiff } from '@pierre/diffs'
import type { editor } from 'monaco-editor'
import { monacoTypographyOptions } from '@/lib/editor/appearance/editor-typography'
import { useEditorTypography } from '@/lib/editor/appearance/use-editor-typography'
import { useMonacoTheme } from '@/lib/editor/appearance/use-monaco-theme'
import { useLspForEditor } from '@/lib/lsp/use-lsp-for-editor'
import { monaco } from '@/lib/editor/monaco/monaco-setup'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { WorkingDocumentId } from '@/store/slices/editor/working-document'
import {
  acquireWorkingDocumentModel,
  attachWorkingDocumentEditor
} from '../editor/working-document-model'
import {
  installEditorAddReviewNoteShortcut,
  installEditorSaveShortcut,
  installMonacoEditorFindShortcut
} from '../editor/commands/editor-shortcuts'
import { resolveDiffCommentShortcutTarget } from '../diff-comments/diff-comment-add-note-shortcut'
import type { DiffCommentLineTarget } from '../diff-comments/diff-comment-line-range'
import { EditorLspStatusChip } from '../editor/EditorLspStatusChip'
import { buildEditorUnicodeHighlightOptions } from '../editor/monaco/editor-unicode-highlight-options'
import { monacoFindOptions } from '../editor/monaco/monaco-find-options'
import { isLinuxUserAgent } from '@/app-shell/platform/user-agent-platform'
import type { PierreDiffAnnotationData } from './pierre-diff-comment-annotations'
import { pierreDiffLineHeight } from './pierre-diff-theme'
import { installPierreMonacoProjection } from './pierre-monaco-projection'
import { installPierreMonacoWidgetKeybindings } from './pierre-monaco-widget-keybindings'

let nextSurfaceId = 0

export type PierreMonacoEditorProps = {
  workingDocumentId: WorkingDocumentId
  host: HTMLElement
  nativeFileDiff: NativeFileDiff<PierreDiffAnnotationData>
  onSave?: (content: string) => Promise<boolean>
  onAddNote?: (target: DiffCommentLineTarget) => boolean
}

/**
 * An editable Monaco surface projected over Pierre's rendered modified lines.
 * The retained working-document model remains the sole text and undo authority;
 * Pierre stays responsible for its headers, baseline, deleted rows, and comments.
 */
export function PierreMonacoEditor({
  workingDocumentId,
  host,
  nativeFileDiff,
  onSave,
  onAddNote
}: PierreMonacoEditorProps) {
  const workingDocument = useAppStoreKey(
    'workingDocuments',
    (documents) => documents[workingDocumentId]
  )
  const primarySelectionPaste = useAppStoreKey(
    'settings',
    (settings) => settings?.primarySelectionMiddleClickPaste
  )
  const typography = useEditorTypography('diff')
  const monacoThemeName = useMonacoTheme()
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  const [statusHost, setStatusHost] = useState<HTMLElement | null>(null)
  const [mountedEditor, setMountedEditor] = useState<editor.IStandaloneCodeEditor | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const editorRef = useRef<editor.IStandaloneCodeEditor | null>(null)
  const onSaveRef = useRef(onSave)
  onSaveRef.current = onSave
  const onAddNoteRef = useRef(onAddNote)
  onAddNoteRef.current = onAddNote

  const ready =
    workingDocument?.loadState === 'ready' &&
    workingDocument.content !== undefined &&
    workingDocument.writable === true
  const filePath = workingDocument?.target.filePath ?? ''
  const language = workingDocument?.target.language ?? 'plaintext'
  const worktreeId = workingDocument?.target.worktreeId

  useEffect(() => {
    monaco.editor.setTheme(monacoThemeName)
  }, [monacoThemeName])

  // Why: native Pierre's post-render host is recreated as it virtualizes. The
  // overlay moves with its newest host without replacing the retained Monaco model.
  useLayoutEffect(() => {
    const parent = host.parentElement
    if (!parent) {
      return
    }
    const overlay =
      containerRef.current ??
      (() => {
        const element = document.createElement('div')
        element.className = 'pierre-monaco-editor-overlay'
        element.dataset.testid = 'pierre-monaco-editor'
        containerRef.current = element
        return element
      })()
    if (overlay.parentElement !== parent) {
      parent.append(overlay)
    }
    setContainer(overlay)
    setStatusHost(parent)
  }, [host])

  useEffect(
    () => () => {
      containerRef.current?.remove()
      containerRef.current = null
    },
    []
  )

  useLayoutEffect(() => {
    if (!container || !ready) {
      return
    }
    const model = acquireWorkingDocumentModel(workingDocumentId)
    // Completion/hover widgets must escape the projected code-column clip.
    const widgetRoot = document.createElement('div')
    widgetRoot.className = 'monaco-editor'
    widgetRoot.dataset.pierreMonacoWidgets = ''
    document.body.append(widgetRoot)
    const editorInstance = monaco.editor.create(container, {
      model,
      automaticLayout: false,
      contextmenu: true,
      cursorSmoothCaretAnimation: 'off',
      dropIntoEditor: { enabled: false },
      find: monacoFindOptions,
      fixedOverflowWidgets: true,
      overflowWidgetsDomNode: widgetRoot,
      folding: false,
      glyphMargin: false,
      lineDecorationsWidth: 0,
      lineNumbers: 'off',
      minimap: { enabled: false },
      padding: { top: 0, bottom: 0 },
      readOnly: false,
      renderLineHighlight: 'none',
      scrollbar: {
        horizontal: 'hidden',
        vertical: 'hidden',
        handleMouseWheel: false,
        alwaysConsumeMouseWheel: false
      },
      scrollBeyondLastLine: false,
      smoothScrolling: false,
      stickyScroll: { enabled: false },
      tabSize: 2,
      'semanticHighlighting.enabled': true
    })
    const detachSurface = attachWorkingDocumentEditor(
      workingDocumentId,
      `pierre-monaco:${++nextSurfaceId}`
    )
    const disposeSaveShortcut = installEditorSaveShortcut(
      editorInstance.getContainerDomNode(),
      () => {
        void onSaveRef.current?.(model.getValue())
      }
    )
    const disposeFindShortcut = installMonacoEditorFindShortcut(editorInstance)
    const disposeAddNoteShortcut = installEditorAddReviewNoteShortcut(
      editorInstance.getContainerDomNode(),
      () => {
        const target = resolveDiffCommentShortcutTarget(editorInstance.getSelection(), null)
        return target !== null && onAddNoteRef.current?.(target) === true
      }
    )
    const disposeWidgetKeybindings = installPierreMonacoWidgetKeybindings(
      widgetRoot,
      editorInstance
    )

    editorRef.current = editorInstance
    container.dataset.pierreMonacoReady = 'true'
    setMountedEditor(editorInstance)
    return () => {
      container.dataset.pierreMonacoReady = 'false'
      setMountedEditor(null)
      disposeAddNoteShortcut()
      disposeFindShortcut()
      disposeSaveShortcut()
      disposeWidgetKeybindings()
      detachSurface()
      editorInstance.dispose()
      widgetRoot.remove()
      if (editorRef.current === editorInstance) {
        editorRef.current = null
      }
    }
  }, [container, ready, workingDocumentId])

  useLayoutEffect(() => {
    const editorInstance = mountedEditor
    if (!editorInstance) {
      return
    }
    editorInstance.updateOptions({
      ...monacoTypographyOptions(typography),
      lineHeight: pierreDiffLineHeight(typography),
      selectionClipboard: primarySelectionPaste ?? isLinuxUserAgent(),
      unicodeHighlight: buildEditorUnicodeHighlightOptions(language)
    })
  }, [mountedEditor, typography, primarySelectionPaste, language])

  const lspStatus = useLspForEditor({
    mountedEditor,
    filePath,
    language,
    worktreeId,
    documentId: workingDocumentId
  })

  useLayoutEffect(() => {
    if (!mountedEditor || !container) {
      return
    }
    return installPierreMonacoProjection({
      editor: mountedEditor,
      host,
      nativeFileDiff,
      container
    })
  }, [container, typography, host, mountedEditor, nativeFileDiff])

  return statusHost ? createPortal(<EditorLspStatusChip status={lspStatus} />, statusHost) : null
}
