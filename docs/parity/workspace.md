# Workspace, search, import, export: comparison with Notion

Written 25 December 2026 on branch t3/notion-abilities-parity. IDs are those of docs/notion-features-raw.md. "Other area"
means that the ability belongs to the editor, the database interface, AI or meetings and is listed there.

Totals: 137 done, 69 other area, 51 not applicable, 32 partial, 6 missing, 1 needs.

How it was checked: all tests ran on macOS. The interface tests also ran with the Windows keys and title bar
(`tests/ui-workspace.test.mjs --windows`), still in a browser on macOS. The native shell was type-checked for macOS and
for Windows (`cargo check`), and nothing of it was run: no window may open on this computer. "Compiled, not run" below
means exactly that. No real Notion export was available; the import is tested with a made-up workspace written after
public descriptions of the format.

## Workspace and sidebar

| id | status | where, proof or reason |
| --- | --- | --- |
| nav.sidebar-tree | done | NotesTree.tsx; open branches are remembered. ui-workspace.test (pages, organize), tree-motion |
| nav.sidebar-db-views | done | views below a database in the tree, a click opens that view. ui-workspace.test step starter. |
| nav.sidebar-drag | done | before, after, inside, between sections, several pages with Shift, undo. ui-workspace.test step drag |
| nav.sidebar-toggle | done | Cmd/Ctrl+\\, button, shows itself at the left edge. ui-workspace.test step sidebar |
| nav.sidebar-resize | done | was there before (PanelResize.tsx) |
| nav.sidebar-section-collapse | done | Sidebar.tsx, stored in the workspace |
| nav.sidebar-section-reorder | done | drag a heading, or Move up / Move down in its menu |
| nav.sidebar-section-sort | done | section menu: by hand, last edited, newest, title |
| nav.sidebar-section-limit | done | section menu: 5 to 50 or all, rest behind "n more" |
| nav.sidebar-pane | done | Section menu, "Open beside the page" (SectionPane.tsx): search with sub-pages, sort, keep open, new page. ui-workspaces.test step pane |
| nav.sidebar-tabs | done | up to six tabs with name, icon and own sections; add, order, reset, delete with undo (Sidebar.tsx, workspace key tabs). ui-workspaces.test step side-tab, notes-activity.test |
| nav.sidebar-tab-items | done | "Choose sidebar entries": show, hide and order the entries of each tab, also by dragging; sections as before. ui-workspaces.test step entries |
| nav.sidebar-pin-view | done | pin on a view in the page tree, at most three per tab. ui-workspaces.test step pin-view |
| nav.sidebar-page-shortcut | done | page menu "Add to the sidebar", by dragging, or a section of shortcuts. ui-workspaces.test step side-tab |
| nav.favorites | done | star in the page bar, menu, All pages; order by drag. ui-workspace.test step favorites |
| nav.recents | done | section Recent, Home, All pages > Recent, empty search |
| nav.recents-sync | needs | a server: the account sync would have to carry workspace settings to other devices |
| nav.private-section | done | section Private; without other people every page is private |
| nav.shared-section | not applicable | needs other people |
| nav.library | partial | LibraryView.tsx: All, Recent, Favorites, Top level, Archived. No tabs for meetings and agents |
| nav.library-filter | done | title, kind, database rows, shown details, sort by every column. ui-workspace.test step library |
| nav.library-bulk | done | move, favorite, icon, Trash with undo. ui-workspace.test step library |
| nav.home | done | HomeView.tsx with chosen widgets. ui-workspace.test step home |
| nav.my-tasks | done | homeTasks over every database with a status or done checkbox. notes-workspace.test, ui-workspace.test step home |
| nav.home-calendar | done | widget Today: databases, reminders and the connected Google calendar with a Join link. Google part not verified with a real account |
| nav.home-db-widget | done | widget Database view |
| nav.new-page-button | done | opens an untitled page at once and asks above it where it belongs (DraftPlace.tsx). ui-workspaces.test step new-page-place |
| nav.new-item-menu | done | page, database, folder, template, meeting note, AI chat, AI agent; the last three open their own part of LocalFlow. ui-workspaces.test step new-menu |
| nav.breadcrumb | done | Breadcrumb.tsx in the header. ui-workspace.test step page |
| nav.breadcrumb-siblings | done | the "/" before a page lists the pages beside it (click, not hover) |
| nav.back-forward | done | per tab, buttons and Cmd/Ctrl+[ ]. ui-workspace.test step history |
| nav.open-on-start | done | last pages, Home, inbox, calendar, all pages, first page of the sidebar, AI chat, or any page. ui-workspaces.test step start-page (a page); the others share the same code |
| nav.hover-preview | other area | page body, see docs/parity/editor.md |
| nav.side-peek-links | done | Alt/Option+click on any page link, also in the text; menu "Open at the side" |
| ws.name-icon | done | Notes settings > You; the icon is stored, the sidebar shows the name |
| ws.multiple | done | host/notes/workspaces.mjs: one database file each, switch, create, rename, icon, order, delete with Trash. The first stays notes/workspace.sqlite, unchanged for earlier versions. Reminders and schedules of closed ones still run. notes-workspaces.test, notes-activity.test, ui-workspaces.test. Leaving a workspace needs other people |
| ws.multi-account | not applicable | account area |
| ws.auto-account-switch | not applicable | account area |
| ws.settings-search | done | search field in Notes settings |
| ws.quick-jump-settings | done | commands "Go to …" in the search. ui-workspace.test step search |
| ws.trash | done | TrashView.tsx: search, kind, preview, restore, delete for good, emptying after 7 to 365 days (off until chosen, so that nothing old is lost by an update). ui-workspace.test step trash, notes-workspace.test |
| ws.trash-undo-toast | done | ui-workspace.test steps delete and drag |
| ws.emoji-library | other area | page body, see docs/parity/editor.md |
| ws.usage-storage | done | Notes settings, Storage: database, files and both together for the open workspace. notes-activity.test, ui-workspaces.test step storage |
| ws.reset-app | done | Notes settings, Delete all notes: typed confirmation, full backup first, settings and other workspaces stay. notes-activity.test, ui-workspaces.test step delete-all |
| ws.custom-domain-handle | not applicable | hosted |

