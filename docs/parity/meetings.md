# Notion abilities: meetings

Ids from `docs/notion-features-raw.md`. Status on Windows and macOS is the same unless the row says otherwise.

| id | status | where it is, or what it takes |
| --- | --- | --- |
| meet.block | partial | Every meeting has its own page in Notes / Meetings. There is no `/meet` block inside another page yet; it needs an editor block that starts a meeting and shows it (NoteEditor belongs to the Notion session). |
| meet.record | done | Microphone and call audio with pause, resume, mute and finish, on the notch and on the Meetings page. A call known from the browser extension stops the recording when it ends; for other apps the notch says that the call has ended and offers Finish. |
| meet.transcribe | done | Text appears at every pause in speech, with a new heading when the side changes and the language decided for each stretch. Whisper covers about 100 languages. |
| meet.summary | partial | Overview, action items, topics, decisions, open questions and next steps from the transcript, in the language of the meeting. Text typed into the note is kept but is not read by the summary. |
| meet.citations | done | Every point of the summary has the time of its source and opens that place in the transcript. |
| meet.speakers | partial | You and Others are recorded separately. Naming each other participant needs speaker separation on the call audio, or names from a Zoom or Meet add-on. |
| meet.instructions | partial | Summary language and Write the summary again. Kinds of summary and own instructions are missing: a setting that is added to the summary request. |
| meet.upload | partial | The Transcribe page takes audio files, but does not make a meeting with a summary from them. |
| meet.save-audio | partial | Audio stays on the computer by default and can be deleted per meeting. There is no button that saves it as one file. |
| meet.consent | missing | A text to copy or a spoken message that says the call is transcribed. |
| meet.skills | missing | Buttons such as catch me up or recap decisions; each is one request over the transcript through the existing summary path. |
| meet.database | partial | All meetings are in one folder with title and date. A database with attendees and series is missing. |
| meet.tab | done | The Meetings page: upcoming events, history grouped by day, search. Filters beyond search are not there. |
| meet.calendar-link | partial | A calendar event gives the offer and the title of the meeting. A join button is missing. |
| meet.auto-start | not applicable | LocalFlow asks when a scheduled meeting begins, by design: nothing is recorded before the user agrees. |
| meet.share | needs | Sending notes to participants needs a mail or sharing service. |
| meet.mobile | missing | There is no LocalFlow phone app on GitHub. A phone can record a meeting in the room; iPhone does not let an app record the audio of other apps' calls. |
| meet.agent-after | missing | Starting a Niwa task when a meeting ends. |
