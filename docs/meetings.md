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

## Speakers

**Separate speakers** in Meeting settings is on for new calls and uploads. While recording you still see You and Others. After transcription finishes, a separate local process groups voices on the call side or throughout an upload, leaving the microphone alone. A new recording interrupts this pass and the pass restarts later. If it fails, the transcript and summary are still available. Earlier meetings keep their current labels until you choose **Separate speakers** in Transcript, which requires the saved audio.

Select a speaker heading in Transcript, type a name or choose an attendee, then **Save name**. **Merge into** combines all turns under the selected speaker. These edits apply to one meeting and survive audio deletion. Calendar names are suggestions only. Summary citations and speaker references follow edits locally. **Write the summary again** also supplies the current labels to Codex. No account is needed for separating, naming or merging voices.

Both packages include the [WeSpeaker VoxCeleb ResNet34 ONNX model](https://huggingface.co/Wespeaker/wespeaker-voxceleb-resnet34) (26.5 MB, Apache 2.0). For a development checkout run `npm run stage:speakers` once. The build verifies a pinned SHA-256. During use no download or server is needed. Silero finds speech and WeSpeaker compares voices across the meeting. Only timing and meeting-local speaker numbers are saved from the model. Voice vectors are discarded when the process exits.

Very short replies, overlap, noise and similar voices can confuse the model. A line without a clear match says **Speaker unclear**. The transcript keeps the original words and times. If the recognizer grouped two voices into one line, LocalFlow cannot tell which words belong to whom. It uses a dominant voice only when it covers at least three quarters of the detected speech in the line.

### Speaker measurements

On a busy M1 Pro, `tests/meeting-speakers-benchmark.py` wrote 15 alternating English turns directly to WAV with macOS `say`, including two short replies. It trimmed each clip to the first and last sample above 1% amplitude and inserted 400 ms of silence after each turn. The worker received only the concatenated audio. The first set guided the clustering threshold. The second uses different voices with the same script.

| Voices | Audio | Missed | False alarm | Wrong speaker | Total error | Seconds per audio minute |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Samantha, Daniel, Karen | 46.37 s | 0.01% | 2.58% | 0.00% | 2.59% | 20.79 |
| Moira, Rishi, Tessa | 50.28 s | 0.92% | 2.53% | 0.00% | 3.45% | 17.11 |

The worker found three speakers in each recording and left the short “Yes” in the second one unclear. Diarization error is missed speech (including unclear speech), extra speech in silence and speech assigned to the wrong person, divided by reference speech time. The scorer matches speaker numbers to voices one to one and counts every millisecond, with no allowance around boundaries. Timing includes process startup, decoding and model loading, excluding voice generation and transcription. These clean, non-overlapping synthetic turns do not measure accuracy on real calls or the alignment of recognized words.

## Summary and translation

Both send the text, never the audio, to Codex with the account of LocalFlow, in a session without tools. The summary is written in the language that was spoken most, or in the one chosen in the settings. Every point names its place in the transcript. A translation is stored next to the original and can be made for one meeting or for all. Without Codex the transcript is complete and the summary can be written later.

## Kinds of summary and your own notes

Meeting settings choose the kind of summary for new meetings: automatic, sales call, stand-up, team meeting, or own instructions written there. A meeting is written again in another kind from the selector above its summary. What you type into the meeting block, or into the meeting page outside the part LocalFlow wrote, goes with the transcript; points taken from it are marked "Your notes" instead of a time.

## Meeting notes in any page

`/meet` (Meeting notes) puts a meeting block into a page. **Start transcribing** starts the recorder first and links the block once it records; **Link a meeting** shows an existing one. The block has three tabs: Summary, Notes (ordinary blocks of the page, typed during the meeting) and Transcript. In Markdown the block is `<div data-type="meeting" data-attrs='{"meetingId":"…"}'>` around the notes, so other programs still show them. The meeting keeps its own page in Notes / Meetings.

## Questions about a meeting

Over the summary and the transcript: **Catch me up** (also during the meeting), **Decisions**, **Questions to ask**, **More detail** on a topic, and **Make tasks**, which turns the action items into pages of a chosen database, each once, linked back to the meeting. Each is one request through the same isolated Codex session as the summary, with the newest part of the transcript that fits and the summary for what came before. An answer can be copied or added to the notes of a block.

## Uploads, audio files and filing

**Upload a recording** on the Meetings page makes a meeting from WAV, MP3, M4A, MP4, AAC, OGG, Opus, WebM or FLAC. The file is copied into the meeting and recognised by the same worker and language rules; a long file is read in parts of about ten minutes that end at a pause (`window` in `backend/meeting_speech.py`). **Save the audio** writes both sides of a meeting as one WAV file on the recording clock (24 kHz mono, pauses silent); an uploaded file is saved as it was.

Meeting settings can make a meetings database in the Meetings folder: Date, Attendees and Series, with views by series and in a calendar. New meetings can be filed there; **Filed in** on a meeting page moves a meeting into any folder, page or database. Earlier meetings and their notes stay where they are until you move them.

## Calendar, notice and agents

An upcoming event with a Meet or video link has **Join**: it opens the link and the notch asks whether to transcribe; nothing is recorded before you agree. The attendees and the series of a repeating event are kept with the meeting.

**Copy notice** puts the wording from Meeting settings on the clipboard. **Say it** reads it aloud before or during a recording. **Stop notice** ends playback. To play it once on each new recording, enable **Say the notice when a recording starts** in Meeting settings. It starts off.

LocalFlow detects the language locally and uses an installed LocalFlow voice or a system voice. Use speakers and unmute the microphone in the call. Headphones and echo cancellation can keep others from hearing it, so check with them or paste it in chat. Matching speech during playback is excluded from the transcript. The original recording can still contain it.

**After a meeting** in the settings starts one of your Notes agents once with the meeting note when the summary is written; it is off until you choose one.

The Meetings page filters by open action items, problems, recorded or uploaded and time, and groups by day, week, month, series or app.

## Phone

Meeting notes are ordinary Notes pages, so the phone app (`mobile/`) shows them. It does not record meetings yet; it could record one in the room. iOS does not let an app record the audio of another app's call, so calls on an iPhone cannot be recorded this way.

## Checks

- After the release build, `npm run test:meeting-consent` checks playback with silent stand-ins and both desktop forms in a hidden browser.
- `npm run test:meetings`: host, transcript, summary, translation, calls, language decisions, and the abilities above (`tests/meeting-abilities.test.mjs`).
- `npm run build:release && npm run test:meeting-ui`: the interface against the real host in a hidden browser, also the meeting block, skills, uploads, joining, filters and settings in the Mac and the Windows form (`tests/meeting-block-ui.test.mjs`).
- `npm run test:meeting-speakers` checks host behavior. After the release UI build, `npm run test:meeting-speakers:ui` checks both interface forms and all four themes. With the Python speech environment active, `npm run test:meeting-speakers:model` checks CPU inference and silence. On macOS `npm run benchmark:meeting-speakers` measures synthetic voices. Append `-- --alternate` for the second set.
- `cargo test --manifest-path src-tauri/Cargo.toml meeting`: recorder and detection.
- `python tests/meeting-speech-benchmark.py`: language, words, invented text and speed on known speech.
- Windows: `npm run test:native:meetings`. macOS: `npm run test:native:meetings:mac -- <speech.wav>` runs a whole meeting with a stand-in call and a hidden main window.
