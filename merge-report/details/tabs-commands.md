# Merge report: tabs, tab groups, command bar, quick commands, keybindings, browser links, session and layout

**Checked**

- No conflict markers remain in the slice.
- The filtered type check (`sem`) is clean on these paths. It ran before the last few test-only edits.
- The last wide unit run, over `src/shared`, `src/main/browser` and most of the renderer folders this slice touches, had 9,436 passes and 4 failures. One was mine and is fixed. The other three are under Needs attention.

**Not checked:** I have not run the app, a build, lint, e2e, or anything on Windows or with a phone.

## Fork features

| Feature                                                                                                                           | After merge          | What upstream changed around it                                                                                                                                             |
| --------------------------------------------------------------------------------------------------------------------------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Command bar: files, quick actions, settings, quick AI                                                                             | Kept                 | Palette files split up and agent launching replaced.                                                                                                                        |
| Quick Open as the command bar's file mode                                                                                         | Kept and extended    | Upstream added `#symbol` search to its own Quick Open. It now works in file mode.                                                                                           |
| Quick commands: popup terminal, keep open until a key, command mode, package.json scripts, one-off tab or popup runs              | Kept                 | Main now starts terminals, but it does not know the popup's made-up workspace id. Popup terminals are started by the window, as over SSH.                                   |
| Embedded VS Code and Data Studio tabs                                                                                             | Adapted              | Main now always owns the tab layout and would have dropped these tabs. A new `openDesktopSurfaceTab` command records them. A test covers saving, restarting and publishing. |
| Workspace notes tab: permanent, pinned, floating                                                                                  | Adapted              | Same command. It still cannot be closed or unpinned.                                                                                                                        |
| Unity and prototypes                                                                                                              | Kept                 | They are not tab types. The Unity toolbar sits in the tab strip header. Nothing about them is stored in the layout.                                                         |
| Always-autosave and scratch files                                                                                                 | Kept across restarts | The main-owned layout did not carry these flags. It does now.                                                                                                               |
| Shared working-document model                                                                                                     | Kept                 | Upstream's code that applies layout updates from main was rewritten for it. Its tests for moving unsaved text between windows pass.                                         |
| `orca tab create --split`                                                                                                         | Adapted              | Upstream's version is used (#35665). The fork's "fill an empty pane" is added.                                                                                              |
| Links do not open a split by default                                                                                              | Kept as "Auto"       | Your switch is now a third choice in upstream's "Open links as" setting. Your saved choice is migrated.                                                                     |
| Tab name fix, wrapped links                                                                                                       | Kept                 | Files moved only.                                                                                                                                                           |
| Closing tabs on Windows                                                                                                           | Replaced             | Main now saves a close first. the MainTerminal slice removed the fork's `retireTab`.                                                                                        |
| Shortcuts: ⌘J and ⌘⇧A for the command bar, ⌘K to clear the terminal, Alt+1 and Alt+2 for sidebars, bottom browser, popup terminal | Kept                 | Upstream moved search to ⌘K / Ctrl+K.                                                                                                                                       |
| VS Code, Data Studio, scratch file and popup terminal in the "+" menu                                                             | Adapted              | They are now icons in upstream's customizable row.                                                                                                                          |

## Upstream alternatives worth a look