## Settings and preferences

| id | status | where, proof or reason |
| --- | --- | --- |
| set.theme | partial | four themes, Cmd/Ctrl+Shift+L switches light and dark; no "follow the system" |
| set.high-contrast | done | Notes settings > Appearance: system, standard, high (themes.css data-contrast) |
| set.language | not applicable | the interface of LocalFlow is English by rule of the project |
| set.week-start | done | Notes settings > Start; used by the calendar page |
| set.timezone | done | automatic or a chosen zone, used where a moment is shown (edited, inbox, versions, calendar once it uses src/lib/dates.ts). A local time without zone stays what it says. ui-workspaces.test step dates checks the formats |
| set.open-links-app | partial | localflow-note links open the app; there is no browser version to choose |
| set.startup | done | tabs come back. ui-workspace.test step restart |
| set.new-tab-search | done | search, Home or a new page |
| set.menu-bar | partial | the tray icon is always there, now with Search notes and New page; it cannot be hidden |
| set.command-search-hotkey | missing | needs a new action in the shortcut watcher (host/shortcuts.cjs, backend) which another area owns; the shell already opens the search with "view:search" |
| set.open-at-login | missing | needs a login item on macOS and a Run entry on Windows with a switch in the app settings |
| set.zoom | done | Cmd/Ctrl + − 0 and Notes settings, stored. The shell sets the size of the web view: compiled for both systems, not run |
| set.spellcheck | partial | on/off for the text; the corrections come from the menu of the system web view |
| set.smart-quotes | other area | page body, see docs/parity/editor.md |
| set.default-skin-tone | other area | page body, see docs/parity/editor.md |
| set.profile | done | name, color with letters, or a picture cut from an uploaded image; shown on Home, in comments and at people. ui-workspaces.test step picture. No drawn portraits |
| set.profile-discoverable | not applicable | people |
| set.view-history-privacy | done | switch "Count how often I open a page"; the counts never leave this computer |
| set.beta-channel | missing | LocalFlow has no beta channel |
| set.auto-update | not applicable | hosted; updates are not part of Notes |
| set.developer-mode | done | bar with the IDs of page or database, view, parent and revision, and of the block once it has one (the editor gives a block an ID with its first link or comment), and Copy ID in the menu. ui-workspaces.test step storage |

## Pages

