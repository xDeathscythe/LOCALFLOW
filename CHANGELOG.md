# Changelog

## Unreleased

- Pausing Notes sync on Mac or Windows now stops a delayed reply from adding changes during the pause. Sync now picks them up when you resume.

- Desktop tests now check the current Stormy controls, parent pages in the Notes path, meeting filters and calendar navigation across month and year boundaries.
- GitHub installs the speech worker dependencies before testing Dictation settings. The interface audit checks keyboard focus fills and closes side panels before testing the controls behind them.
- Notes tests use distinct creation times for sorting, exercise reminders at a fixed local time and close the database before removing test files on Windows.

- Background dictation and voice prompts on Mac use the system microphone recorder so capture can start and finish while the main window stays hidden.

- Hold to speak on macOS and Windows checks for missed keyboard releases during dictation. A second press while the microphone opens no longer cancels the first release. Press to speak still requires a second press.

- Search previews show the first 6,000 characters without loading the full editor document. Notes reuses its editing tools while you work on a page.
- Switching notes reuses the page list. Search shows recent pages immediately and highlights matches faster in long notes. Creating a page saves only the new entry in the workspace tree.
- Clicking outside LocalFlow on Windows no longer reveals a second title bar behind the tabs.
- The desktop notch takes up less space when open. Its three buttons have a larger blue highlight and less padding.

- Stormy uses GPT-6.3-Astra when available for automatic selection. You can keep a different model for a chat and inspect reasoning effort and reported token usage in the answer details.
- Attach notes to a Stormy message and switch chats without losing drafts while LocalFlow stays open.

- Stormy has a permanent place next to Brainstorm and Notes. Its chat tabs use the Notes layout. Closing a tab keeps the conversation in its project.
- Meetings now separates recording from file import and shows the audio source, microphone and spoken languages before recording.
- Light Glass improves text contrast. The interface uses graphite and blue, with matching margins above and below open pages. The sidebar scrolls without a visible rail, and the note path shows only parent pages.
- Brainstorm explains how to add ideas. Focused controls use a soft background instead of a rectangular frame. Account screens share a new illustration.

- Notes tabs now share the 32 px title bar with the window controls. The selected tab slides next to the sidebar. One pair of arrows navigates both pages and sections. The page path and Ask AI sit below the tabs.

- Windows dictation pastes into the focused field again. If you copy something else before paste, LocalFlow keeps your new copy.
- Dictation now includes 150 ms of audio around speech by default to reduce invented endings. This also applies to recordings sent from paired phones and tablets. Custom padding settings still apply.

## 0.5.2 (2026-12-26, Windows, macOS, iPhone and Android)

- Meetings on macOS and Windows always show the newest state, such as **Stop notice** while the notice is being said.
- **A clear sidebar.** It holds Brainstorm, Notes, your pages and the profile button. Search and new page are buttons above
  the pages; Home, Inbox, Calendar, All pages, Templates, Trash and Import are in the **…** menu, where **Customize
  sidebar** pins any of them. Favorites and unread notices show themselves when there are some. Sidebars you arranged
  yourself stay as they are. Select Copy and Scrub board are in the profile menu.
- **One settings page.** Notes, Account, Phone, Shortcuts and About are tabs beside General, Dictation, AI and
  Connections, and options that existed twice are there once. It fits the smallest window.
- Notes: dates and times can be set back to the form of the system.
- Typing right after a click in a page always writes at the new place, on all systems. On a busy computer the text could
  replace what was selected before and join a heading with the paragraph above it.
- The hidden sidebar that shows at the window's edge closes again after a quick pointer, and stays while the pointer is
  over the pages of Notes (macOS and Windows).
- iPhone and Android now show the paired Mac or Windows computer’s inbox and Notes AI chats.
  Swipe to read or archive, hold to remind later, or use the page toolbar for mentions, shared
  comments and block actions. Synced page and row reminders can alert you with the app closed.
- On iPhone and Android, open a page, favorites, recents or a quick action from a home screen widget. Hold the app icon for a new note, dictation, a meeting or search. Use Shortcuts on iPhone to open, create, search or add to pages.
- Share text, web links, pictures and files to a page or database while offline. Read text and QR codes in downloaded page pictures on the phone. Settings can turn off page titles in system search.
- Edit database views, filters, sorts and properties on iPhone and Android. Cached changes sync with Mac and Windows. Review conflicts on the phone.
- On tablets and foldables, open two pages beside the tree, drag pages and rows, and use keyboard shortcuts for search, pages and settings.

- Dictation on macOS and Windows starts again right after the last text is ready. Before, a shortcut pressed while that
  text was being pasted could be ignored.
- Record a room meeting on iPhone or Android from a page or Recordings. After everyone agrees, you can pause, continue or lock the screen. Saved audio goes to your paired Mac or Windows computer for a meeting note with a transcript, speaker labels and a summary. Call audio from other apps is unavailable.
- Phone changes now build a Release app for the iPhone simulator and an installable Android APK.
  Windows release drafts include the development-signed Android APK for testing.
- The phone status bar stays readable when the app theme differs from the system theme.