- **"+" menu icon row (#42936), adopted.** Users can choose and reorder icons. The fork's text rows were easier to scan. Recommendation: keep it, and check that the fork's icons are easy to recognise.
- **"Open links as" (Split or Tab), adopted with Auto added.** Upstream's "Tab" always opens in the current pane. The fork's Auto joins a visible browser first. Recommendation: keep Auto as the default.
- **`--split` (#35665), adopted.** It splits beside the terminal that ran the command, reuses an existing browser pane, and adds `--headless` and `--focus`. The fork always made a new pane beside the active one.
- **⌘K / Ctrl+K for search (#39767), not adopted.** It is a common shortcut, but it would take ⌘K from "clear terminal". Recommendation: keep yours.

## Judgement calls

1. **How main learns about VS Code, Data Studio and notes tabs** (`src/shared/workspace-layout/commands/workspace-layout-desktop-surface-tab.ts`). The window draws the tab at once, then tells main. There is one tab of each kind per workspace. Risk: if main refuses, the next update removes the tab.
2. **Notes files are not published in the layout** (`workspace-layout-published.ts:267`). Otherwise main would keep reopening notes files that the panel had closed. Risk: a crash can lose notes typed since the last autosave.
3. **A draft cleared by another window** (`frame-editor-draft-patch.ts:213`). This window keeps showing its text, marks it clean and rereads the file. Risk: old text shows briefly.
4. **A file whose last tab main removes loses its unsaved text in this window**, as upstream does. Otherwise a stale window could autosave over newer text.
5. **Popup terminals start in the window** (`window-tab-start-in-main.ts:56`). Main's start would probably fail on an id it cannot look up. Risk: a crash while a popup is open may leave a hidden saved tab.
6. **Localhost links from remote workspaces use upstream's port forwarding.** The fork always opened them in Orca, then fell back to the system browser.
7. **"Delete workspace" is upstream's sidebar-only shortcut.** The fork's global one, which also worked inside VS Code, is gone.
8. **The quick commands button hides when there are no commands**, as upstream does. Package scripts count as commands.
9. **Remote workspaces show VS Code and Data Studio as dimmed icons with a tooltip.**

**Edits outside this slice**

- Command bar files under `components/worktree-jump/`, and `editor-navigation-shortcuts.ts`.
- `mobile-terminal-theme.ts`, `editor-tab-layout-owner.ts` and `terminal-tab-close-providers.ts`.
- Main's lists of layout commands.
- A wrong `Tab` type import in 30 files, left by the merge tooling.
- Test updates, including `bot-open-routing-listener.test.ts`.

**Deleted**

- The orphaned `use-quick-open-interaction.ts` and `QuickOpenWorkspaceSymbolsList.tsx`.
- The fork's duplicate session schemas, and its split-placement helper with its test.
- The fork's `tab-bar-static-create-menu.test.tsx`, which tested the old menu.

## Given up from upstream

- ⌘K / Ctrl+K as the default search shortcut.
- "Split" as the default for links.
- Quick Open as its own dialog.

## Needs attention

1. **Phone terminal colors.** When the terminal follows the app theme, terminal rows written by main use the saved terminal theme instead. Main never receives the app theme's colors. Rows the window publishes are correct. A fix needs the window to send those colors to main.
2. **Failing tests outside this slice at the last wide run:**
   - `store/actions.test.ts`: the action list still names 11 removed editor actions (the Editor slice).
   - `browser-session-registry.test.ts`: it cannot spy on `readFile` (the Integrations slice).
   - `open-directory.test.ts`: three fork files call `opendir` directly, which upstream now forbids because of Windows: `code-server-extension-import.ts`, `prototype-promotion.ts` and `unity-editor-package.ts`.
3. **Try in the app:**
   - Open VS Code, Data Studio and notes, move them between splits, then restart.
   - Run a popup quick command, let it finish, and press a key.
   - Edit a file, move its workspace to another window and back.
   - On Windows, close tabs and restart.
4. **Unused text:** the `BrowserLinkRoutingBesideSourceSetting` entries in the language files can go.

## Follow-up: popup spec and ratchets

- **Popup spec:** the app was right; `popup-terminal.spec.ts` looked for the old menu item. It now opens the menu with `openNewTabMenu` and clicks the "New Popup Terminal" icon button. Every assertion is unchanged.
- **Whole-hot-map ratchet:** all 58 files over their allowance now read named fields or call `appStoreActions`. No baseline entries added; stale rows pruned. This touched files in the editor, explorer, sidebar, diff, Unity and theme folders. New shared hook: `store/slices/editor/use-working-document-for-file.ts`.
- **Workspace walks:** `workspace-tab-commands.ts`, `store/slices/code-server.ts` and `store/slices/data-studio.ts` now skip a teammate's viewed workspaces. `workspace-cleanup-candidate-enrichment.ts` uses the existing tab index and still checks every tab of a file for unsaved edits.
- **Command bar surface:** React Compiler bailouts went from 7 to 0 (3 allowed), so this component is now compiled, which it was not upstream. Its footer and file-load error moved to their own files because the file was over the line limit.
- **`use-package-json-quick-commands.ts`:** its one bailout is fixed.
- **Direct-link ratchet:** only a stale `StarNagCard.tsx` row, pruned.
- **Test mocks updated:** `QuickCommandModalTerminal`, `CodeServerPane.late-mount`, `WorkspaceNotesPane`.
- **Not mine, still failing at last run:** the React Compiler ratchet reports 25 fork files in the diff, explorer, source control and settings folders.
- **Mistake:** running ratchets through `pnpm check:*` started a full install at about 01:20 and 01:23, which relinked `node_modules` under other agents' builds. Main has since turned that auto-install off.
- **Popup spec result:** 1 passed.

## Dropped-line audit

Checked all 51 files in `(temporary file)`, then compared fork and merged values directly: every shortcut, every settings default, the saved-session fields, and every IPC channel the fork added.

**Lost and restored**

- **Floating workspace "+" menu.** The fork left out VS Code, Data Studio, scratch file and popup terminal in the floating panel's own strip. After the merge that strip offered them, and "New Scratch File" there would have created the file in the active workspace. They are left out again (`components/tab-group/panel/TabGroupHeaderStrip.tsx`). On the fork they still appeared once the floating panel was split; now they never do. No test was added.

**The names you asked about**

- `vscodeTabOptionEnabled`, `dataStudioTabOptionEnabled`: still work. The two settings are read in `tab-bar/create-menu/use-embedded-tab-create-gates.ts:39-46`.
- `resolveWorktreeOrFolderSelector`: replaced by upstream's `resolveWorkspaceSelector` (`session-graph-authority.ts`), which also accepts folder and group-wide workspaces. Sleep uses it at `worktree-terminal-stop.ts:243`.
- `retireDesktopTerminalTab`, `topologyRetirementTask`, `pty:retireTab`: removed on purpose (see the MainTerminal slice's report). Main saves a tab close before anything else: `closeTabs` is on the save-first list in `layout-command-write-behind.ts`, and a failed save is retried. Not tried on Windows.

**Other entries that moved**

- VS Code and Data Studio webview access: `main/window/security/embedded-workbench-partitions.ts`, which allows a partition only once its restrictions are in place.
- Notes tab guards: unpin in `tab-pin-actions.ts:104`, close in `tabs-close-actions.ts:76` and `workspace-tab-close-commands.ts:47`, survival on restore in `tab-types.ts:69`.
- Releasing a replaced preview tab's document: `tabs-create-actions.ts:187`.
- Always-autosave, scratch and notes-owner flags: now saved in the layout (`workspace-layout-disk-fields.ts:124-127`).
- Group-wide workspaces: `folder-workspace-activation.ts:54` and `use-terminal-workspace-foundation.ts:61`.
- `--split`, tab drag icons, sidebar and popup shortcuts, quick command modes and the dialog's scrolling: all present.

**Deliberately gone**

- "Delete workspace" as a global shortcut, including inside VS Code (already listed above).
- The "Open links in a split" switch, now a choice in "Open links as".
- The second "press Enter" switch: it sits only in the command box now, as in upstream.

**Worth knowing**

- Upstream turns the floating workspace off for new profiles and hides it in Settings. Existing profiles keep it. The fork's workspace notes live there, so a fresh install will not show them.
