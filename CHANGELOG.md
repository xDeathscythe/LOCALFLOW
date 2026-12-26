# Changelog

## Unreleased

- Dictation can paste even when global shortcuts are unavailable on macOS or Windows.
  Settings → Dictation shows each input status and opens the relevant macOS privacy pane.
  A failed paste leaves the transcript on the clipboard. After a successful paste, LocalFlow
  restores the previous clipboard unless you copied something else.
- macOS packages sign the app and bundled programs with the same identity across updates.

- Nothing is lost on a busy computer or between two of them: text typed in a page that is renamed elsewhere is saved;
  a page clicked while Notes starts stays open; undo pressed right after an edit takes back that edit; AI chats written
  on two computers at once keep the messages of both; two computers that were apart make one page of a repeating
  template; the notes store waits for a file that is read at the moment and starts again by itself after a failure.
- **More services with your own key** (Settings → Connections, everything off until a key is entered): live links and
  table cells for Asana, Trello, Figma, Zendesk, Salesforce, Dropbox, Box and Confluence, Zoom links without a key or any
  request; synced databases of Asana projects, Trello boards, Zendesk tickets, Salesforce objects or queries and Figma
  projects. Jira, GitHub and Asana can be two-way per synced database (off at first): status (Jira through its
  transitions), name, assignee and due date go back; when both sides changed a field the service wins and your value
  becomes a comment on the row, a refused change stays here with a notice in the inbox. GitHub pull request comments and
  reviews become comments on the task they name. A web address in a table shows the live state of the pull request, file
  or ticket it names (a switch on the URL property turns it off). Import → From a service brings an Asana project, a
  Trello or monday.com board, Jira issues or a Confluence space straight into a database or page tree.
- Third audit of every screen, menu and setting (`docs/audit.md`, findings 38–57), with two lasting tests:
  `npm run test:ui-crawl` presses every safe control in the Mac and Windows form and checks errors, dead controls,
  covered or cut-off text, names, Escape, keyboard and contrast in all four themes; `npm run test:ui:notes-day` uses
  Notes for a long day as someone who left Notion, up to 2,000 pages.
- Notes: Ask AI and Comment in the block menu work again; "Suggest edits" in the page menu is suggestion mode (the AI
  version is "Suggest edits with AI…"); the import dialog reports its own import; right-to-left titles stand right;
  long titles end with an ellipsis in the path; comments push the page aside instead of hiding it; Escape closes
  version history and other panels also after a click outside their buttons.
- Notes stays quick when many pages change at once (local API, sync, AI): 2,000 new pages with Notes open took 107 s,
  now about 7 s.
- Errors are sentences: a broken speech engine, a folder that cannot be written, a file that is no backup, a stopped
  Codex service; Meetings says why Transcribe is off when the computer cannot record meeting audio.
- Faint text and "Move to Trash" reach 4.5:1 contrast in all four themes.
- **Notes can replace Notion for one person.** `docs/notion-features.md` compares 976 abilities one by one and says
  where each is, or what it would take. In short:
  - Import: Notion exports (HTML and Markdown & CSV, zips in zips, a newer export updates the first), Word, Evernote,
    Trello, Jira, Asana, monday.com, Google Keep and Docs, Confluence, OPML, EPUB, Excel, CSV, HTML, Markdown, PDF.
    A report says what an export does not contain.
  - Pages: new editor with all blocks, columns by dragging, synced blocks edited in place, embeds, code with Mermaid,
    mentions, reminders, comments, suggestions, versions with comparison, covers, icons, own emoji, slides.
  - Databases: 11 views (table, board, list, gallery, calendar, timeline, chart, feed, map, form, dashboard, own
    views), formula language with 94 functions, relations, rollups, sub-items, dependencies, sprints, templates,
    buttons, automations, archive, history. Databases of 0.3.23 open unchanged.
  - Workspace: search over everything (Cmd/Ctrl + K, and Cmd/Ctrl + Shift + K above any app), Home, Inbox,
    Calendar, sidebar tabs, tab groups, split view, page windows, several workspaces, Trash, daily backups, export as
    Markdown, HTML, PDF, PowerPoint or a website folder, web clipper for Chrome, Edge and Firefox.
  - AI with the connected Codex account: Ask with sources and approval, skills, own agents, autofill, building of
    databases and forms. A local API, an MCP server and webhooks, all off until switched on.
  - Sync between the owner's computers, end-to-end encrypted, both versions kept when the same text was changed twice.
- Code blocks: "Tidy code" also for SQL, XML, PHP, Python, Rust, Go, TOML, shell, Zig, C, C++, C#, Java,
  Objective-C, Protobuf, Arduino and Verilog, all on this computer and loaded only when first used. ABAP, Agda,
  Dhall, Idris, PureScript, Racket, HCL, Solidity and Zig are coloured by grammars of their own.
