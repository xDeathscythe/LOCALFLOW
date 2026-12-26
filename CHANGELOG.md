# Changelog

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
