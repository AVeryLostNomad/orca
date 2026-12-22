import { useCallback, useLayoutEffect, useRef } from 'react'
import type { OnMount } from '@monaco-editor/react'
import { useAppStore } from '@/store/index'
import { registerFileSearchSelectedTextProvider } from '@/lib/files/search/file-search-selection'
import { syncContentOnMount } from '../model-lifetime/buffer-text/monaco-content-sync'
import { toEditorModelUri } from '../model-lifetime/identity/editor-model-uri'
import { withProgrammaticContentSync } from '../model-lifetime/buffer-text/monaco-programmatic-sync'
import { createMarkdownDocLinkDecorationController } from '../markdown-source-tools/monaco/monaco-markdown-doc-link-decorations'
import { ensureMarkdownDocCompletionProvider } from '../markdown-source-tools/monaco/monaco-markdown-doc-completions'
import { clampMonacoAutoHeight } from './monaco-auto-height'
import { installMonacoE2EProbe } from './monaco-e2e-probe'
import { modelRevealPosition } from './monaco-reveal-range'
import { useEditorAutoFocusOwnerRef } from '../commands/editor-command-owner-context'
import { installMonacoEditorInputBindings } from './monaco-editor-input-bindings'
import type { MonacoEditorMountParams } from './monaco-editor-mount-params'
import {
  installMonacoViewStateTracking,
  resolveMountedEditorAutoFocus,
  restoreMonacoViewState
} from './monaco-view-state-persistence'

function ignoreCursorLine(): void {}

