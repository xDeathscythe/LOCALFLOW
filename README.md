# LocalFlow

**0.5.16 · Windows x64 · macOS · Android · iPhone · iPad · MIT**

Local dictation, rich notes and the Niwa voice agent. The desktop shell uses
Rust/Tauri 2 with WebView2 on Windows and WKWebView on macOS. Electron is no longer an application dependency.
The React/Tiptap editor is retained; local AI runs in separate feature processes.

Whisper Large v3 runs locally on NVIDIA CUDA or Apple Metal where available, with a CPU fallback.
Hold the configured dictation shortcut, speak, and release to insert the transcript
in the foreground application. Notes, databases, page history and conversation
history persist locally. Optional Codex cleanup, realtime voice, browser use,
computer tools, MCP connectors and voice-output engines remain available.

For hands-free insertion on macOS and Windows, select **Hold to speak** in
**Settings → Dictation**. Hold **Ctrl + Shift** while speaking and release either
key. Keep the destination field focused until the text appears. LocalFlow checks
the keyboard during recording in case a release event goes missing. **Press to
speak** deliberately waits for another press. Phone and tablet recording controls
are independent of the desktop shortcut.

## Phone

The phone app (`mobile/`, iOS and Android) carries your pages, databases and gardens and
uses this computer's Whisper model for voice. Open **Profile > Phone** in LocalFlow, turn
it on and scan the code with the phone app. Audio and notes travel encrypted between the
phone and the computer ([protocol](docs/link-protocol.md)). Pages can be read and edited
without a connection; recordings made offline are written down when the computer is
reachable again. **Use away from home** adds a Cloudflare tunnel (`cloudflared` must be
installed). On Android the app also brings **LocalFlow Voice**, a keyboard for dictating
into any app. Building and running: [mobile/README.md](mobile/README.md).

## Brainstorm space

A raked sand garden you think in out loud ([how it works](docs/garden.md)). Hold **Space**
and talk: every pause leaves a thought in the sand. Thoughts placed close together share
their rings and form a group. Pick one to ask Niwa to take it further, challenge it, turn it
around or ask you something; drop one onto another to combine them. **Step back** names the
groups, **Write page** turns them into a page in Notes. Nothing is sent to a model until
you ask. Earlier Brainstorm pages become gardens the first time the space is opened; the
old file stays in the profile as `niwa/brainstorm-before-garden.json`.

