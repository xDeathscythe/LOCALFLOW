# Audit of every screen (the first two audits: everything outside Notes; the third: the whole app)

25 December 2026, version 0.3.23, commit 33c3280. Every screen was opened with the real feature host in the hidden browser (`tests/ui-harness.mjs`) at 1280×820 and 900×600; every control was followed in the code to its host function and, where there is one, to Rust, Swift and Python. The window tests, Windows, microphone, speech models, signed-in accounts and voice calls were **not** run in this audit ("not run" below).

State: **works**, **fixed** (was broken, found here, repaired in this branch), **left** (not repaired, with the reason).

## Findings

| # | Where | What was wrong | State |
| --- | --- | --- | --- |
| 1 | History | Kept only the recordings of the running app; everything was lost on quit | fixed: transcripts stored on disk with search, play, copy, rename, delete, send to note, clear all, retention, off switch |
| 2 | Files | Showed three texts about the current session and had no other function | fixed: list of kept and imported audio with play, transcribe again, show in Finder / File Explorer, delete audio, space used |
| 3 | Files | Recordings of earlier runs stay in the temporary folder for ever, never shown | fixed: Files shows their number and size and deletes them on request |
| 4 | Recording files | The file name was made of process and sequence number, so a later run could overwrite an older recording | fixed: a finished recording moves to History under its own id |
| 5 | Settings, cleanup | "Temperature" and "Beam size" were sliders that could not be moved and showed values the worker does not use | fixed: removed |
| 6 | Settings, access | "Checking cleanup access…" stayed for ever while cleanup was off | fixed: the account state is always read |
| 7 | Settings, model | "Checking your hardware…" stayed when the model could not be loaded | fixed: shows loading, the reason, or where the model runs |
| 8 | All pages | Host errors (for example missing macOS access for shortcuts) and failed model or language changes were shown only on Transcribe | fixed: a message on every page that can be dismissed |
| 9 | Settings, voice output | Serbian texts in the English interface, in the interface and in the host | fixed |
| 10 | Shortcuts | Ctrl+O and Ctrl+R are watched in the whole system: Ctrl+O in another program opened LocalFlow's file picker | fixed: Import works only while LocalFlow is in front; Reset also while a dictation runs |
| 11 | Shortcuts | While editing, every key was captured, so the keyboard could not leave the row | fixed: Esc cancels |
| 12 | Shortcuts | On a Mac typed keys were labelled "Alt" and "Win"; a conflict named the shortcut and not its function | fixed |
| 13 | Shortcuts, Select Copy | Texts did not match the function ("Toggle duplex voice"; "F2 + F3" even after a change) | fixed |
| 14 | Light glass theme | Main buttons and links were white on white | fixed |
| 15 | Transcribe | Text of 8–10 px; the recording dock ran into the wave below 1000 px | fixed |
| 16 | Chat | An empty "Changes" panel was open from the start and covered the whole chat at 900 px | fixed: opens on request |
| 17 | Chat composer | The access menu was cut to "As" in a narrow chat | fixed |
| 18 | Chat, MCP connectors | Only a box for raw JSON; a connector could not be turned off or removed | fixed: form, switch, remove |
| 19 | Settings | One page of eleven cards; the account button was laid out like a card | fixed: five sections |
| 20 | Settings, selected cards | The chosen option was visible only by colour | fixed: `aria-pressed` |
| 21 | About | "Local application data" instead of the folder; no way to report a problem | fixed |
| 22 | Speech worker | A failure showed the whole Python trace | fixed: the reason is shown, the trace goes to the log |
| 23 | Scrub board | Not marked as the open page in the sidebar | fixed |
| 24 | Settings, access | Several Codex processes that start together on a new profile can stop one another; the check then failed and still showed "Checking…" | fixed: the start is repeated, and a failed check shows the reason with "Check again" |
| 25 | Brainstorm, chat | The name "Brainstorm space" stands twice above each other, also above a chat | left: the owner may redo this page |
| 26 | Niwa | Its note tools could not search, rename, delete, restore or edit rows | fixed, see `docs/parity/ai.md` |
| 27 | Tests | `tests/project-notes.test.mjs` failed on macOS because the temporary folder is a link | fixed |
| 28 | Tests | `test:tts` and the Windows part of `test:shortcuts` failed on a Mac: they expected Windows paths and the Windows hook watcher | fixed in the second audit, see below |

## Screens and controls