// Read changing inputs through refs so retained Monaco listeners do not require remounts.
export function useMonacoEditorMount(params: MonacoEditorMountParams): OnMount {
  const {
    registryManaged,
    fileId,
    filePath,
    modelOwnerKey,
    viewStateKey,
    viewStateId,
    passiveMirror = false,
    worktreeId,
    autoHeight,
    autoHeightLineHeight,
    editorRef,
    editorContainerRef,
    languageRef,
    propsRef,
    readOnlyRef,
    scrollThrottleTimerRef,
    unregisterFileSearchSelectionRef,
    setMountedEditor,
    setAutoHeightContentHeight,
    setEditorCursorLine,
    setupCopy,
    queueReveal,
    contentSync: {
      contentRef,
      lastSyncedContentRef,
      contentSyncModeRef,
      isApplyingProgrammaticContentRef
    },
    decorations: {
      markdownDocLinkDecorationsRef,
      conflictDecorationsRef,
      updateMarkdownCompletionDocuments
    },
    annotations: {
      commentPopoverRef,
      shouldShowMarkdownAnnotationsRef,
      setCommentPopover,
      setSelectionAnnotationTarget
    },
    gutterMenu: {
      setGutterMenuOpen,
      setGutterMenuPoint,
      setGutterMenuLine,
      setGutterMenuSelection
    },
    askAgent: { setAskAgentTarget }
  } = params
  // Why: retained listeners must follow committed ownership, never an abandoned render.
  const fileIdRef = useRef(fileId)
  const autoFocusOwnerRef = useEditorAutoFocusOwnerRef()
  useLayoutEffect(() => {
    fileIdRef.current = fileId
  }, [fileId])

  return useCallback<OnMount>(
    (editorInstance, monaco) => {
      editorRef.current = editorInstance
      setMountedEditor(editorInstance)
      const uninstallE2EProbe = installMonacoE2EProbe(editorInstance, filePath)
      let autoHeightSub: { dispose: () => void } | null = null
      let autoHeightFrame: number | null = null
      const updateAutoHeight = (): void => {
        if (!autoHeight) {
          return
        }
        if (autoHeightFrame !== null) {
          return
        }
        autoHeightFrame = window.requestAnimationFrame(() => {
          autoHeightFrame = null
          setAutoHeightContentHeight(
            clampMonacoAutoHeight(
              Math.ceil(editorInstance.getContentHeight()) + 1,
              autoHeightLineHeight
            )
          )
        })
      }
      if (autoHeight) {
        updateAutoHeight()
        autoHeightSub = editorInstance.onDidContentSizeChange(updateAutoHeight)
      }
      markdownDocLinkDecorationsRef.current?.dispose()
      const markdownDocLinkDecorations = createMarkdownDocLinkDecorationController(
        editorInstance,
        () => languageRef.current
      )
      markdownDocLinkDecorationsRef.current = markdownDocLinkDecorations
      ensureMarkdownDocCompletionProvider(monaco)
      updateMarkdownCompletionDocuments()

      // Why: see contentRef — reconcile the retained model to the current prop before user interaction (surfaces
      // changes made while unmounted). A working document's model follows the document by itself.
      if (!registryManaged) {
        const modelKey = toEditorModelUri(filePath, modelOwnerKey)
        withProgrammaticContentSync(modelKey, isApplyingProgrammaticContentRef, () => {
          const mode = contentSyncModeRef.current
          const didSync = syncContentOnMount(editorInstance, contentRef.current, mode, undefined, {
            diskText: mode === 'undoable'
          })
          if (didSync) {
            lastSyncedContentRef.current = contentRef.current
          }
        })
      }

      setupCopy(editorInstance, monaco, filePath, propsRef)
      unregisterFileSearchSelectionRef.current?.()
      unregisterFileSearchSelectionRef.current = registerFileSearchSelectedTextProvider(() => {
        if (!editorInstance.hasTextFocus()) {
          return null
        }
        const model = editorInstance.getModel()
        const selection = editorInstance.getSelection()
        if (!model || !selection || selection.isEmpty()) {
          return null
        }
        // Why: Monaco selections live in its text model, not the DOM selection API that app shortcuts read.
        return model.getValueInRange(selection)
      })

      const { disposeInputBindings } = installMonacoEditorInputBindings({
        editorInstance,
        worktreeId,
        passiveMirror,
        editorContainerRef,
        propsRef,
        readOnlyRef,
        commentPopoverRef,
        shouldShowMarkdownAnnotationsRef,
        setCommentPopover,
        setSelectionAnnotationTarget,
        setAskAgentTarget
      })

      const { cursorPositionSub, scrollStateSub } = installMonacoViewStateTracking({
        editorInstance,
        fileIdRef,
        viewStateKey,
        scrollThrottleTimerRef,
        setEditorCursorLine: passiveMirror ? ignoreCursorLine : setEditorCursorLine
      })

      const gutterMouseDownSub = editorInstance.onMouseDown((e) => {
        if (
          e.event.rightButton &&
          e.target.type === monaco.editor.MouseTargetType.GUTTER_LINE_NUMBERS
        ) {
          e.event.preventDefault()
          e.event.stopPropagation()
          const line = e.target.position?.lineNumber ?? 1
          setGutterMenuSelection(editorInstance.getSelection())
          editorInstance.setPosition({ lineNumber: line, column: 1 })
          setGutterMenuLine(line)
          setGutterMenuPoint({ x: e.event.posx, y: e.event.posy })
          setGutterMenuOpen(true)
        }
      })

      editorInstance.onDidDispose(() => {
        cursorPositionSub.dispose()
        scrollStateSub.dispose()
        gutterMouseDownSub.dispose()
        disposeInputBindings()
        autoHeightSub?.dispose()
        if (autoHeightFrame !== null) {
          window.cancelAnimationFrame(autoHeightFrame)
          autoHeightFrame = null
        }
        conflictDecorationsRef.current?.clear()
        conflictDecorationsRef.current = null
        markdownDocLinkDecorations.dispose()
        if (markdownDocLinkDecorationsRef.current === markdownDocLinkDecorations) {
          markdownDocLinkDecorationsRef.current = null
        }
        uninstallE2EProbe()
        editorRef.current = null
        setMountedEditor(null)
        setCommentPopover(null)
        setAskAgentTarget(null)
      })

      const reveal = passiveMirror ? null : useAppStore.getState().pendingEditorReveal
      // Why: scope reveal consumption to the destination file, or the previously mounted editor clears it before openFile switches tabs.
      const revealMatchesEditor = reveal?.fileId
        ? reveal.fileId === fileId
        : reveal?.filePath === filePath
      const revealTargetsSelf = Boolean(
        reveal && revealMatchesEditor && (!reveal.viewStateId || reveal.viewStateId === viewStateId)
      )
      if (revealTargetsSelf && reveal?.canApply?.() === false) {
        restoreMonacoViewState(editorInstance, viewStateKey, () => false)
        return
      }
      const canFocus = resolveMountedEditorAutoFocus({
        fileId,
        worktreeId,
        viewStateId,
        suppressedBySiblingReveal: Boolean(
          reveal?.viewStateId && revealMatchesEditor && !revealTargetsSelf
        ),
        autoFocusOwnerRef
      })
      if (revealTargetsSelf && reveal) {
        const target = modelRevealPosition(contentRef.current, reveal)
        queueReveal(
          editorInstance,
          target.line,
          target.column,
          reveal.matchLength,
          () => {
            reveal.onApplied?.()
            if (useAppStore.getState().pendingEditorReveal === reveal) {
              useAppStore.getState().setPendingEditorReveal(null)
            }
          },
          reveal.canApply
            ? () =>
                useAppStore.getState().pendingEditorReveal === reveal &&
                reveal.canApply?.() !== false
            : undefined,
          canFocus
        )
      } else {
        restoreMonacoViewState(editorInstance, viewStateKey, canFocus)
      }
    },
    [
      registryManaged,
      queueReveal,
      setupCopy,
      fileId,
      filePath,
      modelOwnerKey,
      setEditorCursorLine,
      updateMarkdownCompletionDocuments,
      viewStateKey,
      viewStateId,
      passiveMirror,
      autoHeight,
      autoHeightLineHeight,
      worktreeId,
      editorRef,
      editorContainerRef,
      languageRef,
      propsRef,
      readOnlyRef,
      autoFocusOwnerRef,
      scrollThrottleTimerRef,
      unregisterFileSearchSelectionRef,
      setMountedEditor,
      setAutoHeightContentHeight,
      contentRef,
      lastSyncedContentRef,
      contentSyncModeRef,
      isApplyingProgrammaticContentRef,
      markdownDocLinkDecorationsRef,
      conflictDecorationsRef,
      commentPopoverRef,
      shouldShowMarkdownAnnotationsRef,
      setCommentPopover,
      setSelectionAnnotationTarget,
      setAskAgentTarget,
      setGutterMenuOpen,
      setGutterMenuPoint,
      setGutterMenuLine,
      setGutterMenuSelection
    ]
  )
}
