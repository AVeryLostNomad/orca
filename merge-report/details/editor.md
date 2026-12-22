# Merge report: editor

State on 2026-12-22: no conflict markers left in the slice. The full typecheck (the typecheck) reports 0 errors. `vitest` on the editor, main's layout and session saves, window ownership and the teammate view: 302 files, 1,779 passed, 2 skipped. No lint, build, e2e or running app.

Paths: `E` = `src/renderer/src/components/editor`, `S` = `src/renderer/src/store/slices/editor`.

## Fork features

| Feature                                                                    | After merge | What upstream changed around it                                                                                                                                                                                                               |
| -------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared working document (one text, undo and dirty state per file and host) | adapted     | Upstream built its own version, `editor-buffer-*` records. Those modules are deleted; every caller uses documents. Main now owns the tab layout, so a new tab exists only after main draws it; until then the file itself holds the document. |
| Editing in diffs, saved through the same document                          | adapted     | Upstream's save path gained format on save, plugin save hooks and final newline. They run on documents.                                                                                                                                       |
| Text edited only in a diff is recovered after a restart or crash           | kept        | Main now stores unsaved text only for files that have an editor tab. The merge makes it keep this text too; see "Unsaved text without a tab".                                                                                                 |
| "Don't Save" keeps text typed after the question was asked                 | adapted     | Combined with upstream's discard generations (#40725). Input still pending in a view is dropped in one click instead of two.                                                                                                                  |
| Scratch files and language autodetect                                      | kept        | `isScratch` travels through main's layout records.                                                                                                                                                                                            |
| Workspace notes (no tab, always autosaved)                                 | kept        | A planned restart now saves pending notes first. After a crash, unsaved notes come back in a tab, as before the merge.                                                                                                                        |
| Ask agent about selection                                                  | adapted     | Upstream's notes menu only sends notes that are stored. The popover has its own menu, `E/AskAgentSendMenu.tsx`.                                                                                                                               |
| Copy into workspace button                                                 | kept        | Header rebuilt upstream.                                                                                                                                                                                                                      |
| Copy diff contents button                                                  | kept        |                                                                                                                                                                                                                                               |
| Stale-file fixes                                                           | adapted     | Merged with upstream's watcher rewrite (list below).                                                                                                                                                                                          |
| VS Code style tabs, preview tabs setting                                   | kept        | Preview replacement now follows main's rules.                                                                                                                                                                                                 |
| Editor themes                                                              | kept        | One hook, `useMonacoTheme()`.                                                                                                                                                                                                                 |
| Git gutter, hunk peek                                                      | kept        | `findWorktreeById` takes the whole state now. The old call compiled only while types were broken and would have switched the gutter off.                                                                                                      |
| Large files, paged CSV, notebook limit                                     | adapted     | Editable files used to skip paged CSV, large media, the notebook limit and grant renewal. They no longer do.                                                                                                                                  |
| LSP and Unity hooks in the editor                                          | kept        |                                                                                                                                                                                                                                               |
| Files opened on a remote runtime also open there                           | adapted     | Skipped when the server owns the layout, which already takes the tab.                                                                                                                                                                         |
| Editor font size setting                                                   | replaced    | Upstream has the same setting key with more options.                                                                                                                                                                                          |
| Chunked large paste                                                        | dropped     | Upstream removed it (#35057).                                                                                                                                                                                                                 |

Upstream fixes now working on the document model:

- **Saving:** PDF form and plugin byte saves (#45746), non-UTF-8 autosave pause per host (#74101), discard generations (#40725).
- **Tabs and paths:** one Mac tab per file (#56816), Windows spellings (#69060), drafts of vanished workspaces (#42943), NFC/NFD names (#48808).
- **Watching:** deleted folders (#59516), case-only renames (#62254), baseline check before the banner (#58058), Reload from Disk (#51194), visible files outside the workspace watch (#69640).
- **Text:** BOM (#65410), mixed line endings (#59067), clean reload takes the file's ending (#61183), new-file ending (#43253).

Fork bugs fixed on the way:

- Relative-path matches reached other workspaces on the same host.
- "Don't Save" never cancelled saves already waiting on a host.
- Staged diffs, logs and previews did not reload on disk changes.
- **Possible lost edits, reported by Main from `review-working-file.test.ts`:** if main refused to open a tab, the file's unsaved text was detached from it and the tab looked clean. The text now stays with the file, and the file stays open. Fixed in `S/opening/open-file-action.ts:64` and `S/tabs/editor-placement-intent.ts:22`, with a regression test.

## Unsaved text without a tab

Upstream's new layout save dropped unsaved text of a file with no editor tab, so a crash with autosave off lost edits made only in a diff. Fixed:

- **Saving:** the window sends the file along with the text, and main writes both as an ordinary open-file row. It is the format `stable` wrote, so older builds read it as before. When the window stops sending the text (saved or discarded), main removes the row. The code is in `src/shared/workspace-layout/persistence/untabbed-editor-drafts.ts`.
- **Restoring:** the text returns in a background tab of its file, as in `stable`.
- **Stale windows:** main accepts this text only from the window that owns the workspace. In a workspace split over two windows, only the window that last sent a text can remove it (`src/main/runtime/window-ownership/window-view-split-fence.ts:139`).
- **Moving a workspace to another window:** the text moves with it, into a background tab.
- **Paired servers:** the desktop's own store of unsaved text now includes it too.
- **Planned restarts** no longer open a tab first; that workaround is deleted.

Tests cover: crash and restore, saved, discarded, two windows, a move, a save of more than 64 workspaces, closing the file's last tab while the diff stays open, and paired servers.

## Upstream alternatives worth a look

- **`editor-buffer-*` records vs. working documents.** Upstream keeps a record per file and syncs its views; the fork has one document. Upstream's extra behaviour is under "Given up". The fork's adds editing in combined diffs with shared undo. Recommendation: keep the fork's. Expect conflicts here on every upstream merge.
- **Editor typography settings** (dated by #42691). Covers the fork's font size and adds family, weight, line height and ligatures. Upstream's was used.
- **Reload from Disk (#51194).** The fork had only the conflict banner. Both are in.

## Judgement calls

- `S/working-document-state.ts:187`: upstream reads `editorDrafts`; the fork has no such state. Unsaved text is derived with `selectUnsavedEditorText`. Risk: low.
- `E/save/flush/discard-unsaved-working-document.ts:12`: upstream drops everything on "Don't Save". The fork keeps an edit that arrives while a running save finishes, and leaves the dialog open. Kept the fork's. Risk: low.
- `E/save/queue/editor-save-queue.ts:168`: before a rename or delete, upstream finishes queued saves. The fork cancels them and leaves the text unsaved in the document. Kept the fork's. Risk: low.
- `E/autosave/editor-restart-save-handlers.ts`: upstream refuses a restart while a diff has unsaved text. The merge allows it, because the text is now restored. Risk: low.
- `src/shared/workspace-layout/published-layout/workspace-layout-published.ts:232`: main no longer sends windows a file that no tab shows; upstream does. Otherwise each window would open a hidden file for it. This replaces the fork's rule for notes files. Risk: low.
- `S/hydration/restore-untabbed-editor-drafts.ts:12`: when only part of a workspace moves to another window, unsaved diff text follows only if that window shows a diff of the file or a combined diff. Risk: with a combined diff in both windows, the text can appear in both.
- `E/autosave/editor-autosave.ts:136`: a watch on a single file now matches that exact name only, not another Unicode spelling. Same as upstream. Risk: low.
- `E/loading/useEditorPanelDiffContentLoader.ts:140`: removed the fork's "owner not ready" check, because upstream's owner lookup already throws. Risk: the error text may differ while a host connects.
- `E/panel/ChangesModeView.tsx`: the Changes view of a non-UTF-8 file is read-only and shows Git's decoded text. The document holds that file misread as UTF-8. Risk: a small loss of function, safer for the file.
- `E/conflict-review/EditorConflictReviewSurface.tsx`: the conflict overview reads files from disk (fork), not from an open tab (upstream). Risk: unsaved text is not shown there.
- **Tests:** where upstream had trimmed a test file, I kept its remaining cases and ported them to documents. I kept a few extra cases for fork behaviour. Tests whose only subject was a removed module are deleted.

## Given up from upstream

- The banner that appears when an autosave hold lasts over 120 s.
- Autosave holds on paths that are not open as documents yet.
- Detached copies of diverged text, and the notice about them.
- Ignoring trailing whitespace when deciding whether a Markdown file is edited.
- The unsaved dot during the short typing delay in rich Markdown, notebooks and CSV. It appears after the delay.
- Unsaved text of an open tab in the conflict overview.
- Editing non-UTF-8 files in the Changes view.
- Joining several queued saves of one file into one. They run in order, and a save that finds nothing to write is skipped.

## Needs attention

1. **Not tried in the running app.** Worth a manual pass:
   - edit a file only in a diff with autosave off, kill the app, reopen (the e2e test covers a normal quit)
   - close with Save, Don't Save and Cancel, also while quitting
   - edit a file in two workspaces and in a diff at once
   - Reload from Disk
   - Ask agent about selection, with Enter and from the sidebar
   - scratch files and workspace notes over a restart
2. `src/renderer/src/components/settings/editor/GeneralEditorSettingsSection.tsx` is on the fork-deleted list but exists. the ShellChrome slice owns it.
3. **Five tests fail on this Mac** in `src/main/runtime/repositories/runtime-repository-clone-cancellation.test.ts`: two time out, and one compares `/var` with `/private/var`. I didn't change that code and didn't look further.

## E2E and ratchet follow-ups

`editor-live-diff.spec.ts` and `editor-live-diff-restart.spec.ts` pass in the real hidden app (10 of 10).

- **Restart spec:** the app was right, the spec looked for the wrong thing. It found the restored tab by a `title` holding the file path, which the tab strip doesn't have. The tab now comes back in the background, so the spec finds it by tab id. It also types a second, non-empty draft in the combined diff. After quit and relaunch, before anything is clicked, both files hold exactly the unsaved text, are marked unsaved and sit in background tabs. The files on disk are untouched until Cmd+S. The spec quits the app; it does not kill it.
- **Combined diff spec (line 660):** main now draws the tab, so it appears a moment after the open. The helper read it at once; it now waits for it.
- **Ratchets, fixed in code, no allowance added:**
  - `EditorPanel.tsx`: the flagged "write" was a hook argument named `activeFileId`. It is now `fileId`.
  - `frame-editor-draft-patch.ts`: the flagged "write" was an argument to a function that only reads it. It is now a local value.
  - `recently-closed-editor-tabs.ts`: walks over every workspace went from 4 to 0, using the existing tab index.
  - `use-terminal-editor-close-dialog-actions.ts`: save and discard moved out of the hook, so React Compiler no longer skips it.
- **Second run, with the fork's own files staged:** the checks had skipped untracked files, so more of the slice showed up.
  - Fixed: the walks in `working-document-loader.ts`, `working-document-actions.ts` and `working-document-versions.ts` now use the shared tab index. React Compiler now compiles `AskAgentSelectionPopover.tsx`, `AskAgentSendMenu.tsx` and `EditorPanelCopyIntoWorkspaceButton.tsx`.
  - Allowed in `config/renderer-layout-writer-baseline.txt`: `workspace-session-editor.ts` (2, as on `stable`) and `working-document-actions.ts` (8; `stable` had 7). The 8 only update the unsaved and preview flags of files already open. I had removed both rows after the first run by mistake, because the check could not see the files.
  - Baseline rows removed because the count is 0: `recently-closed-editor-tabs.ts` and `open-file-mutations.ts`.
  - Still failing, not in this slice: `use-monaco-git-gutter.ts` and `pierre-diff/*` (diff), and files under `right-sidebar`, `status-bar`, `settings`, `hooks`, `code-server.ts` and `data-studio.ts`.

## Dropped-line audit

Checked all 56 files in `audit/editor.txt` and the 5 in `audit/diff.txt` against `stable`.

**Lost and restored (1):** searching settings for "text size" finds the editor font size again. Upstream's replacement for the setting lacked that keyword. Fixed in `src/renderer/src/components/settings/editor/editor-typography-search.ts`, with a test.

**Deliberately gone:**

- Chunked large paste, with `isWorkingDocumentLargePasteInFlight` (upstream #35057).
- The diff loader's "owner not ready" check; see "Judgement calls".
- `requestEditorFileClose` and its event: an unused alias.
- The Open button in the rich Markdown link bubble. Upstream removed it; clicking the link opens it.
- Shift-click on an SSH host's or paired server's `localhost` link in rich Markdown. `stable` always opened it in Orca's browser, because the system browser would have reached this Mac's own `localhost`. Upstream now opens the system browser through a forward of that port, or shows an error when it can't (`http-link-localhost-route.ts:50`). It never opens this Mac's `localhost`.

**Moved or renamed, still working:**

| Dropped name                    | Now                                                                                                                                         |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `queuedDiscardEpoch`            | discard generations, checked in `queueSave` in `E/save/queue/editor-save-queue.ts`                                                          |
| `filesWithDirtyDocument`        | `closeAllFiles` in `S/closing/recently-closed-editor-tabs.ts` asks each file's document                                                     |
| `describeEditorFileLoadFailure` | `getEditorFileLoadFailureContent`, `E/external-changes/editor-deleted-file-reload.ts:62`                                                    |
| `undoOwner`                     | `pushUndoStop` in `E/model-lifetime/buffer-text/monaco-content-sync.ts`                                                                     |
| `documentsToQuiesce`            | `settleDeletionDocuments`, `src/renderer/src/components/right-sidebar/file-explorer-deletion-documents.ts:81`; redoing a delete uses it too |
| `queuedTabIds`                  | `queueEditorCloseRequests` in `use-terminal-editor-close-queue.ts` still adds to the waiting tabs and keeps the open question               |
| `disposeClosedEditorModels`     | `E/model-lifetime/retention/closed-editor-tab-controller.ts`                                                                                |
| `handleSectionSaveRef`          | `PierreDiffSection.tsx:102` saves its own document                                                                                          |

Edits outside the slice:

- `src/renderer/src/components/cmd-j/editor-reload-quick-action.ts`
- `src/renderer/src/components/terminal/workbench/use-terminal-workspace-store-bindings.ts` (two unused actions removed)
- `src/shared/workspace-session/workspace-session-editor-schema.ts`
- For unsaved text without a tab:
  - `src/shared/workspace-layout/persistence/{untabbed-editor-drafts,window-view-record,workspace-layout-stored-views,workspace-layout-load-records}.ts`
  - `src/shared/workspace-layout/published-layout/workspace-layout-published.ts`
  - `src/main/persistence/window-save-view{,-cached,-narrow,-patch-narrow,-oracle-verify}.ts`
  - `src/main/runtime/window-ownership/window-view-split-fence.ts`
  - `src/main/runtime/terminal/surface/workspace-layout-stream-hydration.ts`
  - `src/renderer/src/lib/workspace/persistence/window-view-record-from-copy.ts`
  - `src/renderer/src/runtime/window-ownership/window-ownership-move-in-apply.ts`
  - `src/renderer/src/runtime/workspace-layout/server/pure-client-desktop-overlay-diff.ts`
- `src/renderer/src/runtime/teammate-view/teammate-view-paired-path.test.tsx`: ported to working documents. The owner and the teammate view now both hold unsaved text for the same path. The test checks that the view's text never reaches the owner's saves and that the owner's text is unchanged.
- Tests: `lib/review-working-file.test.ts`, `store/shallow.test.ts`, `components/use-terminal-editor-close-queue.test.tsx`, `components/native-chat/media/visuals/native-chat-hidden-visuals.performance.test.tsx`, `src/shared/editor-language/editor-language-detect.test.ts`
