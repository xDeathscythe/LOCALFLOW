# Meetings

LocalFlow notices a call, asks once, records your microphone and the audio of the call, recognises the speech on this computer and writes a note with a summary. The same on Windows and macOS.

## The notch

The notch at the screen edge is the meeting. It changes its own shape from the resting handle to the question, the recording, the pause, the work afterwards and the finished note; no second window or panel exists. The host decides what it shows (`focus` in `host/meetings/session.mjs`), `public/edge-shape.js` holds one layout for each state, and springs carry the surface and every part from one layout to the next. While text is recognised, the progress runs on the resting handle and the screen stays free.

An offer, a finished note and the end of a call open the notch by themselves for 20 seconds. **Transcribe** starts at once. Without a known call application the whole computer is recorded.

## When LocalFlow asks

Every four seconds the shell reports which applications use the microphone. An application that also plays sound in two reports in a row is offered as a call; a voice message only uses the microphone. On Windows only Zoom, Teams, Webex and meeting pages count: without the browser extension the shell reads the address of the open tab in Aera, Chrome, Edge, Brave or Firefox, and nothing but the name of the service leaves that function (`src-tauri/src/meeting_apps.rs`). Discord and games are never offered. On macOS dictation in an app that plays sounds can look the same, so after **Not now** twice for the same application LocalFlow stops asking for it (Meeting settings → Not asked for). The browser extension adds the title of the call and its exact end. When a call ends in another application the notch offers **Finish**; when the application quits, the recording is finished.

Nothing is recorded before you agree.

## Recording

| | Windows | macOS |
| --- | --- | --- |
| Microphone | WASAPI, communications mode | Core Audio |
| One application | process loopback, build 20348 or later | process tap, macOS 14.4 or later, with the helpers of the application |
| Whole computer | loopback of the output | tap on everything except LocalFlow |
| Permission | none for the call audio | microphone, and system audio recording; asked in the app |

Both sides are written to separate files on one clock. If one side is missing, the other is still recorded and the notch and the page say which one is missing. Files end at a pause in speech after 12 to 28 seconds, so words are not cut. After a crash the saved part is recovered, and recording never restarts by itself.

The call application can be changed on the Meetings page while recording; the microphone goes on and the old source stays until the new one is open. When nothing was heard from the call for 15 seconds, the notch and the page say so, because it may be the wrong source.

Use headphones: otherwise the microphone hears the call too on most computers. Text that the microphone only repeats from the call is dropped from the transcript.

## Language

Whisper decodes a stretch of audio in one language and translates or invents the rest, and it takes most Serbian for Croatian. So LocalFlow decides the language first, for every stretch between pauses, from Whisper's own probabilities, the languages chosen on the Meetings page, the languages of the system and what the meeting has shown so far (`backend/meeting_speech.py`). A sentence that changes its language is split. Serbian is written in Latin script.

Measured with `tests/meeting-speech-benchmark.py` on public FLEURS voices and synthetic voices, model large-v3, before (0.3.23, a fixed cut every 15 s) and after:

| Meeting | Right language | Word errors |
| --- | --- | --- |
| Long stretches of Serbian and English | 61% → 100% | 37.1% → 8.1% |
| Switching every sentence or two | 30% → 100% | 69.4% → 10.9% |
| Serbian with English terms | 22% → 98% | 32.6% → 2.1% |
| Short answers | 67% → 100% | 13.2% → 7.5% |
| Microphone hears the call | 37% → 100% | 19.4% → 8.5% |
| German and English | 56% → 100% | 48.9% → 5.1% |

Silence and noise gave no invented text. On the processor of a busy M1 Pro the new code reaches 0.24 to 0.29 times real time (before 0.44 to 0.70), so a transcript is finished after the meeting; Metal (`LOCALFLOW_WHISPER_DEVICE=mps`) is several times faster with matching results, but its support in the library is experimental. If neither the user nor the system names Serbian, Serbian can be labelled Croatian, with the same words. A Croatian meeting needs Croatian chosen when the system language is Serbian. Canary and Parakeet make more errors in mixed speech, and Parakeet reports no language.

## Summary and translation

Both send the text, never the audio, to Codex with the account of LocalFlow, in a session without tools. The summary is written in the language that was spoken most, or in the one chosen in the settings. Every point names its place in the transcript. A translation is stored next to the original and can be made for one meeting or for all. Without Codex the transcript is complete and the summary can be written later.

## Phone

Meeting notes are ordinary Notes pages, so the phone app (`mobile/`) shows them. It does not record meetings yet; it could record one in the room. iOS does not let an app record the audio of another app's call, so calls on an iPhone cannot be recorded this way.

## Checks

- `npm run test:meetings`: host, transcript, summary, translation, calls, language decisions.
- `npm run build:release && npm run test:meeting-ui`: the interface against the real host in a hidden browser.
- `cargo test --manifest-path src-tauri/Cargo.toml meeting`: recorder and detection.
- `python tests/meeting-speech-benchmark.py`: language, words, invented text and speed on known speech.
- Windows: `npm run test:native:meetings`. macOS: `npm run test:native:meetings:mac -- <speech.wav>` runs a whole meeting with a stand-in call and a hidden main window.
