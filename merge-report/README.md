# Merging upstream into the fork

Trial merge of `stablyai/orca` main (`2d07fc9e96`, 2026-12-22) into `stable` (`18635ebbf2`), on branch `merge-remote`.

**Result: it works.** The merged app builds, typechecks with no errors, and runs. Almost every fork feature survived. Nothing has been pushed, and `stable` is untouched.

## The size of it

|                                                         |                                          |
| ------------------------------------------------------- | ---------------------------------------- |
| Upstream commits you were missing                       | 18,629 (since your last merge on Oct 27) |
| Your commits                                            | 142                                      |
| Of upstream's: features / fixes / performance           | about 1,500 / 10,300 / 2,000             |
| Conflicts a plain `git merge` reports                   | 1,303                                    |
| Real conflicts, once upstream's file moves are followed | 636 files, about 2,200 places            |
| Your changed files that merged cleanly                  | 229                                      |
| Your own new files carried over                         | 778                                      |

Most of the raw conflicts were noise. Upstream moved nearly every file into deeper folders and deleted about half of its unit tests.

| Area                                         | Conflicted files | Real conflicts                          |
| -------------------------------------------- | ---------------- | --------------------------------------- |
| Left sidebar                                 | 71               | 493 (376 were generated test snapshots) |
| Editor                                       | 93               | 272                                     |
| Tabs, command bar, quick commands, shortcuts | 95               | 187                                     |
| Source control and GitHub accounts           | 73               | 155                                     |
| VS Code, Data Studio, Unity, LSP, themes     | 8                | 134 (mostly translations)               |
| Projects, groups, saved data, Cmd+J          | 71               | 117                                     |
| App shell, settings, status bar              | 64               | 116                                     |
| Main process and terminal                    | 88               | 116                                     |
| Build, CI, docs, e2e                         | 40               | 95                                      |
| File explorer                                | 20               | 49                                      |
| Diffs                                        | 13               | 26                                      |

Full list: [conflicted-files.md](conflicted-files.md).

## Worth another look

Places where upstream now has its own version of something you built or replaced.

