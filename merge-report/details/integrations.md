# Merge report: integrations

State: no conflict markers in the slice. A type check of all of `src/` shows no errors in the slice's files; the 213 that remain are nearly all in the editor slice. The slice's tests pass, including the three store tests that were blocked earlier. One upstream test next to the slice cannot load (see Needs attention). I ran no build and did not launch the app, so nothing below has been seen running.

## Fork features

| Feature                                                                            | After merge            | What upstream changed around it                                                                                                                                                                                                                                                                                                          |
| ---------------------------------------------------------------------------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Embedded VS Code tab (code-server)                                                 | adapted                | Upstream loads the in-app browser code only on demand (#71997) and dropped the webview allowlist the fork hooked into. Unchanged, the tab would have been blocked from attaching and the build guard would have failed. It now opens the browser code first, installs the same permission and download rules, then allows its partition. |
| Data Studio tab (one server and one storage partition per repo)                    | adapted                | Same as above. A repo's partition is allowed only after its rules are installed. If that fails, no server starts.                                                                                                                                                                                                                        |
| VS Code / Data Studio tab chips                                                    | adapted                | Upstream redesigned tabs as pills with a context menu. Both chips are now one component, `EmbeddedWorkbenchTab.tsx`, copied from BrowserTab's shell. "Close others" is new. Pin, split, close and close to the right remain. A pinned tab now has a close button, as upstream's pinned tabs do.                                          |
| Orca shortcuts inside VS Code / Data Studio                                        | kept                   | Registration goes through the on-demand browser code.                                                                                                                                                                                                                                                                                    |
| Language servers (18 of 19)                                                        | adapted                | Upstream has its own go to definition, usages, hover, highlights and outline. The language server wins where it runs; upstream's answers everywhere else.                                                                                                                                                                                |
| JSON language server                                                               | replaced by upstream's | See alternatives.                                                                                                                                                                                                                                                                                                                        |
| Bundled and local VS Code editor themes (Shiki)                                    | adapted                | Upstream added `plugin:` editor themes under the same two setting names. One controller now handles both.                                                                                                                                                                                                                                |
| App themes (`appThemeLight/Dark`)                                                  | kept                   | the ShellChrome slice owns the precedence against upstream's plugin app themes.                                                                                                                                                                                                                                                          |
| Terminal follows app theme                                                         | kept                   | No change in this slice.                                                                                                                                                                                                                                                                                                                 |
| Unity: panel, console, tests, C# insight, asset usages, meta files, editor package | kept                   | `openFile` can now answer later, so "open at line" waits for it.                                                                                                                                                                                                                                                                         |
| C# snippets, HLSL, ShaderLab, TOML, USS, Unity YAML                                | kept                   | Registration is in monaco-setup.ts (editor slice).                                                                                                                                                                                                                                                                                       |
| Prototypes (create, promote, delete)                                               | kept                   | the ProjectsData slice registers its channels in upstream's catalog handlers.                                                                                                                                                                                                                                                            |
| Workspace notes                                                                    | kept                   | The pane waits for `openFile` and ignores a late answer after you switch workspace.                                                                                                                                                                                                                                                      |
| `.asmref` schema                                                                   | adapted                | Moved from the JSON language server into upstream's JSON schemas.                                                                                                                                                                                                                                                                        |
| Translations                                                                       | kept                   | All upstream and fork keys are present. Upstream added de, ru, tr and zh-Hant; fork strings show in English there.                                                                                                                                                                                                                       |

## Upstream alternatives worth a look

**Go to definition and usages without a language server** (#64746, #64867, #65062)

- Theirs: needs no install or server process, works on SSH and paired hosts, Back/Forward history, JSX tag pair editing, `package.json` `#imports`. Covers TS/JS, Python, Go, Rust, Java, C/C++, C#, Ruby, PHP and shell.
- Fork's: real type information, completion, rename, diagnostics, formatting, code actions, inlay hints. Local workspaces only.
- Result: both. While a server is still loading its project (C#), upstream's answers. Jumps from the language server now use upstream's opener, so they also land in Back/Forward.
- Recommendation: keep both.

**JSON validation** (#64980, #67351, #71140)

- Theirs: picks schemas from SchemaStore by file name, `$schema` on local and remote files, comments allowed in tsconfig-style files, a setting to turn downloads off.
- Fork's: the same underlying JSON engine, with only `.asmdef` and `.asmref` schemas. Its presence switched upstream's off.
- Result: upstream's. The JSON server is removed. `.asmdef` comes from SchemaStore, so it needs schema downloads on; `.asmref` is built in.

**Pierre tokenising** (#64651, #65093)

- Theirs: covers extra languages (Nim, Zig, Typst, Lean, Groovy, CMake and others), and colours TS/JS by theme scopes in a worker.
- Fork's Shiki: matches the full scope stack, so colours equal VS Code's.
- Result: Shiki for the languages in the fork's catalog; Pierre for the rest and for Angular `.component.html`. Pierre's TS/JS overlay is off because it would paint over Shiki with coarser colours. Every fork theme now also colours Pierre's and Monaco's own token names; without that they would have shown as plain text.

**App and editor themes from plugins** (#36828, #38021, #42349)

- Theirs: GitHub (including high contrast and dimmed) and VS Code (including Dark/Light Modern) themes, a theme step in onboarding, themes from the plugin catalog, a contrast check that drops unreadable colours, OS high-contrast support.
- Fork's: 22 bundled themes, plus any theme already installed in VS Code, Cursor or VSCodium.
- Result: both, one picker (settings pages are the ShellChrome slice's). Worth trying: Dark Modern and the high-contrast GitHub themes, which the fork lacks.

**Git blame for the cursor line** (#42982)

- The fork has no equivalent; its change bars and hunk peek do a different job. Off by default (`editorInlineBlame`). Recommendation: take it.

## Settings name collisions

I compared every key the fork added with upstream's types.

| Type                                                                              | Fork-added keys | Same name in upstream                                   |
| --------------------------------------------------------------------------------- | --------------- | ------------------------------------------------------- |
| GlobalSettings                                                                    | 22              | `editorThemeLight`, `editorThemeDark`, `editorFontSize` |
| WorkspaceSessionState                                                             | 4               | none                                                    |
| Repo                                                                              | 5               | none                                                    |
| ProjectGroup                                                                      | 4               | none                                                    |
| PersistedUIState, PersistedState, WorktreeMeta, Tab, TerminalTab, FolderWorkspace | 0               | none                                                    |
| New IPC channels                                                                  | about 70        | none                                                    |

- `editorThemeLight/Dark`: one key that accepts both sets of values. the ShellChrome slice changed the type, normaliser and default; I did the controller and the test. The test (`persistence-editor-theme-choice.test.ts`) loads `dracula`, a local theme and a plugin theme from disk and checks they survive a write and a restart.
- `editorFontSize`: same meaning, but upstream limits it to 10–24 and the fork to 8–32. I widened upstream's limits to 8–32, so a saved 28 stays 28.
- Not compared: keyboard shortcut ids. My search pattern matched nothing.

## Judgement calls

| Where                                      | Choice                                                                                                      | Why                                                                                       | Risk                                                                                   |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `browser-webview-host-policy.ts:273`       | VS Code and Data Studio skip password saving, sign-in import, page dialogs and scrollbar styling            | They are not browser pages; the fork never had these there                                | They do get upstream's larger page preload, which replaced the small one the fork used |
| `browser-session-registry.ts` (tabs slice) | Restored to upstream's version                                                                              | Nothing reads its allowlist any more                                                      | Low                                                                                    |
| `use-monaco-theme.ts`                      | One theme hook under upstream's name; `useMonacoThemeName` and upstream's test for the old hook are deleted | Monaco's theme is global, so two hooks would overwrite each other                         | None left: every caller has switched                                                   |
| `plugin-editor-theme.ts`                   | Scopes a plugin theme leaves unset use Dark+/Light+                                                         | Upstream inherits built-in colours the same way                                           | Selectors that depend on a parent scope are lost, as in upstream                       |
| `editor-theme-controller.ts:113`           | `null` follows the app theme; unset means Dark+/Light+                                                      | Upstream's meaning for null, the fork's default for unset                                 | A plugin app theme does not recolour the editor unless you choose "follow"             |
| `editor-theme-controller.ts`               | The editor background is set on `<body>`, not the root element                                              | Upstream's app themes own the root value                                                  | Low                                                                                    |
| `lsp-editor-opener.ts`                     | Jumps follow the user's preview-tab setting                                                                 | Shares upstream's opener                                                                  | The fork always used a preview tab                                                     |
| `working-document-editor-uri.ts`           | JSON code translates the fork's document addresses into upstream's                                          | Otherwise schemas, `$schema` and comment support would silently stop in the fork's editor | Covered by a test                                                                      |

## Given up from upstream

- Pierre's worker-based TS/JS colouring. Shiki does this on the main thread.
- Upstream's outline, hover, usages and highlights in files where a language server is running.

## Needs attention

1. **Final passes must be re-run** after all slices land: `sync:localization-catalog`, `sync:localization-runtime-catalog`, `sync:localization-protected-copy`. Other slices were still adding strings.
2. **`jsonc-aware-json-worker-class.test.ts` cannot load.** It imports `diff-monaco-model-disposal` from the deleted Monaco diff viewer (diff slice).
3. **An edit to my store slices by another agent.** In `code-server.ts` and `data-studio.ts`, opening a tab whose record exists but which is no longer shown now draws it again. Before, it returned the hidden record. It looks right and the store tests pass, but no test covers that case.
4. **A stalled language server download never times out.** If GitHub stops sending partway, the editor shows "Installing TypeScript support… 24%" until you restart. `stable` has the same code. See the follow-up below.
5. **Diffs do not follow a `plugin:` editor theme.** `pierre-diff-theme.ts` falls back to Dark+/Light+ (diff slice).
6. **Existing gap:** removing a repo never deletes its Data Studio profile and saved passwords. `removeProfile` has no caller, in the fork either.
7. **Check in the running app:** open a VS Code tab and a Data Studio tab, switch between a bundled, a local and a plugin editor theme, go to definition in TS with and without the server, and open `package.json` and `tsconfig.json`.

## Follow-up: e2e and ratchets

| Item                                               | Outcome                                                                                                                                                                                                                                                                |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `code-server-import-modal.spec.ts`                 | The app was right, the spec was out of date. Upstream split project settings into subpages, so the import button is now under "Worktrees & files". The spec opens that page first; its assertions are unchanged. Passes in the real app.                               |
| Path-literal ratchet                               | Passes, no baseline entries. The 15 flagged files all existed and were only untracked.                                                                                                                                                                                 |
| `tests/e2e/helpers`                                | Four live-diff files moved to `tests/e2e/editor/live-diff/`, `seeded-repo-setup.ts` to `tests/e2e/workspaces/repository-fixtures/`. Imports updated; the ratchet passes.                                                                                               |
| `react-compiler-uncompiled-files.txt`              | The two deleted explorer files are removed.                                                                                                                                                                                                                            |
| `useFileSearchRunner.ts`                           | Bailout fixed. The Unity `.meta` filter moved to `components/unity/unity-meta-search-results.ts`, with a test. It now waits for the Unity project roots when a result is a `.meta` file; before, those rows showed if you searched while the roots were still loading. |
| `useCodeServerImport.ts`, `use-lsp-for-editor.ts`  | Bailouts fixed by moving `try`/`finally` out of the hooks.                                                                                                                                                                                                             |
| `UnityConsoleSection.tsx`, `UnityTestsSection.tsx` | One baseline entry each. Both use TanStack's virtualizer, which React Compiler skips on purpose, and both did on `stable`. I added the two rows by hand, because `--update` would also have accepted other slices' bailouts.                                           |

**The TypeScript language server spec is flaky on this machine** (`editor-live-diff.spec.ts:678`). After my hook change it passed 3 of 6 runs. All three failures were still downloading the server from GitHub when the 90 seconds ran out. `curl` froze on 5 of 16 downloads of the same file, while Electron 45 and 43 completed theirs in the same rounds, so the cause is the connection to GitHub, not the merge. Setting `ORCA_LSP_DOWNLOAD_BASE` to a local folder with the archive should avoid it, but `(temporary file)` clears `ORCA_*` variables and I did not try it.

## Edits outside the slice

- `browser-hub.ts`, `browser-webview-host-policy.ts`, new `embedded-workbench-partitions.ts` and its test
- `lib/editor/navigation/*` (4 files), JSON schema files in `lib/editor/monaco/`
- `use-monaco-theme.ts`, `register-syntax-overlays.ts`, `register-markdown.ts`, `markdown-monaco-theme-rules.ts`, `pierre-token-provider.test.ts`
- `editor-typography.ts`, `config/lsp-node-server-bundles.json`