| Screen | Controls | Result |
| --- | --- | --- |
| Window | sidebar button, back, forward (macOS); minimise, maximise, hide (Windows) | works; Windows not run |
| Sidebar | Brainstorm space, Notes, resize handle (mouse and keyboard) | works |
| Profile menu | Transcribe, Meetings, Files, History, Account, Settings, Shortcuts, About, identity | works; closes with Esc and gives the focus back |
| Brainstorm | six spaces, prepare, open, talk, feedback, pin, branch, Save to Notes, Chat | works with prepared data (`npm run test:brainstorm`); generation not run |
| Chat | new chat, projects (add, rename, archive, restore, delete), model, effort, access, files, send, stop, approvals, undo, diff, activity, earlier messages | works with the test client (`npm run test:workspace`, `test:niwa`); a real answer and voice not run |
| Chat settings | connect, conversation kind, browser, connectors, private memory | works; Chrome connection not run |
| Background tasks | start, open, follow-up, stop, approve, remove | works with the test client (`npm run test:claude`); appears only with the Claude add-on |
| Transcribe | new session, language, cleanup level, copy, download, record, stop, retry, import, save to notes, recent | works; microphone and models not run |
| Meetings | read only | see the last section |
| Files, History | see findings 1–4 | works (`npm run test:history`, `npm run test:ui-audit`) |
| Account | Google sign-in, setup, check, calendar, remote notes, devices | works up to the sign-in page (`npm run test:account`); a real account not run |
| Settings | theme, edge panel, language, shortcut mode, model, cleanup level, access, cleanup model, live voice, voice output, browser | works; model and voice downloads stop at the confirmation, not run further |
| Shortcuts | edit, save, cancel for six functions | works; global capture not run |
| About | details, copy, releases, report | works |
| Select Copy | sidebar button and shortcut | opens the native selection; not run |
| Scrub board | title, editor, reshape, undo rewrite, save note | works; rewriting not run with a real account |

## Meetings and edge panel (read only, owned by another session)

- Meetings: the green icon and button use colours outside the four themes.
- Meetings: in the hidden browser the page shows "The native meeting recorder state could not be verified", because the harness answers native calls with nothing. This is expected there.

## Second audit, after the merge of all areas

25 December 2026, branch `t3/pptx-local-api-audit`. Every screen outside Notes and every value of Settings was opened again
with the real host in the hidden browser at 1280×820 and 900×600, in dark, light, static black and static white
(`npm run test:ui-audit`: `tests/ui-audit.test.mjs` for the screens, `tests/ui-settings.test.mjs` for the effect of each
Notes setting). Windows was not run.

| # | Where | What was wrong | State |
| --- | --- | --- | --- |
| 29 | Settings → Notes, "When Notes opens" | Offered "The first page in the sidebar", which Notes does not know; it acted like "the page I used last". The inbox, which Notes offers, was missing | fixed: the same three choices as in Notes |
| 30 | Settings → Notes | No date and time format, although every date has one | fixed: "Dates" and "Times" set the look of every date without its own format (database cells, date mentions, calendar), default unchanged |
| 31 | Date picker | Started the week by the system language, not by "Week starts on" | fixed |
| 32 | Settings → Connections | Only raw JSON for MCP; nothing ready for Claude Code, the Claude app or Codex; no program for scripts | fixed: ready texts for Claude Code, the Claude desktop app, Codex (address and program), other MCP clients, the command line and HTTP, for the system it runs on; `bin/localflow-notes` |
| 33 | Notes chat, Download | No PowerPoint | fixed: own slide writer, also as a format of the page export |
| 34 | Tests | `test:tts` expected the Windows layout and a Windows voice installation | fixed: macOS checks its own paths and runs real synthesis when Piper is installed, else says so; Windows unchanged |
| 35 | Tests | `test:shortcuts` ran the Windows hook watcher on every system | fixed: Windows runs it as before; macOS replays keys and mouse side buttons through its event-tap helper (`tests/macos-mouse.test.cjs`, new mouse replay in `scripts/macos-input.swift`) |
| 37 | Windows, Notes header | The window buttons stood over "Ask AI", and the drag strip of the title bar covered every button and link of the header, so a click moved the window instead | fixed: the header keeps room for the window buttons and its controls lie above the drag strip; `tests/ui-audit.test.mjs` clicks Ask AI in the Windows rounds (the real Windows shell not run) |
| 36 | Code | Unused: Notion metadata enrichment (`host/notes/notion-metadata.mjs`), a view request nobody sent, and twelve exports nobody imported | removed |

