# Merge report: file explorer slice

**State:** no conflict markers left in the slice. The type check of my paths was clean on my second-to-last run. The last run shows 5 errors, in `file-explorer-deletion-documents.ts` and `useFileDeletion.ts`. I did not touch either file between the two runs. The shared store type (`AppState`) stopped resolving in that time, and the same errors now appear across `store/slices/editor`, so I expect them to clear when that slice is finished.

**Tests run** (Node 24):

- 60 explorer and file-access test files pass, 349 tests.
- Main-process filesystem tests: 3 tests in 2 upstream files fail (see "Needs attention").
- A temporary test mounted the whole panel in a simulated browser. Expanding, compact folders, opening a file, the dotfile toggle, the row menu, starting a rename, New File and Undo all worked. I deleted that test.

**Limits of those runs:**

- The editor slice still had conflict markers and one missing module, so I ran most of these tests with a temporary config that used the fork side of each marker. That config is deleted.
- I have not looked at the panel in the real app.

## Fork features

| Feature                                                              | After merge | What upstream changed around it                                                                                                                                      |
| -------------------------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@pierre/trees` file tree                                            | kept        | Upstream still has its own rows and list code. I removed the parts nothing uses any more.                                                                            |
| Folders listed only when expanded                                    | adapted     | Now also reads very large remote folders in pages, limits parallel reads per host, keeps listings for the last 4 workspaces, and retries when a host or WSL returns. |
| Symlinked folders expand in place, and are watched                   | kept        | Upstream added links that lead outside the project. Those rows can be opened but not changed.                                                                        |
| Unity folder scopes, `.meta` hiding, `.meta` following rename/delete | kept        | Upstream has its own scope picker for sparse checkouts. Both work; Unity wins if a project has both.                                                                 |
| Paste copied files, full menu on empty space                         | adapted     | Upstream removed the call that read copied files. Paste now uses its replacement, `readClipboardPasteContent`.                                                       |
| New file/folder and rename as rows in the tree                       | adapted     | They now use upstream's Undo safety rules.                                                                                                                           |
| Drag to move, drop files from the OS                                 | kept        | Same Undo rules.                                                                                                                                                     |
| Opening files in an embedded VS Code tab                             | kept        | None.                                                                                                                                                                |
| Open files followed in the tree; Reveal in Explorer                  | adapted     | Handles accented names stored differently on disk, and reads on in partly listed folders.                                                                            |
| Names/Contents switch and filtering inside the tree                  | **dropped** | Replaced by upstream's combined search, which shows matching names and text together in a flat list.                                                                 |
| "Download" on remote folders                                         | **dropped** | Upstream says no host can serve a whole folder. Downloading files still works.                                                                                       |
| Git stash, "Move changes", merge worktree into target                | kept        | Upstream now loads these handlers on first use. I registered all three that way; without it they would not have worked.                                              |
| `files.open-background.v1` capability                                | adapted     | Still advertised. The fork's extra `activate` option is gone because upstream made that behaviour the default (#33052).                                              |

## Upstream alternatives worth a look

**Did upstream make the file browser more bearable? Yes, but mostly outside the tree itself.** Nearly all of it is now on your tree.

### In both now

| Improvement                                    | PR                             |
| ---------------------------------------------- | ------------------------------ |
| File names and text in one search              | #56404, #60194, #60270         |
| Undo/Redo that refuses to destroy changed text | #62843, #63052, #63064, #66983 |
| Compact folders (`src / main` on one row)      | #73675                         |
| Shortcut for hidden files                      | #48392                         |
| Very large remote folders read in pages        | #35115                         |
| "Open in" submenu                              | #36895                         |
| Folder links leading outside the project       | #36191                         |
| Delete skips files outside the project         | #70199                         |
| Chat folder links open in Files                | #74874                         |

Also in both: WSL/SSH recovery, read-only shared agent folders, and the sparse-checkout notice.

### Only in upstream's tree

- The error text appears inline under a folder that failed to load. Yours shows "!" with a tooltip.
- A spinner icon while a folder loads. Yours shows "…".
- A 2-second flash on the row you reveal.
- Each part of a compact row can be clicked and selected separately. In yours, the row acts as its last folder.
- Compact rows are capped at 3 folders / 18 characters. Yours has no cap and shortens the text to fit.
- A drag preview showing how many files you are moving.
- Its own styling for git-ignored files, and an icon for linked folders.
- The open tab's file is highlighted separately from the selection. Yours selects it.
- More bookkeeping to recover file changes missed by a watcher. Yours re-reads the affected folders, or everything after a large burst.

### Only in yours

- The `@pierre/trees` look: indent guides and striped rows.
- Paste of files copied in the OS.
- The full menu on empty space.
- Unity scopes and `.meta` handling.
- VS Code tab hand-off.
- Live updates inside linked folders.
- Folders staying expanded after they are renamed.

**Recommendation:** keep your tree. What upstream's still does better is small polish. If you want some of it, start with the inline folder error, then clickable parts in compact rows.

## Judgement calls

Paths are under `src/renderer/src/components/right-sidebar/` unless they start with `src/`.

| Where                                                            | Fork / upstream                                                           | Pick and why                                                   | Risk                                                         |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------ |
| `file-explorer/panel/FileExplorer.tsx`                           | Names/Contents switch with in-tree filter / combined search over the tree | Upstream. It covers both modes in one box.                     | You lose results shown as a tree.                            |
| `create-file-explorer-tree.ts:28`                                | Compact folders off / on by default                                       | On, with a toggle in the toolbar menu.                         | The tree looks different on first launch.                    |
| `file-explorer/panel/FileExplorer.tsx:95`                        | Unity scopes / sparse scopes                                              | Both. They share one saved choice, so Unity wins.              | A sparse Unity project cannot pick sparse folders.           |
| `use-file-tree-watch.ts:21-23`                                   | Relist everything on an unclear change / track exactly what was missed    | Re-read only the affected folders; everything if more than 32. | A missed change could need a manual refresh.                 |
| `use-file-tree-keyboard-commands.ts`                             | Arrows move focus only / arrows also select                               | Upstream, plus Home, End, Page Up and Page Down.               | Arrowing now changes which files Delete acts on.             |
| `use-file-tree-activation.ts`                                    | Space only opens files / Space also toggles folders                       | Upstream.                                                      | Low.                                                         |
| `src/main/ipc/filesystem/unity-meta-companion.ts:49`             | Plain error / a "refused" error type                                      | Upstream's type, so the message reaches you cleanly.           | Low.                                                         |
| `src/main/ipc/filesystem/access/filesystem-allowed-roots.ts:150` | App-owned folders / multi-repo and task folders                           | Both.                                                          | Low.                                                         |
| `src/main/ipc/filesystem/filesystem.ts:82,93`                    | Handlers registered at startup / on first use                             | Upstream's way, with the fork's channels added.                | Covered by `filesystem-lazy-channels.test.ts`, which passes. |
| `right-sidebar/`                                                 | Fork files flat / upstream files in subfolders                            | Left the fork's files where they are.                          | Two layouts side by side.                                    |

## Given up from upstream

- Its tree rows, scrolling list, inline-input row, folder loading and watch bookkeeping, plus the tests for those files.
- The tree-only details listed under "Only in upstream's tree".

## Needs attention

1. **Look at the tree in the real app:** compact rows, the "…" and "!" markers, search opening over the tree, and drag and drop. The tests do not cover how these look.
2. **Re-run the explorer tests once the editor slice is done.** At my last run, `src/renderer/src/runtime/runtime-editor-tab-publish.ts` imported `./runtime-rpc-client`, which does not exist.
3. **Three tests fail in files that match upstream exactly.** They also fail with the normal config:
   - `src/main/runtime/files/file-path-existence.test.ts`: 2 tests, "Cannot spy on export stat".
   - `src/main/ipc/filesystem/watchers/filesystem-file-watch.performance.test.ts`: 1 test, expected 0 file operations and counted 1000.
     I did not find the cause. They may need a different test runtime.
4. **Edits outside my slice:**
   - `src/main/ipc/filesystem/git-remote/branch-mutation-handlers.ts` (main-terminal slice): one line, so merging a worktree into its target registers correctly.
   - `src/renderer/src/runtime/teammate-view/teammate-window-files.test.tsx`: reads through the fork's folder reader.
   - `file-actions/OpenInContextSubmenu.tsx`: can now be used inside the tree's menu.
