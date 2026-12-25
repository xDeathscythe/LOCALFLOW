# Audit: everything outside Notes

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
| 28 | Tests | `test:tts` and the Windows part of `test:shortcuts` fail on this Mac, before and after this work: they expect Windows paths and a Python environment | left |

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