| id | status | where, proof or reason |
| --- | --- | --- |
| page.create | done | new page at once with title selected; an empty page offers table, board, list, gallery, calendar, timeline, form, template, import (Starter.tsx). ui-workspace.test steps new-page, starter. AI start: AI area |
| page.create-notion-new | not applicable | hosted |
| page.subpage | done | any depth in the tree, import and export; sub-page blocks: page body, see docs/parity/editor.md |
| page.icon-emoji | other area | page body, see docs/parity/editor.md |
| page.icon-set | other area | page body, see docs/parity/editor.md |
| page.icon-upload | other area | page body, see docs/parity/editor.md |
| page.icon-bulk | done | All pages > select > Icon (pagesLook) |
| page.cover | other area | page body, see docs/parity/editor.md |
| page.cover-unsplash | not applicable | hosted |
| page.font-style | done | page menu, was there before |
| page.small-text | done | page menu |
| page.full-width | done | page menu |
| page.toc-floating | other area | page body, see docs/parity/editor.md |
| page.lock | done | page menu and command |
| page.move-to | done | dialog with search, several pages, undo. ui-workspace.test step library. Blocks: page body, see docs/parity/editor.md; into another workspace with "To another workspace…" (notes-activity.test) |
| page.duplicate | done | copies are numbered (1), (2), also a copy of a copy. notes-activity.test, ui-workspaces.test step copies |
| page.copy-link | done | Cmd/Ctrl+L |
| page.undo-redo | done | text by the editor; moving, deleting, archiving and finishing tasks by the Undo message |
| page.version-history | other area | page body, see docs/parity/editor.md |
| page.version-diff | other area | page body, see docs/parity/editor.md |
| page.version-restore | other area | page body, see docs/parity/editor.md |
| page.version-link | not applicable | people |
| page.archive | done | banner with date, hidden from sidebar, search and exports of everything, with sub-pages. ui-workspace.test step archive, notes-workspace.test |
| page.word-count | done | page menu and page information (words, characters) |
| page.word-count-selection | other area | page body, see docs/parity/editor.md |
| page.last-edited | partial | dates in the menu, page information and All pages; "by whom" needs people |
| page.updates-log | done | page menu, Updates: written, renamed, moved, commented, values, restored and more, also for the pages inside; starts with this version. notes-activity.test, ui-workspaces.test step updates |
| page.analytics | partial | openings of the last four weeks as bars, number and last opening; viewers need other people |
| page.find | other area | page body, see docs/parity/editor.md |
| page.find-replace | other area | page body, see docs/parity/editor.md |
| page.customize-backlinks | other area | page body, see docs/parity/editor.md; the list itself is the store method backlinks (notes-workspace.test) |
| page.customize-comments | other area | page body, see docs/parity/editor.md |
| page.present | partial | the full-screen page of before; slides: page body, see docs/parity/editor.md |
| page.translate | other area | AI area |
| page.open-new-window | done | tab, own window (notes_shell.rs), side, middle, full. ui-workspace.test steps peek, window. The native window is compiled for both systems, not run |
| page.print | done | export as PDF |
| page.turn-into-wiki | done | page menu, was there before |
| page.set-as-instructions | other area | AI area |
| page.request-to-edit | not applicable | people |
| page.report | not applicable | people |
| page.verify | done | verification: page body, see docs/parity/editor.md; here the check mark in search and a notice in the inbox after expiry |
| page.uid-url | not applicable | account |
| page.available-offline | done | everything is stored locally |

## Template gallery

| id | status | where, proof or reason |
| --- | --- | --- |
| tgal.starter | done | 17 own templates (templates.ts). ui-workspace.test step templates |
| tgal.gallery | not applicable | hosted |
| tgal.duplicate | not applicable | hosted |
| tgal.sell | not applicable | hosted |

## Search

| id | status | where, proof or reason |
| --- | --- | --- |
| search.quick | done | Palette.tsx, Cmd/Ctrl+K and P. 20,000 pages: 8 to 50 ms (median, notes-workspace.test). ui-workspace.test step search |
| search.sort | done | best, last edited, oldest edit, newest, oldest |
| search.filter | partial | title only, kind, in page, created or edited in a range. Created by and teamspace need people |
| search.archived | done | filter "Archived too" |
| search.exact | done | "words in quotes", notes-workspace.test |
| search.preview | done | page beside the list in windows from 900 px, check mark for verified pages |
| search.open-options | done | Mod+Enter tab, Alt+Enter side, Mod+L link |
| search.cjk | done | Chinese, Japanese, Korean, Thai, Lao, Khmer, Burmese; accents are ignored. notes-workspace.test |
| search.pdf | done | text of attached PDF files (unpdf in its own thread). The reader is tested through the PDF import; scanned PDFs have no text |
| search.command | partial | from the tray or menu bar ("Search notes") it opens the search in the main window; no small window of its own and no hotkey |
| search.connected-apps | not applicable | hosted |
| search.ai | other area | AI area |
| search.voice | not applicable | hosted |