`Ctrl + \` hides and shows the sidebar, `Alt + Left` and `Alt + Right` go back and forward.

## Dictation language

Choose **Srpski + English** in Transcribe for bilingual Whisper dictation.
LocalFlow checks the language at pauses and compares both readings when
recognition is uncertain. Serbian appears in Latin script. Choose **Auto detect**
for other languages or select a single language for the entire recording.
**Cleanup off** keeps the local transcript. Optional cleanup edits only the current
recording and treats spoken requests as part of the text.

## Voice prompts

Focus an app that accepts pasted audio attachments. Hold **Ctrl + F8** while
speaking, then release to paste the recording. In **Press to speak** mode, press
the shortcut once to record and again to finish. LocalFlow skips transcription
and leaves the file on the clipboard. Sending the message is up to you.

Use **Ctrl + F9** to paste the latest voice prompt, quick dictation or manual
recording from Transcribe. Imported files, meetings, Notes and Niwa conversations
stay separate. A new session clears the shortcut's selection. The recorder uses
M4A when available. The receiving app decides which files it accepts.

Open **Profile > Settings > Voice shortcuts** to change either shortcut. Click
**Edit**, press the new combination and click **Save**. The same bindings appear
under **Profile > Shortcuts**. **Ctrl + Shift** still pastes the transcript.

## Windows

Open PowerShell and run:

```powershell
irm https://github.com/xDeathscythe/LOCALFLOW/releases/latest/download/install-windows.ps1 | iex
```

It downloads the [latest release](https://github.com/xDeathscythe/LOCALFLOW/releases/latest) (about 5 GB; it needs
about 15 GB free), checks every part, unpacks it to `%LOCALAPPDATA%\Programs`, adds shortcuts and opens LocalFlow.
Quit an older LocalFlow from its tray menu first. The older folder stays, and notes and settings are kept.
To install without the script, download every `.zip.*` part and open `.zip.001` in 7-Zip.

Release packages are built and tried on GitHub by `.github/workflows/windows-release.yml`.

A local build opens from `release/LocalFlow-0.5.16-Windows-x64/LocalFlow.exe`. Keep the whole directory
together: it contains Python, Node, Codex, CUDA/cuDNN, large-v3 and browser tools.
The executable alone is not the complete application. Microsoft WebView2 and the
Visual C++ x64 runtime are required; the latter is included under
`runtime/prerequisites`. No local Python or Node installation is needed.

On both Windows and macOS, dictation restores the previous clipboard after sending
paste unless you copied something else. If input is blocked, paste the transcript
manually with Ctrl+V or ⌘V. On Windows, an elevated application may block automatic
paste. Check the keyboard, mouse and last paste result in **Settings → Dictation**.

## macOS

From this checkout on a Mac with Node.js 24, npm, uv, Rust (rustup) and the Xcode
Command Line Tools, run:

```bash
./scripts/install-macos.sh
```

The installer builds the Tauri shell, packages
`release/LocalFlow-0.5.16-macOS-<arch>/LocalFlow.app` (Node, the host, the Swift
keyboard/paste and text-recognition helpers, headless Chromium), prepares Python and
single-pass Whisper in the profile, and installs and opens **~/Applications/LocalFlow.app**.
`LOCALFLOW_APPLICATIONS_DIR` selects another folder. Quit LocalFlow first, including the
earlier Electron app (0.1.x): both use `~/Library/Application Support/LocalFlow`, so
notes, settings, models and the `.env` file carry over. The last Electron build is
tagged `mac-electron-0.1.118`.

When LocalFlow is hidden or another app has focus, dictation and voice prompts
record directly through macOS. You can keep the main window closed while dictating.

On Apple silicon with macOS 15 or later, Whisper Small, Large v3 and Large v3 Turbo
use CTranslate2’s Metal backend. Base stays on the CPU for Croatian accuracy.
Settings → Dictation shows **Apple GPU** when active. Windows keeps CUDA on supported
NVIDIA hardware. See [speech performance and fallback](docs/speech-performance.md).

macOS ties privacy permissions to the app's signature. The installer uses your
Apple Development identity when there is one name to choose from. To select one
explicitly, set `LOCALFLOW_CODESIGN_IDENTITY` to a fingerprint from
`security find-identity -v -p codesigning`. Keep the same identity for updates.
The app and every bundled native program are signed together. For disposable builds
without a certificate, set the variable to `-` and expect to renew permissions.

In **System Settings → Privacy & Security**, allow the features you use.

- **Microphone** enables dictation and Niwa.
- **Input Monitoring** lets LocalFlow hear global shortcuts.
- **Accessibility** enables automatic paste and lets LocalFlow suppress shortcut keys.
- **Screen & System Audio Recording** enables Niwa's screen context and Select Copy.

**Settings → Dictation** shows each permission as LocalFlow experiences it.
If a switch is already on after an update, turn LocalFlow off and back on in
that pane, or remove and add it again. Return to LocalFlow to recheck access.

**Ctrl + Option + N** (Windows: **Ctrl + Alt + N**) opens a [note above any app](docs/note-anywhere.md).
The Niwa push-to-talk shortcut on a Mac is **Ctrl + Option**. Piper voice output
runs locally. XTTS and OmniVoice use the CPU and need a reference WAV
(`LOCALFLOW_XTTS_REFERENCE_AUDIO`, `LOCALFLOW_OMNIVOICE_REFERENCE_AUDIO`). Select Copy
uses macOS Vision; PDF export uses the bundled headless Chromium. Account credentials
are encrypted with a key kept in the login Keychain.

Not available on macOS yet: the Ctrl + right-click selection menu in other apps (the
menu inside LocalFlow works), xVASynth, the Windows MCP connector and CUDA.

On Windows, data stays in `%APPDATA%/localflow`. On the first upgrade, the old Notes files are
migrated transactionally to `notes/workspace.sqlite`; the old files remain as a
recovery snapshot. Subsequent editing writes SQLite. Use Markdown export for
external editing rather than editing those retired files.

Optional STT/TTS engines download only after selection and confirmation. Agent
and realtime services require the account and internet access used by those
services.

## Claude Opus background tasks (optional, local)

This adds Claude Opus 5.6 to the coding models of this computer's profile. On Windows run
`powershell -ExecutionPolicy Bypass -File scripts\install-claude-agent-windows.ps1`, on a Mac
`./scripts/install-claude-agent-macos.sh`. It needs Node.js 24 and
[Claude Code](https://claude.com/claude-code) installed and signed in here; LocalFlow runs that
program and never reads its credentials. Restart LocalFlow, open a Niwa chat and choose
**Claude Opus 5.6**, or ask Niwa for Claude or Opus.

- Each message starts a background task next to Codex, voice, dictation and notes. Open it
  under **Background tasks** for progress, the result, follow-ups and **Stop**.
- **Read only** gives Claude reading and search tools only. **Ask for approval** lets it edit
  the project; other writes ask you. On a Mac commands run in a sandbox, and network hosts and
  unsandboxed commands ask. Windows has no sandbox for Claude, so commands there ask.
  **Full access** does not ask. The first two skip Claude's own settings files,
  hooks and MCP servers, which could add access.
- Closing the window keeps tasks running. Quitting stops them; a follow-up continues the
  same Claude session.

The add-on installs the Claude Agent SDK in the profile and is not part of LocalFlow builds:
Anthropic does not allow products to offer Claude plan sign-in to their users
([terms](https://code.claude.com/docs/en/legal-and-compliance)). A public version would need
API keys. Delete `runtime/claude-agent` in the profile to remove it.

## Meetings and connected devices

When an app starts a call, the notch at the edge of the screen grows into a question;
**Transcribe** starts at once, and nothing is recorded before that. While recording, the
notch shows the time and a level for you and for the others. Pointing at it opens Pause,
Mute and Finish. The meeting then becomes a page in **Notes / Meetings** with a summary,
action items and a searchable transcript, where every point leads to its place in the
conversation. See [Meetings](docs/meetings.md).

Speech recognition runs on this computer. Choose the languages of your meetings on the
Meetings page; they may be mixed in one meeting. Summaries and translations send the
text, never the audio, to Codex. Without a Codex connection the transcript is complete
and the summary can be written later.

With **Ask when a call starts** on, Windows looks for Zoom, Teams and Webex using the microphone
and playing sound at the same time. Without a paired extension it also reads the address of the
open tab in Aera, Chrome, Edge, Brave and Firefox, on this computer only, to find Google Meet,
Teams, Zoom, Webex and Jitsi Meet rooms. Discord and games are never offered; start those by hand.
macOS offers every app that listens and plays sound at once. The application that is recorded can
be changed during the meeting, and a call that stays silent for 15 seconds is reported.

Recording the call needs macOS 14.4 or later, or Windows build 20348 or later for a single
app; older Windows versions record all computer audio. Use headphones when the microphone
has no echo cancellation. The optional [browser extension](extensions/meeting-detection/README.md)
adds the title of a browser call and its exact end.

Google sign-in and Calendar connect to the hosted LocalFlow account service already
configured in the package. Remote Notes uses an outbound Cloudflare tunnel and
encrypted requests between signed-in devices and the computer. Service credentials
are never bundled in the desktop. The current Google project is in Testing for the
registered owner accounts; public onboarding needs Google verification and production
Clerk configuration.
See [account setup](docs/account-and-remote-setup.md) and
[Meetings](docs/meetings.md).

## Develop

Windows 10/11 x64, Node **24.12.x**, Rust, Microsoft C++ Build Tools and WebView2:

```powershell
npm ci
Copy-Item .env.example .env
npm run setup:python
npm run runtime:stage
npm run models:stage
npm run desktop:build
npm start
```

`npm run desktop:dev` runs the native development shell and Vite. `npm run dist:win`
builds a self-contained portable Windows directory from the staged runtimes.
`npm run dist:offline` additionally creates a ZIP64 archive. Stage prerequisites
and agent/browser tools with `npm run runtime:prerequisites` and
`npm run agent:stage` before packaging. Optional voice-cloning payloads and private
voice references are excluded from the standard package.

Each build also creates a smaller `LocalFlow-<version>-Windows-x64-update` folder.
After quitting the installed application, run its `scripts/update-localflow.ps1`
with `-From` pointing to the previous complete release directory. It verifies
installed runtime/model hashes and creates a new release beside the old one.
Use the complete package if those components differ; an update never overwrites
an existing release. Builds share immutable runtime files locally through hard
links; changing a build source cannot change an already packaged runtime.

## Verify

The `test:native` commands open real windows, so they run only when a graphical file changed
since the last push and otherwise report `GRAPHICAL_TEST_SKIPPED`. Add `-- --force` to run them
anyway. The rule is in [AGENTS.md](AGENTS.md).

```powershell
npm run test:native
npm run test:native -- --audio-paste
npm run test:native:meetings
npm run test:native:glass
npm run test:native -- --notion-media
npm run test:native:inference
npm run test:meetings
npm run test:account
npm run test:notes-editing
npm run test:notes-databases
npm run test:import
npm run test:export
npm run test:workspace-notes
npm run test:ui:workspace
npm run test:workspace
npm run test:niwa
npm run test:niwa-screen
npm run test:duplex
npm run test:shortcuts
npm run test:latency
npm run test:runtime
npm run test:stt
npm run test:performance
npm run test:release
```

Native integration checks use an isolated profile, synthetic audio, actual
WebView2, native clipboard/input, PDF, capture, attachments, edge/overlay windows
and graceful shutdown. The inference variant loads the real PC large-v3 model.
See [architecture, measurements and Android direction](docs/windows-rework-0.2.0.md),
[the Windows glass fix](docs/windows-glass-0.2.1.md),
[shaped Windows panels](docs/windows-edge-0.2.2.md),
[0.2.3 performance results](docs/performance-0.2.3.md)
and [third-party notices](THIRD_PARTY_NOTICES.md).