- Embeds: any web page can be embedded. LocalFlow first reads whether the site allows frames (its answer headers)
  and uses the site's oEmbed frame when it offers one; otherwise the block says why and offers a bookmark. GitHub
  gists show their files as code; Framer, Abstract, Sketch, Hex and Slideshare are in the embed menu. Bookmarks take
  title, author, provider and picture from oEmbed (Figma, Slideshare and every site that names an oEmbed address),
  and a private Google file says that it is private instead of showing the sign-in page.
- Spelling: a right click on a misspelled word in a page shows the suggestions of the system's spell checker
  (macOS spelling, Windows spell checking) in LocalFlow's own menu, with "Add to dictionary"; a correct word opens
  the block menu as before.
- Places: "Look up addresses" in Settings → Places and maps (off at first) lets place properties search addresses
  with OpenStreetMap's Nominatim (only when asked, one request a second, the app named only as LocalFlow).
  "Current location" fills in the position: on macOS from Location Services (LocalFlow asks once), on Windows from
  the web view with Windows' location permission; a refusal says where to allow it.
- Calendar: a click on an entry of a database opens its details: location, guests, description, colour, reminder
  and repeat (every day, week, two weeks, month or year, until a day), stored in the row (Location, Guests,
  Description and Color properties, added when first used; reminder and repeat in the date). Shift-click chooses
  several entries; drag one or use the bar to move them together, Delete removes them, each with undo. One day of a
  repeating entry can be deleted alone. Google events stay read only.
- AI: "Compare models" beside the model menu lists what the connected account says about each model (description,
  effort levels, default effort, pictures) and marks speed, intelligence and cost as unknown.
- Import: Confluence spaces keep their page tree also from the breadcrumbs, and their info, warning, tip and note
  panels, code with its language, tasks, expand sections, status labels, mentions, emoticons and listed attachments.
  WorkFlowy's completed items stay crossed out, an outline saved as text becomes a nested list, checklists of HTML
  exports (Quip, Confluence) become task lists, and Dropbox Paper's .paper files are named with how to export them.
- Databases, used for real work (`tests/ui-database-work.test.mjs`): a name typed into a new row survives Escape, also
  when typed before the row was there, and keys typed after Tab are no longer lost; a rollup or formula that is not set
  up yet stays empty instead of showing "Error", and a new rollup takes the only relation; formula and rollup numbers
  line up on the right; a cell being typed and writes on their way are saved when a window closes or the app quits;
  300 pasted spreadsheet lines take about 0.1 s instead of 6.5 s and are one step to undo; tables copied from web
  pages paste cell by cell and copied cells paste as a table into documents; a CSV merge can be undone and redone;
  text typed right after inserting a linked view or a new database goes below it; no empty band under a table in a
  page; timeline bars too short for their name show it beside them, month names stay in sight, rows without
  sub-items show no open arrow; calendar day numbers stand under their weekday; a view loads once when it opens.
- Grouped tables: opening a row with sub-items no longer empties its group ("Load more" with nothing above), and
  sub-items made from the row menu go into the group of their parent, in the order made. Sums, averages and other
  calculations are written in the format of their property (1200.5, not 1,200.50). Keys typed after Tab while a new
  row is still being made (more Tabs, a number, Enter) are carried out instead of lost.
- Long tables: in a full page the next rows come by themselves when the end is in sight, and "load more" only reads
  the next rows instead of all shown ones again: scrolling through 5,000 rows takes 1.5 s instead of 6.4 s of clicking,
  through 50,000 rows 9 s instead of 211 s.
- Board by keyboard: the arrows go up and down a column and across to the next column; Alt + left or right arrow
  moves the card to the next column and keeps the focus on it.
- Database views: feed posts start their text under the title; chart bars of a few categories are no longer
  hairlines; timeline names beside short bars keep clear of dependency arrows.
- Database buttons and automations: what a button did is one step to undo and redo; undoing an edit also takes back
  what automations did after it and no longer starts them again (which made duplicate pages). Renaming a template
  renames its page; pages made by a repeating template are named like it; template actions open with the right arrow.
- Pages: Enter in a page picker before its list is there chooses once it is; a key typed right after a panel closes
  goes into the text.
- History and Files keep recordings and transcripts, with search, retention and an off switch (`docs/audit.md`).
- Settings: sections, "Follow the system" theme, open at login, tray or menu bar icon on or off.
- Windows: buttons in the top strip get their clicks and no longer lie under the window buttons.
- A page made while Notes starts no longer stays hidden until the next change.
- The tests that open windows run only after a graphical change (`AGENTS.md`, `scripts/graphical-tests.mjs`).
  Interface tests use a hidden browser (`tests/ui-harness.mjs`).