## Import

| id | status | where, proof or reason |
| --- | --- | --- |
| import.markdown | done | many files, folders, ZIP; Obsidian links, pictures and callouts, front matter. notes-import-job.test |
| import.word | done | headings, lists, tables, pictures, links, footnotes, comments. notes-import-job.test (small made-up file) |
| import.html | done | with pictures; Confluence HTML too. notes-import-job.test |
| import.csv | done | new database with guessed types; into an existing one with mapping: database area (databaseImportCsv). notes-import.test |
| import.pdf | done | text and the file itself; layout is not rebuilt. notes-import-job.test |
| import.zip | done | docx, csv, tsv, txt, md, html, xlsx, ods, epub, opml with folders. Old .xls is not read (binary format; the message says to save it as .xlsx) |
| import.gdocs | partial | through a .docx or HTML download; no sign-in |
| import.evernote | done | .enex files with notes, tags, to-dos, attachments. No sign-in needed |
| import.trello | done | JSON export of a board: cards, lists, labels, dates, checklists, comments |
| import.asana | partial | CSV export |
| import.monday | partial | Excel or CSV export |
| import.confluence | partial | HTML export as ZIP with the page tree. Made after the public format, not tested with a real export |
| import.granola | partial | as Markdown or text files |
| import.jira | partial | CSV export |
| import.others | partial | Google Keep (Takeout JSON) and everything that writes Markdown, HTML, OPML or CSV |
| import.progress | done | phase, count, cancel, report, list of earlier imports. ui-workspace.test step import |
| import.open-md | done | "Open with" LocalFlow shows up to ten files for reading, "Save as a page" keeps one. ui-workspace.test step open-file; the registration is compiled for both systems, not run |

## Export and backup

| id | status | where, proof or reason |
| --- | --- | --- |
| export.pdf | done | paper, scale, landscape, files, sub-pages, comments. notes-export.test on macOS; Windows prints in the shell (compiled, not run) |
| export.html | done | notes-export.test follows every link of every page |
| export.markdown | done | notes-export.test, the ZIP can be imported again |
| export.options | done | ExportDialog.tsx |
| export.view-filter | done | "As the first view shows them" |
| export.workspace | done | Notes settings or command, with index.html |
| export.members | not applicable | admin |
| export.chart-image | other area | charts, database interface |
| export.scheduled-api | not applicable | admin |
| backup.snapshots | done | own backup file with everything, automatic daily backup with folder and count, restore with a safety copy. notes-export.test, ui-workspace.test step settings |

## Keyboard shortcuts (cmd = Mac, ctrl = Windows/Linux)