### Every value of Settings

| Tab | Value | Takes effect | Proof |
| --- | --- | --- | --- |
| General | Theme (four themes) | at once, every window | ui-audit, four rounds |
| General | Edge panel | at once | ui-audit; the panel itself is the edge session's |
| General | Account, Shortcuts, History links | open their page | ui-audit |
| Dictation | Language, shortcut mode, model, cleanup level, cleanup model | sent to the speech worker | ui-audit (states); the worker itself not run |
| Niwa & AI | Codex sign-in, API key, voice output, browser | stored, checked with "Check again" | ui-audit with the stand-in; a real account not used |
| Notes | Your name | comments, mentions, "Assigned to me" | ui-settings (stored), workspace tests |
| Notes | When Notes opens | Notes opens Home, the inbox or the last page, also after a restart | ui-settings |
| Notes | Week starts on | date picker and calendar | ui-settings |
| Notes | Dates, Times | every date without its own format | ui-settings |
| Notes | Font, small text, full width of new pages | each new page | ui-settings |
| Notes | Check spelling | the notes area | ui-settings |
| Notes | Notifications for reminders | system notices stop; the inbox still gets them | ui-settings (stored); the notice itself is checked in `host/notes/workspace/workspace-host.cjs` |
| Notes | Empty the trash | pages older than the chosen days go for good | ui-settings |
| Notes | Automatic backup, folder, copies | a daily backup while LocalFlow runs, the newest copies stay | ui-settings (stored), `npm run test:export` (daily backup) |
| Notes | AI switches, model, effort, approval, web, memory, name, instructions, style | used by every AI action in Notes | `npm run test:ai`, `npm run test:ui-ai` |
| Connections | Browser | Niwa's browser tools | ui-audit; Chrome not run |
| Connections | Allow connections, port, tokens, webhooks | the local API and MCP server | `npm run test:local-api` |

## Third audit, after meetings were redone and the new notch

26 December 2026, branch `t3/full-app-ui-audit`, version 0.3.23. Done through the running interface with the real
feature host in the hidden browser (`tests/ui-harness.mjs`), in the Mac form (macOS window controls, Cmd) and the
Windows form (own caption buttons, Ctrl), at 1280×820 and 900×600, in dark, light, static black and static white.
Two new tests do the work and stay:

- `npm run test:ui-crawl` (`tests/ui-crawl.test.mjs`): visits every screen and Settings tab, the profile menu and every
  dialog and menu a control opens; presses every control that is safe with made-up data; fails on errors and unhandled
  rejections, controls with no effect, controls covered by others, cut-off text, controls without a name, controls
  outside the window, Escape that does not close what a control opened, keyboard traps, focus without a visible mark
  and text below 4.5:1 (3:1 for large text) in all four themes. About 1½ minutes per platform form; `--deep` also
  presses every item of every menu that opens (about 3 minutes per form).
- `npm run test:ui:notes-day` (`tests/ui-notes-day.test.mjs`): a long day in Notes as someone who left Notion (below).

Not pressed by the crawl, with the test that covers them: delete, clear, empty, sign in or out, download, install,
record, start a meeting, send, stop, import, restore and publish (`test:ui-audit`, `test:history`, `test:import`,
`test:export`, `test:account`, `test:meeting-ui`, `test:ui:notes-day`); window buttons (`test:shell`).

### Findings