- New packages: mermaid, pdfjs-dist, prettier, lowlight, unpdf; cloudflared is part of the packages.
- Meetings, on Windows and macOS: `/meet` puts meeting notes with Summary, Notes and Transcript into any page; kinds of
  summary (sales call, stand-up, team meeting, own instructions) that also read what you typed; Catch me up, Decisions,
  Questions to ask, More detail and Make tasks over a meeting; meetings from uploaded recordings; the audio of a meeting
  as one file; a meetings database with date, attendees and series, and Filed in; Join for calendar events; a notice to
  copy into the call; one of your agents after a meeting (off at first); filters and groups on the Meetings page.

## 0.3.24 (2026-12-26, Windows and macOS)

- Windows: `install-windows.ps1` downloads, checks and installs a release and adds shortcuts. GitHub now builds the
  complete Windows package and installs it once before a release (`.github/workflows/windows-release.yml`).

- Meetings, redone on Windows and macOS (`docs/meetings.md`). The notch itself changes shape through
  the offer, recording, paused, working and finished states: its green part is always the same
  element, the clock and both level meters travel with it. One click starts, without opening the app.
- The language is decided for every stretch of speech from what the meeting has shown so far and the
  languages chosen in Meetings, instead of once per 15 s chunk. Chunks end at a pause, not mid-word.
- A finished transcript can be translated, or transcribed again with other languages.
- New Meetings page, live view, meeting note, transcript and settings in all four themes.
- macOS records meetings: the microphone and the audio of the call app or of the whole computer
  (macOS 14.4 or later; earlier versions record the microphone). macOS asks for both permissions once.
- LocalFlow offers to record when an app uses the microphone and plays sound at the same time, on
  both systems. Voice messages only use the microphone and are never offered.
- If the audio of the call is unavailable, the microphone is still recorded and the notch says so.
- Note anywhere: Control + Option + N (macOS) or Ctrl + Alt + N (Windows) opens a small note above
  any app, including full-screen apps. It is saved in the normal Notes store. See `docs/note-anywhere.md`.
- The notch has a new shape: meetings open a nearly square card, and it meets the screen edge with the same round curve as before. Icons are smaller and the selection is a pill.
  Niwa (two stars), dictation (a sound wave) and meetings (two speech bubbles) have new icons and stay in the same place in every open state.
- The notch moves with springs instead of fixed easing. An interrupted movement keeps its speed.
- macOS: hovering opens the notch. WebKit follows the pointer only in the key window, which the
  notch never is.
- A shortcut that begins a longer one waits 0.2 s for the rest of it. On macOS this applies to the
  Niwa shortcut, Ctrl + Option.
- Windows: AltGr no longer counts as Ctrl + Alt. A shortcut recorded with AltGr in an earlier
  version has to be recorded again.
- Notes: text typed right after adding an image goes below it instead of replacing it.
- The note has the glass of the sidebar in the dark and light themes and is solid in the static ones.
- Shared files changed (retest on Windows): `backend/hotkey_watcher.py`, `host/shortcuts.cjs`,
  `desktop/service.cjs`, `public/edge*`, `src-tauri/src/{edge,edge_region,native,main,quick_note}.rs`,
  `src/components/NoteEditor.tsx`, `src/components/ShortcutEditor.tsx`, `vite.config.ts`.
- Optional local add-on for Windows (`scripts/install-claude-agent-windows.ps1`) and macOS
  (`scripts/install-claude-agent-macos.sh`): Claude Opus 5.6 as a coding model, run by the
  Claude Code installed and signed in on the computer. Tasks run in the background
  beside Codex and voice, with progress, approvals, follow-ups in the same session and stop;
  Niwa can start and manage them by voice. Builds do not contain the Claude Agent SDK, and
  without the add-on nothing changes. With it, the home conversation moves to a new Codex
  thread once (messages stay) because Codex fixes a thread's tools when it starts.
- macOS: clicking the Dock icon brings back a closed LocalFlow window.
- GitHub Actions builds the app shell and runs the shared checks on Windows and macOS for
  every change (`.github/workflows/platforms.yml`).

## 0.3.23 (2026-12-12, Windows)

- The widget and recording panel block the browser menu and print shortcut from the moment they load.

## 0.3.22 (2026-12-12, Windows)

- The edge widget stays under the pointer as it expands. Only its visible shape accepts clicks.

## 0.3.21 (2026-12-12, Windows)

- The edge widget and recording controls request that WebView2 disable browser menus and shortcuts.
- Whisper now uses the same language prompt for automatic and manual selection after detecting Serbian or English. It still decodes the recording once.

