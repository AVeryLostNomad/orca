# Left sidebar merge

Paths below are under `src/renderer/src/components/sidebar/` unless they start with `src/` or `mobile/`.

## Fork features

| Feature                                                             | After merge                                                                                                                                                                                                          | What upstream changed around it                                                                                   |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| One sidebar page per host, with swipe                               | Adapted. Pages wrap upstream's list (`worktree-list/listing/PagedWorktreeList.tsx`, `use-sidebar-host-paging.ts`). Each page keeps its own scroll position. Collapsing Pinned or a folder lane is now per host page. | Upstream shows all hosts in one list with host sections (#36012, #53207, #55126)                                  |
| Project group frames                                                | Kept, on upstream's row measurement and sticky headers                                                                                                                                                               | Row virtualisation, header gaps and sticky rows rewritten                                                         |
| Coloured project names                                              | Kept for colours you picked. Automatic colours tint only the badge.                                                                                                                                                  | Project badges with letters and colours (#44653, #63820)                                                          |
| Extra project and group icon options                                | Kept, including the letters tab for groups                                                                                                                                                                           | Projects now draw through upstream's `RepoMark`                                                                   |
| Selectable groups with their own working directory (Group Wide row) | Kept in the main window. Not shown in popped-out windows.                                                                                                                                                            | Folder rows and row planning moved to `src/shared/sidebar-list`                                                   |
| Group account and agent pins                                        | Kept, opened from the group's menu                                                                                                                                                                                   | Group menu and dialogs restructured                                                                               |
| Drag projects into groups                                           | Adapted. The middle of a group header drops into it; the outer quarter at the top or bottom reorders.                                                                                                                | Upstream added root-level ordering of projects and groups (#39816) and dragging a project out into its own window |
| Nested groups                                                       | Kept. The tree now handles the same group id on two hosts and parent loops.                                                                                                                                          | Upstream groups can exist on several hosts                                                                        |
| Group-wide workflows                                                | Sidebar entry points kept. The workflow code itself is outside this slice.                                                                                                                                           | None in this slice                                                                                                |
| Drawer (peek) sidebar                                               | Kept. Rows stay mounted while the drawer is open.                                                                                                                                                                    | App rail pages can now hide the list without unmounting it                                                        |
| Scroll fixes                                                        | Kept (`useClampedVirtualScrollOffsetSync` in `worktree-list/viewport/use-virtualizer.ts`)                                                                                                                            | Virtualiser setup rewritten                                                                                       |
| Sidebar shortcuts                                                   | Order follows the visible host page. The toggle shortcut's handler is in the shell slice.                                                                                                                            | Shortcut order now comes from upstream's rendered-order code                                                      |
| Fold and unfold animation                                           | Kept, combined with upstream's scroll anchoring                                                                                                                                                                      | Group toggle rewritten                                                                                            |
| Prototypes (New menu, promote, remove)                              | Kept. Popped-out windows get upstream's plain New button.                                                                                                                                                            | Header actions rewritten                                                                                          |
| Fork changes to old workspace card files                            | Moved onto upstream's card template: project colour and read-only records                                                                                                                                            | Old card files deleted (#37647, #46833); cards redesigned (#55321)                                                |
| Double-click a card to edit its details                             | Dropped                                                                                                                                                                                                              | Upstream removed it                                                                                               |

## Upstream alternatives worth a look

- **Host sections in one list** (#36012, #53207, #55126).
  - Theirs: every host visible at once, with sections you can collapse and drag.
  - Yours: one uncluttered page per host, swipe, and separate scroll positions.
  - Recommendation: keep pages. Offer upstream's list as a setting if you often work across hosts.
- **Project badges** (#44653, #63820).
  - Theirs: distinct automatic letters, images and a click-to-edit card.
  - Yours: more icon choices and coloured names.
  - Recommendation: keep the current mix, which uses their badge with your icons and title colour.
- **Workspace card template** (#37647, #55321).
  - Theirs: card layouts that plugins and settings can change.
  - Recommendation: stay on theirs. The fork's card changes are now small additions to it.
- **Hide projects from the sidebar** (#41529) and **refresh a folder group** (#38423).
  - The fork had neither. Both were kept.

## Judgement calls

| Where                                                             | Upstream                                     | Fork                                   | Pick and why                                                                                                      | Risk                                                                        |
| ----------------------------------------------------------------- | -------------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `src/shared/sidebar-list/sections/project-group-membership.ts:29` | Groups matched across hosts by id            | Groups belong to one host              | Use the group on the project's own host, otherwise any group with that id. Both kinds of saved data keep working. | A project can still land in another host's group when its own host has none |
| `use-sidebar-host-paging.ts:28`                                   | Popped-out windows list all their workspaces | Reveal turns to the target's host page | Popped-out windows use one unpaged list and never turn pages                                                      | Low                                                                         |
| `worktree-list/listing/host-page-filter.ts:5`                     | Host filter chosen by the user               | Page picks the host                    | The page is applied as the host filter, so rows, counts and shortcuts agree                                       | A saved host filter has no effect inside a page                             |
| `worktree-list/drag/project-header-drag.ts:37`                    | Group headers reorder                        | The whole group header accepts a drop  | Edges reorder, middle drops in                                                                                    | The 25% edge may feel small                                                 |
| `worktree-list/listing/use-window-list-model.ts:139`              | No Group Wide rows                           | Always shown                           | Main window only, because window claims cover saved workspaces only                                               | Low                                                                         |
| `worktree-list/rows/RepoHeaderProjectActionsMenuContent.tsx:93`   | Move to a group on any host                  | Move within the host                   | Same host only, because the other host's page is not visible                                                      | See the next section                                                        |
| `worktree-list/rows/SectionHeaderTitle.tsx:33`                    | `RepoMark`                                   | Fork's own icon                        | `RepoMark`, with the title tint only for colours you picked                                                       | Projects without a chosen colour look different from before                 |

Files edited outside the slice:

- `src/renderer/src/components/settings/navigation/settings-project-tree.ts` and its test
- `mobile/src/worktree/project-sections/project-group-tree-sections.ts`
- `src/shared/folder-workspaces/folder-workspace-source-repos.ts`

## Given up from upstream

- Collapsible and draggable host sections, and per-host counts in one list. The reorder code is still in the list model (`handleReorderHostSections`, `setHostDragActive`), but nothing on screen uses it.
- Host names on the imported-worktree and new-external-worktree notices.
- Moving a project from its menu into a group on another host.

## Needs attention

**Verified after all slices landed**

- the typecheck reports 0 errors.
- 467 tests in 112 files pass: all of `components/sidebar/`, `src/shared/sidebar-list`, `src/shared/folder-workspaces`, and the settings project tree, workspace-cycle shortcut and scroll-offset tests.
- These specs pass in the real app: `workspaces/sidebar/card-title-rename` (3 tests), and `project-group-expansion-paint`, `workspace-notes-and-project-groups` and `sidebar-remount-clamped-scroll-offset` (4 tests together).
- The focus-read ratchet passes, and no left-sidebar file is reported by any ratchet.

**Rename by double-click**

- The app was fine. The spec timed out later, looking for `README.md` as one piece of text, and the fork's file tree splits file names for truncation. The spec now finds the tree item by name; its checks are unchanged.

**Goldens**

- There is nothing to regenerate. Upstream deleted the tests that read and wrote `__goldens__` (#38129, #38526), so nothing uses those files now.
- They are identical to upstream's copies and were left alone. That also means no snapshot test covers the fork's row order.

**Ratchet changes**

- `rendered-sidebar-worktree-order.ts` reuses the host list the page lookup already builds, so it is back to 1 focus read. `visible-worktrees.ts` has none.
- The host pager's baseline entry moved from `sidebar/index.tsx` to `use-sidebar-host-paging.ts`, where that code now lives.
- The fold animation moved out of `use-group-toggle.ts` into `group-toggle-transition.ts`. `RemoveFolderDialog`, `PromotePrototypeDialog`, `ProjectGroupAccountsDialog` and `use-sidebar-host-page-reveal.ts` now compile with React Compiler.
- `src/renderer/src/hooks/virtualizer-clamped-scroll-offset.ts` is now on the list of files React Compiler skips. Compiled, it could read an old list height, which would defeat the scroll fix.
- Fork dialogs in the sidebar now update their text when the language changes.
- The React Compiler ratchet still fails on files in `right-sidebar`, `pierre-diff` and `editor`, outside this slice.

**Not run**

- Mobile tests and the mobile type check, because `mobile/node_modules` is not installed. `mobile/src/worktree/project-sections/project-group-tree-sections.ts` was edited in this slice.

**Not checked in the running app**

- Swiping between host pages
- Frame spacing (`HEADER_ROW_TRAILING_GAP`)
- Fold animation
- Dropping onto group headers
- The drawer together with the app rail

**Known limits**

- A Group Wide workspace cannot be popped out into its own window.
- [INFERENCE] "Reveal current" may miss an active Group Wide workspace that has no saved folder workspace.
- The fork's "match terminal" sidebar appearance is not in the current appearance file. Upstream made Match Terminal a whole-window theme (#36567).

## Dropped-line audit

I checked all 44 files in `sidebar-ui.txt` and `explorer.txt` against the fork's own changes. **No behaviour had been lost, so nothing was restored.** Most entries were renamed, moved or rebuilt on upstream's code.

I deleted one leftover: `src/main/ipc/project-folder-link-path.ts`, an unused copy of `src/main/ipc/shell/project-folder-link-path.ts`.

### Still there, in another shape

`RS` is `src/renderer/src/components/right-sidebar/`.

| Fork code                                                                                           | Where it lives now                                                                                                                                                                                       |
| --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sameIdCopyCounts`, `isEmptyDuplicateCopy`: hide the empty copy of a group that exists on two hosts | `src/shared/sidebar-list/sections/project-group-tree.ts:115`. A throwaway test confirmed it: the empty copy is hidden, an ordinary empty group stays, and both copies stay when both are empty.          |
| `userHasFilters`: the host page does not count as a filter you set                                  | `worktree-list/listing/use-host-page-filters.ts:15`                                                                                                                                                      |
| `revealHostPageId`: only the page that owns a reveal acts on it                                     | `use-sidebar-host-paging.ts` and `worktree-list/listing/PagedWorktreeList.tsx:53`                                                                                                                        |
| Group Wide row style and edit limits                                                                | `worktree-list/rows/folder-row.tsx:191-201`                                                                                                                                                              |
| A lone project can still be dragged into a group                                                    | `worktree-list/rows/SectionHeader.tsx:109`                                                                                                                                                               |
| `hiddenUnityMetaRootsRef`: hide `.meta` files in text search                                        | `RS/file-explorer/content-search/useFileSearchRunner.ts:277`, using `src/renderer/src/components/unity/unity-meta-search-results.ts`. Searches with `.meta` hits now wait for the Unity folders to load. |
| `restoreDeletedFileForUndo`: Undo brings back the `.meta` file before its asset                     | `RS/file-explorer/mutations/file-explorer-delete-undo-snapshot.ts:96`                                                                                                                                    |
| `documentsToQuiesce`: save and settle open documents before a delete                                | `RS/file-explorer-deletion-documents.ts:81`. It now runs on Redo too.                                                                                                                                    |
| Listing linked folders that lead outside the project                                                | `src/main/ipc/filesystem/access/local-file-access-resolution.ts:252` and `src/renderer/src/lib/files/access/user-opened-local-path.ts:83`                                                                |
| Explorer rename, drag and watch guards                                                              | `RS/use-file-explorer-tree-state.ts:225-247`                                                                                                                                                             |

### Deliberately gone

- Double-clicking a card to edit its details. Upstream removed it.
- Pinned and folder-lane collapse shared across host pages. It is now per page.
- The fork's own sidebar "match terminal" mode. Upstream moves that setting to its Match Terminal theme (`src/shared/plugins/appearance/plugin-theme-settings.ts:130`).
- The fork's single-level sticky header code. Upstream's two-level version does the same when there are no host sections.
- The Names/Contents switch with its in-tree filter, and "Download" on remote folders. Both are explained in the explorer report.
- The `activate` option on `files.open`. Opening without moving the desktop is now the default, so `activate: false` is no longer needed.

### Checks

- the typecheck: 0 errors.
- 235 tests in 53 files pass, covering the sidebar list, explorer deletion and search, Unity and file access.
- Not covered by any test now: refusing folders that are not reached through a project link, and the linked-folder retry (the fork's tests for both did not survive the merge), and restoring `.meta` on Undo (the fork had no test for it). I checked these by reading the code only.