| id | status | where, proof or reason |
| --- | --- | --- |
| key.find | other area | page body, see docs/parity/editor.md |
| key.search | done | ui-workspace.test step search; with text selected Cmd/Ctrl+K stays the link of the editor |
| key.copy-page-link | done | NotesPage.tsx |
| key.back | done | ui-workspace.test |
| key.forward | done | ui-workspace.test |
| key.peek-prev | other area | row peek, database interface |
| key.peek-next | other area | row peek, database interface |
| key.dark-mode | done | NotesPage.tsx |
| key.sidebar | done | ui-workspace.test |
| key.new-page | done | ui-workspace.test |
| key.new-window | done | opens the current page in a new window |
| key.open-new-window | done | Alt+Shift+click |
| key.open-new-tab | done | Cmd/Ctrl+click and middle click |
| key.new-tab | done | shows the search, Home or a new page |
| key.close-tab | done | ui-workspace.test |
| key.reopen-tab | done | ui-workspace.test |
| key.switch-tab | done | Ctrl+Tab, Ctrl+Shift+Tab, Cmd/Ctrl+1–9 |
| key.workspace-number | done | Ctrl+Shift+number on a Mac, Alt+Shift+number on Windows. ui-workspaces.test step own-tabs, also with --windows |
| key.workspace-prev-next | done | Ctrl+Shift+[ and ] on a Mac, Alt+Shift+[ and ] on Windows; same handler as the numbers, not pressed in a test |
| key.os-emoji | done | the system does it |
| key.enter | other area | page body, see docs/parity/editor.md |
| key.shift-enter | other area | page body, see docs/parity/editor.md |
| key.comment | other area | page body, see docs/parity/editor.md |
| key.bold | other area | page body, see docs/parity/editor.md |
| key.italic | other area | page body, see docs/parity/editor.md |
| key.underline | other area | page body, see docs/parity/editor.md |
| key.strike | other area | page body, see docs/parity/editor.md |
| key.link | other area | page body, see docs/parity/editor.md |
| key.inline-code | other area | page body, see docs/parity/editor.md |
| key.equation | other area | page body, see docs/parity/editor.md |
| key.tab | other area | page body, see docs/parity/editor.md |
| key.shift-tab | other area | page body, see docs/parity/editor.md |
| key.block-0 | other area | page body, see docs/parity/editor.md |
| key.block-1 | other area | page body, see docs/parity/editor.md |
| key.block-2 | other area | page body, see docs/parity/editor.md |
| key.block-3 | other area | page body, see docs/parity/editor.md |
| key.block-4 | other area | page body, see docs/parity/editor.md |
| key.block-5 | other area | page body, see docs/parity/editor.md |
| key.block-6 | other area | page body, see docs/parity/editor.md |
| key.block-7 | other area | page body, see docs/parity/editor.md |
| key.block-8 | other area | page body, see docs/parity/editor.md |
| key.block-9 | other area | page body, see docs/parity/editor.md |
| key.zoom-in | done | see set.zoom |
| key.zoom-out | done | see set.zoom |
| key.zoom-reset | done | see set.zoom |
| key.parent-page | done | NotesPage.tsx |
| key.fill-right | other area | page body, see docs/parity/editor.md |
| key.fill-down | other area | page body, see docs/parity/editor.md |
| key.alt-drag | other area | page body, see docs/parity/editor.md |
| key.esc | other area | page body, see docs/parity/editor.md |
| key.select-block | other area | page body, see docs/parity/editor.md |
| key.space | other area | page body, see docs/parity/editor.md |
| key.arrows | other area | page body, see docs/parity/editor.md |
| key.shift-arrows | other area | page body, see docs/parity/editor.md |
| key.toggle-select | other area | page body, see docs/parity/editor.md |
| key.shift-click | other area | page body, see docs/parity/editor.md |
| key.delete | other area | page body, see docs/parity/editor.md |
| key.duplicate | other area | page body, see docs/parity/editor.md |
| key.edit-selected | other area | page body, see docs/parity/editor.md |
| key.block-menu | other area | page body, see docs/parity/editor.md |
| key.move-block | other area | page body, see docs/parity/editor.md |
| key.toggle-all | other area | page body, see docs/parity/editor.md |
| key.last-color | other area | page body, see docs/parity/editor.md |
| key.modify | other area | page body, see docs/parity/editor.md |
| key.copy-block-link | other area | page body, see docs/parity/editor.md |
| key.present | done | Cmd+Option+P, Ctrl+Alt+P |
| key.ai | other area | AI area |
| key.command-search | missing | see set.command-search-hotkey |
| key.undo | other area | page body, see docs/parity/editor.md |
| key.move-to | done | NotesPage.tsx |
| key.refresh | done | saves first |
| key.search-copy | done | Cmd/Ctrl+L in the search |
| key.nav-ui | done | tree, lists, menus and dialogs by keyboard; dialogs keep the focus |

## Notifications and reminders

| id | status | where, proof or reason |
| --- | --- | --- |
| notif.inbox | done | InboxView.tsx, grouped by page. ui-workspace.test step reminder |
| notif.inbox-filter | done | all, unread, snoozed, archived; by kind |
| notif.inbox-actions | partial | read, unread, archive one or all read, snooze, undo; no reply inside the inbox |
| notif.reminders | done | on pages, on dates in properties and text, repeating. notes-workspace.test, ui-workspace.test step reminder |
| notif.desktop | done | notes_shell.rs: UNUserNotificationCenter on macOS (asks at the first notice), toast on Windows, both open the page; badge on the Dock, dot on the taskbar. Compiled for both systems, not run |
| notif.push | not applicable | account |
| notif.email | not applicable | hosted |
| notif.page-follow | not applicable | people |
| notif.slack | not applicable | account |
| notif.teams | not applicable | account |
| notif.meeting-detect | other area | meetings area, was there before |
| notif.verification | done | a notice the day after the verification ends (reminders.mjs) |