- On iOS and Android, unfinished database text and number edits stay available for review after restarting.
- Notes recovers unfinished table and database panel edits after a forced quit. If the saved value changed,
  the draft is shown for copying. Escape cancels a new empty row even while it is being created. A cell
  edited after undoing a paste has its own undo step. Switching views, restoring a backup and deleting
  pages keep the latest selection when the store responds slowly.
- Notes waits for the editor before moving from a new title into the page or starting a presentation.
  Late replies keep custom emoji, chat answers and newly saved agents visible.
- Meetings on Windows and macOS can read your notice aloud through speakers. Choose **Say it** or turn on playback at recording start in Meeting settings. With headphones, use **Copy notice** and paste it in chat.
- Meetings on Windows and macOS group speakers locally after calls and uploads. Select a transcript heading to name a
  voice across the meeting, choose an attendee or merge speakers. Unclear lines stay unnamed. Switch separation off
  in Meeting settings or run it later on saved audio.
- In Settings → Connections → Two-way, you can let new rows create Jira or GitHub issues and Asana tasks.
  This starts off for each source. LocalFlow tries each row once and tells you if creation fails.
  You can also send descriptions and labels, including existing Asana tags, and Jira priority.
- Direct imports from Jira, Asana, Trello, monday.com and Confluence now copy attachments into pages.
  Asana dependencies connect tasks in the same project. Granola personal keys import meeting notes and available transcripts.
- ClickUp task links show live status with your token. Public bookmarks from OneDrive, SharePoint, Pitch, Amplitude,
  Hex, GRID, Lucid and Whimsical show available metadata and explain when a preview is private.
- Board tasks and comment mentions can start a signed-in Claude Code, Codex CLI or Cursor Agent in a folder you choose. External workers start off. Follow progress or stop a run in Ask AI → Agents.
- Compare models now shows local response times, words per second and answer counts. Notes chat can send a reviewed draft to Niwa for computer and code tasks.
- Notes on iPhone and Android use the same rich page format as Windows and macOS. Unsupported pages open read-only, and the computer refuses incompatible phone saves. The phone shows database calculations, sub-items, archived rows and templates, and keeps both values when a cell changes on both devices.
- Dictation can paste even when global shortcuts are unavailable on macOS or Windows.
  Settings → Dictation shows each input status and opens the relevant macOS privacy pane.
  A failed paste leaves the transcript on the clipboard. After a successful paste, LocalFlow
  restores the previous clipboard unless you copied something else.
- macOS packages sign the app and bundled programs with the same identity across updates.
- Whisper Small, Large v3 and Large v3 Turbo use the Apple GPU on supported Apple silicon Macs with the same downloaded models and fall back to the CPU if needed. Releasing the dictation shortcut now stops recording immediately on macOS and Windows.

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

## 0.5.1

- Includes the Windows release installer from 0.3.24 and the mobile app, Garden and meeting updates.

## 0.3.24 (2026-12-26, Windows and macOS)

- Windows: `install-windows.ps1` downloads, checks and installs a release and adds shortcuts. GitHub now builds the
  complete Windows package and installs it once before a release (`.github/workflows/windows-release.yml`).

## 0.4.5 (2026-12-25, phone)

- The side notch has the new design of the notch on the computer: solid signs on square buttons, one curve to the edge of the screen, and a card with two buttons for the text. The green square slides between the buttons and becomes the main button of the card.
- It moves with the springs of the notch on the computer. Turned around halfway it keeps its speed.
- It sits high at the edge, under the buttons of a page, in the app and over other Android apps. Where you dragged it before is forgotten once; drag it again if you want it elsewhere.
- The page beside the notch can be touched right up to it.

## 0.5.0 (2026-12-25)

- Joins the Windows meeting work of 0.3.24 to 0.3.30 with the new meetings and the new notch from GitHub. Carried over:
  - Another call application can be chosen while recording; the microphone goes on.
  - A call that stays silent for 15 seconds is reported on the notch and on the Meetings page.
  - Windows offers to record only in Zoom, Teams, Webex and meeting pages in the open browser tab, also in Aera.
    Discord and games are not offered.
  - Short replies are saved as soon as playback falls silent, without false gap messages.
  - Quiet voices next to a loud one are written down.
  - The summary of a long meeting goes on where it was interrupted.
  - Meetings recorded with 0.3.27 to 0.4.0 keep their corrected text.
- The notch shows the clock and both levels during a meeting instead of the last sentences. The live text is on the Meetings page.
- Meetings, redone on Windows and macOS (`docs/meetings.md`). The notch itself changes shape through
  the offer, recording, paused, working and finished states: its green part is always the same
  element, the clock and both level meters travel with it. One click starts, without opening the app.
- The language is decided for every stretch of speech from what the meeting has shown so far and the
  languages chosen in Meetings, instead of once per 15 s chunk. Chunks end at a pause, not mid-word.
- A finished transcript can be translated, or transcribed again with other languages.
- New Meetings page, live view, meeting note, transcript and settings in all four themes.
- macOS records meetings: the microphone and the audio of the call app or of the whole computer
  (macOS 14.4 or later; earlier versions record the microphone). macOS asks for both permissions once.