## 0.3.20 (2026-12-07)

- macOS: `scripts/install-macos.sh` builds `LocalFlow.app` from `main` (Tauri shell, Node
  host, Swift helpers, headless Chromium) and installs it in `~/Applications`, with Python
  and single-pass Whisper in the profile. `npm run dist:mac` builds the app only.
  `LOCALFLOW_CODESIGN_IDENTITY` signs it so privacy permissions survive updates.
- macOS: global shortcuts ask for Accessibility and Input Monitoring once, explain where to
  allow them, and start on their own once access is granted.
- macOS: note images load (`localflow-asset://localhost` instead of the Windows
  `http://localflow-asset.localhost` origin). Overlays follow the active Space. A profile
  other than the default (`LOCALFLOW_USER_DATA`) gets its own WebKit store (macOS 14+).
- macOS: account credentials are encrypted with AES-256-GCM using a key kept in the login
  Keychain (Windows keeps DPAPI). The remote tunnel finds a Homebrew `cloudflared`.
- macOS: note PDF export prints with the bundled Playwright headless shell; Windows keeps
  WebView2 printing.
- macOS: Select Copy recognizes text with Vision (`runtime/tools/localflow-ocr`, same
  result shape as Windows OCR) and asks for Screen Recording access instead of capturing
  only the wallpaper. The copy hint names Cmd+C.
- Not available on macOS yet: meeting audio recording, the Ctrl + right-click selection
  menu in other apps, xVASynth, the Windows MCP connector.
- Shared files changed (retest on Windows): `desktop/service.cjs` (PDF route, macOS input
  access), `host/account/secure-store.mjs`, `host/remote/tunnel.mjs`, `host/notes/pdf.cjs`
  (font fallback), `host/notes/pdf-browser.cjs` (new, macOS only), `public/screen-text.js`,
  `src/lib/asset-url.ts`, `src-tauri/tauri.conf.json` (CSP `localflow-asset:`),
  `scripts/stage-native-runtime.cjs`, `scripts/stage-dependency-notices.cjs`,
  `package.json` (`dist:mac`). Rust webview builders use `ProfileWebview`, which on
  Windows is the same `data_directory` call; `cargo check --target x86_64-pc-windows-msvc`
  passes without warnings.

## 0.3.19 (2026-12-07)

- macOS: the Tauri shell compiles and runs (`npm run desktop:dev`). Windows-only native code
  (WebView2, DWM, UI Automation, WASAPI meeting capture, Windows OCR, PDF printing) is now
  behind `cfg(windows)`; macOS builds use their own paths or report the feature as unavailable.
- macOS window: system traffic lights over the page, under-window vibrancy that stays active,
  the window appearance pinned to LocalFlow's theme, no Windows caption buttons. The first
  sidebar row holds the sidebar toggle and back/forward history, as in the macOS app 0.1.118.
- macOS profile is `~/Library/Application Support/LocalFlow`, the folder the earlier macOS
  app used, so notes and settings carry over. The Node host runs in its own process group and
  is stopped with it.
- macOS global shortcuts and paste use the Swift helper `runtime/tools/localflow-input`
  (same JSON-lines protocol as `backend/hotkey_watcher.py`).
- macOS screen capture for Niwa uses `screencapture` (Screen Recording permission).
- Meetings on macOS say that meeting audio recording is Windows-only for now, instead of
  failing; startup no longer reports a meeting recovery error there.
- Shared files changed (retest on Windows): `desktop/service.cjs`, `host/runtime-config.cjs`,
  `src/main.tsx`, `src/App.tsx`, `src/styles/layout.css`. Windows code paths are unchanged;
  `cargo check --target x86_64-pc-windows-msvc` passes without warnings.

## 0.3.18 (2026-12-07)

- Merged the macOS dictation work from `main` (35c6086) into the Tauri line. Shared code now
  carries the macOS paths: playback through `afplay`, CPU voice cloning for XTTS and OmniVoice,
  per-platform lookup of the Codex binary, Python and voice environments, and Ctrl + Option as
  the Niwa shortcut on macOS.
- The desktop service keeps the worker's last transcription config and answers
  `get-transcription-config` with it.
- Settings show the active model cache and data folder instead of fixed Windows paths.
- The voice runtime check asks each engine only for its own reference audio and accepts the
  paths set in `LOCALFLOW_XTTS_REFERENCE_AUDIO` and `LOCALFLOW_OMNIVOICE_REFERENCE_AUDIO`.
- The Electron shell files from the macOS commit are not part of this line. The last macOS
  Electron build is tagged `mac-electron-0.1.118`. The Tauri shell does not run on macOS yet.