## Calendar (Notion Calendar app)

| id | status | where, proof or reason |
| --- | --- | --- |
| cal.accounts | partial | the Google calendars of the connected account; iCloud and Outlook need their own sign-in in the account service |
| cal.db | done | up to 40 databases, moving and stretching writes the date, new entries, done entries. ui-workspace.test step calendar |
| cal.views | partial | month, week, day, 30-day agenda; weekends, week numbers, all-day row. No free number of days, declined events are not filtered |
| cal.agenda | done | agenda; it is the start view on narrow windows |
| cal.events | partial | entries of databases: create, move, stretch, open, undo. Google events are read only: the account service has no permission to write |
| cal.event-types | not applicable | account |
| cal.participants | not applicable | people |
| cal.conferencing | not applicable | account |
| cal.link-pages | done | "Make a note about it" on an event |
| cal.scheduling | not applicable | hosted |
| cal.blocking | not applicable | account |
| cal.timezones | partial | one other time zone for the shown times |
| cal.menu-bar | missing | needs a changing tray title or menu fed by the calendar; the meetings area already offers calls |
| cal.command-menu | partial | keys T, M, W, D, A and arrows, and the common search |
| cal.widgets | not applicable | phone |
| cal.settings | partial | week start, theme and notices are common settings; time format follows the system |
| cal.manage-colors | done | panel "Calendars" |

## Sites and publishing

| id | status | where, proof or reason |
| --- | --- | --- |
| site.publish | partial | export as a website folder that opens without a server and can be put anywhere; publishing it needs a server or an account at a host. notes-export.test |
| site.link-access | not applicable | hosted |
| site.expire | not applicable | hosted |
| site.domain | not applicable | hosted |
| site.slug | partial | readable file names from the titles |
| site.theme | partial | system, light, dark; favicon from the icon of the page; no share picture |
| site.header | partial | path, search, page menu; no own navigation links |
| site.seo | partial | title, description, "do not list" |
| site.analytics | not applicable | hosted |
| site.duplicate | not applicable | hosted |
| site.embed | not applicable | hosted |
| site.manage | not applicable | hosted |

## Desktop app

| id | status | where, proof or reason |
| --- | --- | --- |
| desk.apps | done | macOS and Windows |
| desk.tabs | partial | open, close, reorder, reopen, duplicate, restore at start, Cmd/Ctrl+1–9. ui-workspace.test step tabs. No preview on hover |
| desk.tab-pin | done | ui-workspace.test step tabs |
| desk.tab-groups | missing | tabs are a flat list; a group would be one more field of a tab |
| desk.windows | done | page windows with their own tabs, see page.open-new-window |
| desk.tray | done | Show, Search notes, New page, Quit |
| desk.deep-links | done | localflow-note:// opens page, view or block; strict check in notes_shell.rs with a unit test. ui-workspace.test (open-file uses the same way). Registration compiled for both systems, not run |
| desk.offline | done | everything is local |
| desk.offline-auto | done | everything is local |
| desk.file-association | done | see import.open-md |

## Mobile and tablet

| id | status | where, proof or reason |
| --- | --- | --- |
| mob.apps | not applicable | no phone app of LocalFlow in this repository |
| mob.home | partial | Notes fits 380 px (checked: page, Home, All pages, calendar, settings, inbox). ui-workspace.test step narrow. No swiping, no bottom bar |
| mob.toolbar | not applicable | phone app |
| mob.widgets | not applicable | phone app |
| mob.quick-note | not applicable | phone app |
| mob.share-sheet | not applicable | phone app |
| mob.shortcuts | not applicable | phone app |
| mob.spotlight | not applicable | phone app |
| mob.live-text | not applicable | phone app |
| mob.swipe | not applicable | phone app |
| mob.tablet | not applicable | phone app |
| mob.agents-app | not applicable | hosted |
| mob.layouts | other area | database interface |

## Web clipper and browser

| id | status | where, proof or reason |
| --- | --- | --- |
| clip.extension | partial | extensions/web-clipper for Chrome, Edge and Firefox: article, selection, page or link, any page or database, pictures stored locally. The LocalFlow side is tested (notes-clipper.test); the extension was not loaded into a browser. No Safari version (needs an app extension and an Apple developer account) |
| clip.url-prop | done | notes-clipper.test |
| clip.recipes | done | notes-clipper.test |
| clip.mobile | not applicable | phone app |
| clip.new-tab | not applicable | account |