- LocalFlow offers to record when an app uses the microphone and plays sound at the same time.
  Voice messages only use the microphone and are never offered.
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

## 0.4.4 (2026-12-24, phone)

- **The side notch is the one from the computer**: a thin line at the edge that opens under the finger to Niwa's garden, the microphone and the transcripts, with the green pill behind the chosen one, moving bars and the time while it listens, and the sheet with the text beside it. The same in the app and over other Android apps, in all four themes.
- **The menus are one sheet of frosted glass** over the whole screen, without a pane inside it.

## 0.4.3 (2026-12-24, phone)

- **The side notch replaces the pill.** Tap it in any Android app and talk; your computer writes the words down and they are copied, ready to paste. It no longer needs the accessibility permission, which made Google Play Protect refuse to install 0.4.1. It does not type into the field by itself any more; LocalFlow Voice, the keyboard, still does.
- The same notch is inside the app instead of the round microphone button, so nothing covers the end of a page.
- **Themes.** Dark, light or like the phone, with 13 pictures behind the menus under a pane of glass, or plain black and white. Settings, Theme.
- The list of pages looks like the sidebar on the computer: arrow, a thin sign for folder, page or database, and the first level open.
- Pages, databases and sheets are black and white.

## 0.4.3 (2026-12-24, Windows)

- The speech model leaves memory after ten minutes without transcription. Starting a recording loads it again, which takes about eight seconds; before, it stayed loaded until LocalFlow was closed.

## 0.4.2 (2026-12-24, phone)

- Settings opens again in the web preview. It listened for an event that only Android has; an iPhone development build would have reported an error there.

## 0.4.1 (2026-12-24, phone)

- **Pill** for Android: a small black pill at the camera, over every app. Tap or hold it and talk; the words are typed into the open field, or copied when there is none. It can sit on a side of the screen instead. Turned on under Settings, In other apps; it does not read the screen.
- The phone app is black, also when the phone itself uses a light theme (Settings, Appearance changes that). The home screen is a plain list like the sidebar on the computer, with one microphone button; the raked sand is left to the gardens.
- Smaller type in two weights, thin icons, and green only for what is done or connected.

## 0.4.0 (2026-12-24)

- **Phone app for iPhone and Android** (`mobile/`): pages, databases and gardens on the phone, also offline, and voice written down by this computer's Whisper model while you talk. Voice messages can be shared into it from other apps.
- **LocalFlow Voice**, an Android keyboard for dictating into any app through this computer.
- **Profile > Phone** pairs a phone with a code. Notes and audio are encrypted between the phone and the computer, at home or through a tunnel. Off until you turn it on.
- **The Brainstorm space is now a garden.** Hold Space and talk; every pause leaves a thought in raked sand, and thoughts placed close together share their rings. Niwa works only when asked. The six earlier modules and their background preparation are gone; saved pages become gardens.
- **Windows has the macOS sidebar controls**: hide and show (`Ctrl + \`), back and forward (`Alt + arrows`, mouse buttons), and a peek at the left edge while it is hidden.
- Notes have a full-text search used by the phone and the garden.
- Joins the Windows work up to 0.3.30 with the macOS work of 0.3.20.

## 0.3.30 (2026-12-19, Windows)

- Whisper can follow Serbian and English within a recording. Select **Srpski + English** in Transcribe or Settings.
- Optional cleanup no longer translates spoken requests or uses text from earlier recordings.

## 0.3.29 (2026-12-19, Windows)

- LocalFlow can offer transcription for Google Meet in Aera when the call tab is in front and both audio channels are active.
- The idle handle is wider. Hover over the meeting icon to preview a folded transcript. Click to keep it open.

## 0.3.28 (2026-12-18, Windows)

- Dictation, manual recordings and imported files now use Whisper without a text prompt. This prevents the language instruction from appearing in the transcript. Whisper also limits repeated token sequences during decoding.

## 0.3.27 (2026-12-18, Windows)

- Meeting transcription runs without dictation prompts. Whisper revisits groups of four short clips together to recover phrases across clip boundaries.
- After 15 seconds without a signal from the call, the widget offers an audio source check. You can switch the call application without interrupting the microphone or creating a new note.
- Long meeting summaries resume from verified batches after a timeout.

## 0.3.26 (2026-12-18, Windows)

- The edge widget shows recent microphone and call speech during recording and final transcription. Fold it with the arrow and reopen it with the meeting icon.
- LocalFlow offers to take notes in supported meeting apps and foreground meeting tabs. Discord and other games or voice chats do not trigger the offer. Recording still requires confirmation.
- Short playback bursts are saved when Windows stops sending audio packets. The first audio packet no longer produces a false gap warning.

## 0.3.25 (2026-12-17, Windows)

- Settings now includes Voice prompt and Paste audio under Voice shortcuts. Changes also appear on the Shortcuts page.

## 0.3.24 (2026-12-17, Windows)

- Voice prompt (Ctrl + F8) records and pastes a microphone clip without transcription. It follows the Hold or Press setting.
- Paste audio (Ctrl + F9) attaches the latest voice prompt or dictation in apps that accept pasted files. Both shortcuts are editable.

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