| Yours                                           | Upstream's                                                                                                                                  | Kept in the merge                              | My recommendation                                                                                    |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| **File explorer** (Pierre tree)                 | Much improved: names and text in one search, safe undo and redo, compact folders, a hidden-files shortcut, paging for big remote folders    | Your tree, with all of those added to it       | Keep yours. See the pictures below.                                                                  |
| **Project groups with a Group Wide workspace**  | Multi-repo projects (#58069): one task gets a worktree in every repo, one Source Control view, one combined PR and CI badge, shared secrets | Theirs; Group Wide was removed after the merge | Use theirs for work that spans repos.                                                                |
| **Drawer sidebars**                             | App rail with Dock-style auto-hide (#58143)                                                                                                 | Both; the rail stays off for you               | Try the rail for a day. Running both is the least tested combination here.                           |
| **One sidebar page per host**                   | All hosts in one list, with sections you can collapse and drag (#36012)                                                                     | Yours                                          | Keep yours, unless you often work across hosts at once.                                              |
| **Settings as a pop-up**                        | Settings as a full page                                                                                                                     | Theirs; the pop-up was removed after the merge | Done.                                                                                                |
| **Shared documents in the editor**              | Their own per-file record model                                                                                                             | Yours                                          | Keep yours, because diff editing depends on it. It is the most expensive part of every future merge. |
| **Pierre diffs you can edit**                   | Monaco diffs, with drag-to-select notes and Vim mode                                                                                        | Yours                                          | Keep yours.                                                                                          |
| **Language servers**                            | Go to definition, usages and hover with no server, including on remote hosts                                                                | Both; the language server wins where it runs   | Keep both.                                                                                           |
| **JSON language server**                        | JSON checking against SchemaStore                                                                                                           | Theirs                                         | Yours was switching theirs off.                                                                      |
| **22 bundled themes plus local VS Code themes** | Plugin themes, including Dark Modern and high-contrast GitHub                                                                               | Both, in one picker                            | Keep both.                                                                                           |
| **`orca tab create --split`**                   | The same flag, and it also works over SSH                                                                                                   | Theirs, plus your "fill an empty pane"         |                                                                                                      |
| **"Open links in a split" switch**              | Auto, Split or Tab                                                                                                                          | Theirs; your saved choice carries over         |                                                                                                      |
| **Text rows in the "+" menu**                   | A row of icons you can reorder                                                                                                              | Theirs, with your items as icons               | Check that you recognise your icons.                                                                 |
| **Cmd+J for search, Cmd+K to clear**            | Cmd+K for search                                                                                                                            | Yours                                          |                                                                                                      |
| **Commit list in Source Control**               | A Git Graph tab and a commit picker                                                                                                         | Theirs                                         |                                                                                                      |
| **GitHub account per project**                  | Linking several GitHub accounts, but only for cloud bots                                                                                    | Both; they don't overlap                       |                                                                                                      |

### The file explorer, side by side

| Upstream                                  | Merged (yours plus their features)      |
| ----------------------------------------- | --------------------------------------- |
| ![Upstream's explorer](upstream-tree.png) | ![The merged explorer](merged-tree.png) |

What theirs still does better: it shows a folder's load error under the folder, lets you click each part of a compact row, and flashes the file it reveals. What only yours has: indent guides and stripes, pasting files copied in Finder, a full menu on empty space, Unity handling, live updates inside linked folders.

## Your features after the merge

| Feature                                                      | State                                                                                                   |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| VS Code tab, workspace notes, scratch files                  | Kept                                                                                                    |
| Data Studio tab                                              | Removed after the merge, as unused                                                                      |
| Unity panel, console, tests and skill guide                  | Kept                                                                                                    |
| Language servers (18 of 19), app and editor themes           | Kept                                                                                                    |
| Editable Pierre diffs, gutter change bars, hunk peek         | Kept, moved from Pierre 1.3.5 to 1.7.3. Your patch is no longer needed.                                 |
| Explorer: linked folders, open with, `.meta` handling        | Kept                                                                                                    |
| Command bar, quick commands, popup terminal, bottom browser  | Kept                                                                                                    |
| Group frames, colours, icons, account pins, drag into groups | Kept                                                                                                    |
| GitHub, Claude and Codex account per project                 | Kept, and stricter: if the account is unavailable, git stops instead of using another login             |
| Stash, move changes between worktrees, git speed fixes       | Kept                                                                                                    |
| Usage bars that follow the focused pane, OMP status          | Kept                                                                                                    |
| Inline images saved long-term                                | Kept                                                                                                    |
| Prototypes, running servers, star prompt removal             | Kept                                                                                                    |
| Fork releases, updates from your repo, Unity package         | Kept. Your release now also publishes `stable.yml`; without it, Windows auto-update would have stopped. |

### Gone, or different

- Double-click on a workspace card to edit its details. Upstream removed it.
- The explorer's Names/Contents switch. One search box covers both, but results are a flat list, not a tree.
- The global "Delete workspace" shortcut. It now works only from the sidebar.
- Clicking a `localhost` link from a remote host now forwards the port, instead of always opening in Orca's browser.
- Compact folders are on by default. You can turn them off in the explorer's menu.
- Terminal colours now follow the app theme, so they may look different. The setting was already on in `stable`, but an earlier merge had disconnected it.
- 206 test cases you wrote, in files upstream deleted. They are listed in [dropped-tests.md](dropped-tests.md).

## What you gain

- **Windows and layout:** drag tabs, workspaces and projects into their own windows. Rounded tabs, new workspace cards, a floating workspace with full tabs and splits.
- **Editor:** Vim mode, format on save, git blame for the current line, Back and Forward, JSON schemas, more languages.
- **Browser:** Chrome extensions, saved passwords, importing history and logins, Memory Saver, annotation on remote pages.
- **Terminal:** a Rust terminal host that is on by default for macOS and Linux and keeps terminals running through updates, link previews, predictive typing on remote hosts.
- **Source control:** Git Graph, checks for GitLab, Gitea, Bitbucket and Azure DevOps, conflict resolution from the phone.
- **Agents:** Copilot, Cursor, DeepSeek, Hermes, Droid and Antigravity in chat, forking a chat from any reply, plan mode, switching agent mid-chat, automatic account switching at usage limits (off by default).
- **Orca Bots:** agents that answer in Slack, Telegram, Discord and Lark. This is the biggest new area, and it adds a "Bots" section to your sidebar.
- **Phone:** about 360 new features.
- **WSL 2.0, a plugin marketplace, and faster worktree creation.**

## Problems found and fixed along the way

These would have been silent losses:

- VS Code, Data Studio and notes tabs disappeared after a restart, because upstream's main process now owns tab layout and didn't know them.
- Saved editor themes such as `dracula` were wiped, because upstream reused your setting names with different values.
- Text edited only in a diff was lost in a crash. Separately, a tab could look saved while its text wasn't.
- After switching a project's GitHub token, the previous account's pull request could still be shown.
- Files opened with Orca while it was starting were dropped.
- OMP usage was received but never shown.
- Startup loaded 40% more code than upstream. It is now within about 2%.

## Checked

| Check                                                               | Result                                                                                                                                             |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Typecheck: desktop, CLI, web, mobile                                | 0 errors                                                                                                                                           |
| Lint (53 steps) and ratchets                                        | pass, except one step: it flags 411 style issues in your own older code, mostly type casts and design-system rules. It already failed on `stable`. |
| Builds: desktop, CLI, web client, macOS native                      | pass                                                                                                                                               |
| Unit tests in and beside changed code (1,834 files)                 | 9,975 pass, 10 fail                                                                                                                                |
| Real app, hidden: upstream's core journeys plus your specs (75 run) | all but 3 pass                                                                                                                                     |

- **The 10 unit failures:** 9 also fail on untouched upstream on this Mac. The tenth passes when run alone.
- **The 3 app failures:**
  - The TypeScript language server spec fails when its download from GitHub stalls. It passed in 3 of 6 runs.
  - Pi chats surviving a restart also fails on untouched upstream, because it needs a packaged app.
  - Creating a file in the explorer passes about 3 times in 4. This is a bug already in `stable`: if a terminal takes focus just as the name box opens, you get an "untitled" row that isn't on disk. From reading the code, New File then does nothing until you reopen the workspace. Not fixed here.
- After the full unit run I made small lint fixes in about 25 files. Those were typechecked and the tests beside them were run, not the full set again.

## Before you ship it

1. **Back up your Orca profile first.** Saved data from `stable` loads in the merge. Going back from the merge to `stable` is untested.
2. **Pushing to `stable` cuts a release.**
3. **Not tested at all:** Windows, Linux, a packaged build, SSH or paired hosts, a phone.
4. **Packaging now needs a Rust toolchain**, because the terminal host is a required binary. Check your release workflow with a manual run.
5. **Leave automatic account switching off if you use account pins.** A pinned project should keep its account, but nobody has tested the two together.
6. **Upstream can change some behaviour remotely.** WSL host and agent-state rules are downloaded from `stablyai/orca`.
7. **Look at in the app:** theme switching, drawers with the app rail on, quitting with a VS Code tab open, closing unsaved files.

To try it with its own separate profile: `cd ~/orca/workspaces/orca/merge-remote && pnpm dev`

## Keeping up

98 more upstream commits landed while this merge was being made, about 330 a day. Two months took a full rebuild of the conflict history. Merging every week or two would let git follow the file moves by itself, and most weeks would be small.

## Details by area

Each covers what was kept, decisions with file and line, and what was given up from upstream. They were written during the merge, so some "Needs attention" items have been fixed since; this page is current.

- [Left sidebar](details/sidebar-ui.md)
- [Projects, groups and saved data](details/projects-data.md)
- [File explorer](details/explorer.md)
- [Editor](details/editor.md)
- [Diffs](details/diff.md)
- [Source control and accounts](details/source-control.md)
- [Tabs, command bar and shortcuts](details/tabs-commands.md)
- [App shell and settings](details/shell-chrome.md)
- [Main process and terminal](details/main-terminal.md)
- [VS Code, Data Studio, Unity, LSP and themes](details/integrations.md)
- [Build, CI and docs](details/build-ci-docs.md)
