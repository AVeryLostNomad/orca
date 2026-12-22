# Merge report: slice `diff`

State: no conflict markers in the slice, the typecheck reports no errors on the slice's paths, 25 test files (112 tests) around it pass.
I also ran the ported components in Chrome and WebKit against `@pierre/diffs` 1.7.3 with the real build plugins, a stub store and stub language services (see "Needs attention" for what that did not cover).

Paths below are relative to `src/renderer/src/components/` unless they start with `lib/`.

## Fork features

| Feature                                                                   | After merge                          | What upstream changed around it                                                                                                               |
| ------------------------------------------------------------------------- | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Pierre diffs instead of Monaco diffs (single file, All Changes, PR files) | kept, ported from 1.3.5 to 1.7.3     | Bumped `@pierre/diffs`, stubbed Shiki out of the build, and uses Pierre itself only for chat diff cards                                       |
| Editable Pierre diffs with the Monaco projection                          | kept, adapted                        | 1.7.3 no longer mutates the diff it is given, changed the editor factory and `cleanUp` contract, and forbids edits inside `onChange`          |
| LSP and completions inside editable diffs                                 | code kept, not run                   | Same Monaco surface as before; the theme now comes from `useMonacoTheme()`                                                                    |
| `documentKey` patch for `@pierre/diffs`                                   | retired, no 1.7.3 patch needed       | 1.7.3 keeps the open document when a diff arrives with a new cache key. Checked by typing, undoing and redoing across refreshes               |
| Git gutters and hunk peek                                                 | kept, unchanged apart from a BOM fix | Nothing                                                                                                                                       |
| Comparison worker and "ignore whitespace" semantics                       | kept                                 | `splitWithNewlines` replaces the removed constant; cache keys now include language and whitespace mode, and exist for added and deleted files |
| Copy new contents                                                         | kept, unchanged                      | Nothing                                                                                                                                       |
| Diffs follow the chosen editor theme (bundled, local VS Code)             | kept, adapted                        | Highlights replaces Shiki, so local themes are converted. Plugin themes are followed too                                                      |
| Unsaved edits in All Changes live in shared working documents             | kept                                 | Upstream stores drafts in the diff sections (#69021)                                                                                          |
| Save from All Changes, one file or all                                    | kept                                 | Now uses the shared save path, so the non-UTF-8 confirmation and error toasts apply                                                           |
| Open working file from the file tree                                      | kept                                 | Tree rows restructured                                                                                                                        |
| Notes and PR comments in Pierre diffs                                     | kept, uses upstream's cards          | Notes now belong to a specific workspace copy; image upload and composer placeholder added                                                    |
| `CombinedDiffStatsFooter`                                                 | component kept, still not shown      | It has been unwired in the fork since 9c1b9da57c7 (2026-09-07)                                                                                |

## Upstream alternatives worth a look

- **Draft composer.** Upstream built an inline composer (`diff-comments/DiffCommentDraftCard.tsx`) that does what `PierreDiffCommentComposer` did, plus image upload, better IME handling and size checks. I deleted the fork's and use upstream's.
- **Unsaved edits in All Changes (#69021).** Upstream keeps a draft per section with its own conflict bar. The fork's working documents share one draft with every open tab of the file, so I kept those. Recommendation: stay with the fork's.
- **Monaco diff viewer.** Upstream still develops it: overview ruler, Vim status bar, plugin syntax languages, go to definition without a language server, dragging over the gutter for multi-line notes. The fork's Pierre viewer has none of these. Recommendation: stay on Pierre; gutter dragging would be the most useful one to add.

## Judgement calls

- `pierre-diff/pierre-diff-highlighter.ts:8`: Shiki (fork) or Highlights (upstream). Picked Highlights because Pierre allows one highlighter per page and upstream's chat cards already use it. Risk: diff colours can differ slightly from the Monaco editor, mostly with local VS Code themes, whose scopes are mapped to Highlights tokens in `textmate-highlights-theme.ts`.
- `pierre-diff/pierre-diff-theme.ts:103`: same choice order as `editor-theme-controller.ts`, including "no saved choice means VS Code's default, not the app theme".
- `editor/combined-diff/resolve-changes/use-combined-diff-entry-set.ts:177`: upstream keeps a drafted row from its section draft; I keep an unstaged row for every file whose working document is unsaved. Staging or committing an edited file therefore no longer removes its row.
- `editor/combined-diff/remember-view/build-combined-diff-sections.ts:28`: an edited row reloads its Git side underneath the edit (fork). Upstream leaves it marked stale until the edit is saved or undone.
- `pierre-diff/PierreDiffSection.tsx:193`: when a file changes on disk under unsaved edits, the section shows the editor's banner (Compare, Reload, Overwrite, Keep) instead of upstream's section conflict bar.
- `pierre-diff/pierre-monaco-caret-reveal.ts`: upstream's keyboard scrolling fix (#35004) rewritten for Pierre. The caret now stays below the sticky header, and the view follows it while typing.
- `pierre-diff/use-pierre-diff-notes.tsx:248`: the gutter "+" was partly covered by the line number, which took the click. The CSS is the same in 1.3.5, so this probably affected the fork already.
- `pierre-diff/pierre-diff-theme.ts`: page letter spacing no longer applies to diff rows. It made Monaco's text and caret drift from Pierre's word marks by about 6 px over 38 characters.
- `pierre-diff/pierre-diff-file-input.ts:27`: a UTF-8 BOM that both sides share is left out of the diff, because Monaco's text never contains it.
- Combined diffs still highlight on the page rather than in the worker pool, as in the fork.

Upstream fixes kept: bounded memory for inactive reviews, staged refresh pinned to the index (#64541, #64586), saved inline or side-by-side choice (#40256), path-scoped reloads, up to three parallel section loads, "too large to diff" notices, the image-loading loop fix. Sideways wheel scrolling (#21108) relies on Pierre's own scrolling columns; I did not test it.

## Given up from upstream

- Section drafts, the section conflict bar and the per-section BOM undo history.
- The Monaco diff extras listed above.
- The add-note shortcut works in editable diffs only; read-only Pierre diffs have no caret.
- The collapse animation for sections in All Changes.
- The new-file line ending setting for a file that is edited only in a diff. It still applies once the file is open in an editor tab.

## Needs attention

- **"Collapse unchanged lines" setting does nothing.** It was already dead in the fork: Pierre always collapses. Honouring it would show whole files by default, since the setting defaults to off, so I left it. Decide between wiring it up and hiding the row.
- **Typing in expanded context collapses the rest of that context.** Pierre does this; the code is identical in 1.3.5. The caret stays in view, but the view can jump.
- **Not run:** the real app, LSP and completions, the real Shiki-coloured Monaco text over Pierre rows, PR comment submission, image upload, remote hosts, a stage or commit under an open edit in the UI (covered by hook tests only).
- **Add to a manual check:** edit a file with a BOM in a diff and save it. the Editor slice changed `working-document-model.ts` so the BOM survives; I have not tested the two together.
- `config/scripts/ci/sharding/ci-shard-timings.json` still lists the deleted `diff-model-line-ending.test.tsx`; it is generated.

Edits outside the slice:

- `editor/save/commands/useEditorPanelSave.ts`: split out `useEditorDocumentSave()`.
- `editor/editor-git-baseline.ts`: the gutter baseline drops the BOM, so line 1 of BOM files is not marked as changed.
- `editor/model-lifetime/buffer-text/editor-new-model-line-ending.ts`: removed the unused `useOpenFileNewModelLineEnding`.
- `editor/model-lifetime/buffer-text/monaco-content-sync-bom.test.ts`: removed the Monaco-diff-only cases.
- `lib/editor/appearance/plugin-monaco-token-rules.ts`: exported the scope resolver as `resolveTokenColorScope`.
- `diff-comments/diff-comment-zone-card.tsx`: exported `getSingleCommentSendScopes`.

Deleted as unused: everything in `editor/diff/monaco-view/`, `diff-section-bom-history.ts`, `diff-section-live-render-limit.ts`, `diff-line-stats.test.ts`, `combined-diff-cursor-reveal.ts`, `use-combined-diff-stale-baseline-refresh.ts` and its performance test, `use-combined-diff-section-save.ts`, `PierreDiffCommentComposer.tsx`, `PierreDiffSectionFile.tsx`, `pierre-document-key.test.ts`. `combined-diff-unsaved-edits.test.tsx` was rewritten around working documents.

## E2E follow-up: `editor-live-diff.spec.ts` "routes current working files across review gestures and history"

Passes, as do the other 8 tests in that spec. the typecheck: 0 errors.

Spec changed because upstream moved the UI (steps now in `tests/e2e/editor/live-diff/editor-live-diff-navigation.ts`):

- "View as tree / list" is its own header button, no longer an item in the overflow menu.
- The sidebar's "Commits" section is gone. The history steps now pick the commit from the change-scope menu and make the same checks.
- Added: the same double click in Git Graph, at a person's pace (80 ms between events).

App bugs fixed:

- Read-only diffs of files without marked changes, such as a staged pure rename, showed an empty pane. The single-file viewer now shows the file's text (`pierre-diff/use-editable-pierre-file-diff.ts`, `PierreFileDiff.tsx`). All Changes sections are unchanged.
- Double-clicking a file in Git Graph never opened the working file, because the first click replaces the graph with the diff before the second one lands. The second click is now caught on the window (`right-sidebar/source-control/sync/git-history-commit-files.tsx`, outside my slice).