| # | Screen | Control | What was wrong | What was done |
| --- | --- | --- | --- | --- |
| 38 | Notes, page | Block menu (⋮⋮) → Ask AI | Did nothing: the menu closed the AI panel it had just opened | fixed: the action keeps its panel; crawl `--deep` |
| 39 | Notes, page | Block menu → Comment | Did nothing, same cause | fixed, same change |
| 40 | Scrub board | Block menu → Ask AI | Did nothing (same editor) | fixed, same change |
| 41 | Notes, page menu (⋯) | Suggest edits | Opened an AI dialog, while the block menu's "Suggest edits" (and Notion's) is suggestion mode: one name for two functions | fixed: "Suggest edits" turns suggestion mode on and off for the page; the AI dialog is "Suggest edits with AI…"; on a locked page it says why it cannot start; notes-day `suggestions` |
| 42 | Notes, Import | Import after an earlier import | The dialog showed the earlier import's report as "complete" while the new one still ran; a test or a person then saw the wrong numbers and an empty workspace | fixed: the dialog follows the job it started; notes-day `export-import` |
| 43 | Notes, whole window | Pages written from outside (local API, sync, AI) while Notes is open | Every change made every window reload the whole page tree: 2,000 pages took 107 s instead of 7 s and the window froze for more than 15 s afterwards | fixed: changes of the tree reach the windows at most every 80 ms (the first at once); now 5.7–7.2 s, Notes opens in 1.2 s; notes-day `thousands` counts the events that reach the window (86 instead of about 2,000) |
| 44 | Version history | Escape | Did not close it after a click on the page preview, and no panel holding a list or menu closed with Escape once the focus had left it (`useOutsideEscape` took the panel's own list for a panel on top) | fixed in `escape.ts`; version history, picture viewer, AI build dialog and remote notes use it; notes-day `versions` |
| 45 | Notes, page | Title of a right-to-left page | Arabic and Hebrew titles stood on the left while their text stood on the right | fixed: titles follow their text (`dir=auto`) in pages, peeks and the Scrub board; notes-day `titles` |
| 46 | Notes, header path | Long title | Cut off hard under "Ask AI" without an ellipsis or a way to read it | fixed: each crumb ends with an ellipsis, the open page keeps the most room, the full title is its tooltip; notes-day `titles` |
| 47 | Notes, tabs | Tab of a long title | The page icon was squeezed to a dot | fixed |
| 48 | Notes, comments | Comments panel at 900 px with the sidebar open | Lay over the page and hid the text being commented on | fixed: it pushes the page aside unless the pane itself is narrower than 620 px; crawl (Windows form, 900 px) |
| 49 | Notes, page menu | Move to Trash in light themes | Pink text on white, 2.4:1 | fixed: the theme's danger colour, 6.5:1; crawl contrast |
| 50 | All screens | Faint text (dates in search, "Add section", key hints in menus) | 3.9–4.3:1 in dark and static white | fixed: faint text is 4.5:1 or more on menus and the sidebar in all four themes; crawl contrast |
| 51 | Every page | Message after a failed speech engine | "The local speech worker exited (1). ModuleNotFoundError: No module named 'numpy'" | fixed: "The speech engine is incomplete: its part “numpy” is missing. Install LocalFlow again to repair it." and sentences for missing memory, a missing model, a missing program and other stops; `test:runtime` |
| 52 | Notes, export and backup | A place that cannot be written | "ENOENT: no such file or directory, mkdir '…'" | fixed: "The folder “…” does not exist any more. Choose another place." and sentences for no permission, a full disk and a file in place of a folder; `test:export` |
| 53 | Notes, Restore a backup… | A file that is no backup | "This is not a ZIP file." | fixed: "This is not a LocalFlow backup."; `test:export` |
| 54 | Brainstorm, chat | Codex stopped | "Codex service stopped. Reconnect Niwa." named no existing button | fixed: "The Codex service stopped. Connect Codex again in Settings → Niwa & AI." beside the "Connect Codex" button |
| 55 | Meetings | Transcribe | Greyed out without a reason when the computer cannot record meeting audio | fixed: a sentence says why (the native recorder's own warning when it gives one) |
| 58 | Notes, page menu | Present, with the page also open at the side or in split view | Two presentations started on top of each other; Escape ended only one | fixed: one editor presents (and one toggles suggestion mode); notes-day `tabs`; found by crawl `--deep` |
| 56 | Brainstorm | Page title | "Brainstorm space" stands twice above each other (#25) | left: Brainstorm is audited, not redesigned |
| 57 | Notes, page | Version history | Opens after about 0.8 s the first time, because its code is loaded then | left: later openings are immediate; noted for a later preload |

The last run of `--deep` (542 controls with their menus) left two kinds of notes besides #58: search results for
pages that the crawl itself had just made and renamed could not always be clicked within 1.5 s while the list
refreshed (they open normally by keyboard and mouse in `test:ui:workspace` and the Notes day), and “Turn into wiki”
is greyed out for a page that is not a database parent, as intended.

### Notes with delayed answers

Closing the backup result refreshes the tree, tabs and workspace in place. The Notes day opens the next page once,
without retrying. The database recovery check stops the host without flushing and reopens the same temporary profile.
It checks separate windows, Escape, a newer stored value and the recovery notice. Run
`npm run test:database-recovery` with the release interface. Set `LOCALFLOW_TEST_LATE=200` to exercise delayed replies.

### Screens and controls of this audit

| Screen | Controls pressed (Mac form / Windows form) | Result |
| --- | --- | --- |
| Brainstorm | spaces, Try again, Connect Codex, Chat, composer, model, effort, access, projects | works; generation not run (no account) |
| Notes | sidebar (search, Home, Inbox, Calendar, All pages, favorites, recent, sections, tree rows and their menus, Templates, Import, Trash, Notes settings), workspace menu, Notes menu, tabs, page menu and all its items, block menu and its items, insert menu, comments, Ask AI | works after 38–50 |
| Transcribe, Files, History | every button except record, import and delete | works |
| Meetings | title, call audio, microphone, languages, calendar offer, settings | works after 55; recording not run |
| Account | Continue with Google (opens the browser), Connection setup | works up to the browser |
| Settings | five tabs, every choice and field | works; the speech engine message after 51 |
| Shortcuts, About | edit, Escape, copy, links | works |
| Scrub board | title, editor, block and insert menus, reshape field, Save note | works after 40 |
| Profile menu | every entry, Escape | works |

### The Notes day

`npm run test:ui:notes-day` in the Mac and the Windows form, with made-up data. Each step checks the result in the
stored notes, not only on the screen.

| Step | What a person does | Checked |
| --- | --- | --- |
| import | brings in a Notion export (HTML zip, 16 pages, 2 databases) | report, pages open |
| long-page | writes 12 days by keyboard with headings, lists, to-dos and quotes (`"` and a space, as in Notion) | 12 headings, 12 to-dos, 12 quotes stored; found by search |
| titles | 300-character, emoji, Arabic and Hebrew titles | nothing runs out of the sidebar, tab, path or header; right-to-left titles stand right |
| nest | drags a page into another, moves one two levels down with Move to… (Cmd/Ctrl+Shift+P) | stored tree, path |
| tabs | second tab, split view, page window | split pane shows the page; the shell is asked for a window |
| search | Cmd/Ctrl+K for a word | first result, opens |
| favorites, templates | star, "Use template Project" | stored, page made |
| comments | comment on selected text | stored |
| suggestions | page menu → Suggest edits, types | stored as suggestion, mode ends |
| versions | edits, opens history, Escape after a click on the preview, restores an older version | text back |
| trash | Move to Trash, restore from Trash | back in the sidebar |
| export-import | Export everything (Markdown & CSV) and import it into a new empty workspace | every title back as often as before, the long page's headings and text |
| backup | Back up now, a new page, Restore a backup… | the new page is gone, the count is the same |
| reminder | Remind me… with a note | stored |
| publish | Export… → Website into a folder | `index.html` written |
| workspaces | new workspace, back | pages kept apart |
| keyboard | new page, text, move, search, back, close and reopen a tab with keys only | stored tree |
| thousands | 2,000 pages in 20 parents | times below |

Measured on the Mac (16 GB, other work beside it), Mac form / Windows form:

| What | Time |
| --- | --- |
| Import of the Notion export | 0.18 s / 0.18 s |
| One typed letter on a long page | 2.2 ms / 2.2 ms |
| Search window, typed word to first result | 38 ms / 139 ms |
| Export of everything / import of that export | 77 ms / 183–282 ms |
| Backup / restore | 80 ms / 83 ms |
| Writing 2,000 pages through the host with Notes open | 5.7–7.2 s (107 s before #43); one run while other work kept the computer at a load of 34 took 83 s |
| Opening Notes with 2,000 pages | 1.2 s / 1.3 s (5.5 s before #43) |
| Search among 2,000 pages | 91–96 ms |
| Moving a page among 2,000 | 0.2 s |
| Expanding a parent of 99 pages / opening a page | 43–48 ms / 35–107 ms |

### Not tried here, and why

- The real shells (Tauri on Windows and macOS), the notch, window buttons, tray menus and global shortcuts: the window
  tests (`tests/native-*`) open windows on the screen and were not run by rule; the "Windows and macOS" workflow runs
  them after a graphical change.
- Windows itself: this computer is a Mac. The Windows form of the interface ran in the hidden browser; the Windows
  host, paths and packaging are checked by the workflow.
- Microphone, speech models, meeting recording, voice, Codex and Google accounts, Chrome connection: not available in
  the hidden browser with made-up data.
- `public/edge*`, `public/spring.js`, `src-tauri/src/edge.rs`: owned by another session, not touched; the crawl found
  nothing in them because the edge panel is a separate window.
