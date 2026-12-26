import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { basename, extname, isAbsolute, join } from 'node:path';
import { createMeetingStore, importedAudio } from './store.mjs';
import { editSpeaker, remoteFiles } from './speakers.mjs';
import { createMeetingNotes, meetingActionId } from './notes.mjs';
import { askCodex, summarizeMeeting, summaryKinds } from './summary.mjs';
import { runMeetingSkill } from './skills.mjs';
import { copyWhole, mixMeetingAudio } from './audio.mjs';
import { createMeetingDatabase } from './database.mjs';
import { translateMeeting, currentTranslation } from './translation.mjs';
import { isLanguage, systemLanguages } from './languages.mjs';
import { createBrowserBridge } from './browser-bridge.mjs';

const activeStates = new Set(['starting', 'recording', 'paused', 'stopping']);
const finalState = session => session.captureFailed ? 'error' : session.interrupted ? 'interrupted' : 'completed';
const shortText = (value, maximum = 300) => typeof value === 'string' ? value.trim().slice(0, maximum) : '';
const languageList = value => {
  if (!Array.isArray(value) || value.length > 20 || !value.every(isLanguage)) throw new Error('Choose the languages spoken in your meetings.');
  return [...new Set(value)];
};
const FINISHED_MS = 20_000;
const failureText = error => shortText(error?.message || String(error), 1000);
/** What the user can paste into the chat of a call. Their own text in Meeting settings replaces it. */
export const DEFAULT_CONSENT = 'Hi everyone, I am transcribing this call with LocalFlow so that I can write notes afterwards. The recording and the transcript stay on my computer. Tell me if you would rather I did not.';
const AUDIO_EXTENSIONS = ['wav', 'mp3', 'm4a', 'mp4', 'caf', '3gp', 'aac', 'ogg', 'opus', 'webm', 'flac'];
const fileName = value => String(value || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Meeting';

export async function createMeetingService({ directory, notes, phoneNotes, transcription, native, binary, announce, separateSpeakers, notify = () => {}, getSettings = async () => ({}), summarize = summarizeMeeting, translate = translateMeeting, ask = askCodex, runAgent = null, familiar = systemLanguages(), pollMs = 4000 }) {
  const store = createMeetingStore(directory);
  // Settings written by earlier versions lack the newer fields; these defaults fill them in.
  const settings = { automaticOffers: true, separateSpeakers: true, retainAudio: true, summaryLanguage: 'auto', languages: [], translateTo: null, consentText: '', sayNotice: false, summaryKind: 'auto', summaryInstructions: '', afterAgent: null, fileIn: 'folder', databaseId: null, ...store.readSettings() };
  const persistSettings = () => store.saveSettings(settings);
  const writer = createMeetingNotes({ notes, store, settings, persistSettings });
  const phoneWriter = phoneNotes ? createMeetingNotes({ notes: phoneNotes, store, settings, persistSettings }) : writer;
  const writerFor = session => session.phoneKey ? phoneWriter : writer;
  let activeId = null, offer = null, capabilities = null, candidates = [], calendarEvents = [], closing = false, browser = null;
  let actions = Promise.resolve(), draining = null, summarizing = null, timer, currentJob = null, working = null, published = '';
  let separating = null;
  const suppressed = new Map();
  // Applications that use the microphone now, by how many polls in a row they were seen (or missed).
  let detected = new Map(), detecting = null, watchedCall = null, watchedMissing = 0;
  // Only for the pill: meetings of this app run, when their processing ended and which ones were waved away.
  const recordedNow = new Set(), finished = new Map(), dismissed = new Set(), digests = new Map();
  const active = () => activeId ? store.get(activeId) : null;
  const chosenLanguages = session => session.languages || settings.languages;
  const digest = session => {
    if (!digests.has(session.id)) {
      const summary = store.readSummary(session.id), first = shortText(summary?.overview?.[0]?.text, 1000);
      const sentence = first.match(/^.*?[.!?…。！？](?=\s|$)/su)?.[0] || first;
      digests.set(session.id, { excerpt: sentence.length > 200 ? `${sentence.slice(0, 199)}…` : sentence, actions: (summary?.actions || []).map(meetingActionId) });
    }
    const { excerpt, actions } = digests.get(session.id);
    return { excerpt, actionCount: actions.length, openActionCount: actions.filter(id => !session.completedActions?.[id]).length };
  };
  const publicSession = session => {
    const { chunks, notices, speakerTurns, phoneKey, phoneRetry, directory: privateDirectory, noteCreate, readable, typedNotes, ...value } = session;
    return { ...value, ...digest(session), chunkCount: chunks.length, processedChunks: chunks.filter(chunk => chunk.status === 'done').length, pendingChunks: chunks.filter(chunk => ['pending', 'processing'].includes(chunk.status)).length, failedChunks: chunks.filter(chunk => chunk.status === 'error').length };
  };
  const detail = (session, language) => {
    const summary = store.readSummary(session.id), transcript = store.transcript(session);
    const translation = language && session.translations?.[language] ? { language, state: session.translations[language].state, segments: currentTranslation(store.readTranslation(session.id, language), transcript) } : null;
    return { session: publicSession(session), summary, translation, transcript, typedNotes: session.typedNotes || '', actionStatus: (summary?.actions || []).map(action => session.completedActions?.[meetingActionId(action)] === true) };
  };
  /** The one thing the pill shows. */
  function focus() {
    const now = active(), about = session => ({ id: session.id, title: session.title, application: session.application });
    if (now) return { kind: now.state === 'paused' ? 'paused' : now.state === 'stopping' ? 'saving' : 'recording', ...about(now), elapsedMs: now.elapsedMs, muted: now.muted === true, callEnded: now.callEnded === true, starting: now.state === 'starting', sources: now.sources || [] };
    if (offer) return { kind: 'offer', ...about(offer), offerKind: offer.kind, processId: offer.processId || 0 };
    const recent = [...recordedNow].map(id => store.sessions.get(id)).filter(session => session && !dismissed.has(session.id)).sort((a, b) => b.startedAt - a.startedAt);
    for (const session of recent) if (!finished.has(session.id)) {
      const waiting = session.chunks.some(chunk => ['pending', 'processing'].includes(chunk.status));
      return { kind: 'processing', ...about(session), noteId: session.noteId, stage: waiting ? 'transcribing' : 'summarizing', ...(waiting ? { progress: Math.round(session.chunks.filter(chunk => !['pending', 'processing'].includes(chunk.status)).length / session.chunks.length * 100) / 100 } : {}) };
    }
    for (const session of recent) if (Date.now() - finished.get(session.id) < FINISHED_MS) {
      const message = session.captureFailed ? session.errors.at(-1) : session.summaryError || session.chunks.find(chunk => chunk.status === 'error')?.error;
      return { kind: message ? 'error' : 'ready', ...about(session), noteId: session.noteId, ...(message ? { message } : {}) };
    }
    return null;
  }
  let speech = null, noticeError = '';
  // An answer and an event can overtake each other on their way; the interface keeps the one with the higher number.
  // It begins with the time, so that a host that was started again is always ahead of the one before.
  let serial = Date.now();
  const status = () => ({ serial: ++serial, speakingNotice: Boolean(speech), noticeError, active: active() ? publicSession(active()) : null, offer: offer ? { ...offer } : null, focus: focus(),
    sessions: [...store.sessions.values()].sort((a, b) => b.startedAt - a.startedAt).slice(0, 100).map(publicSession), settings: { ...settings }, consent: settings.consentText || DEFAULT_CONSENT, capabilities, candidates, browser: browser?.status() || null, errors: store.errors });
  const publish = () => {
    if (closing) return;
    const value = status(), text = JSON.stringify({ ...value, serial: 0 });
    if (text !== published) { published = text; notify({ type: 'meeting-state', ...value }); }
  };
  // Keep playback outside the recorder queue. A manual notice can straddle the start of capture.
  function trackNotice(session) {
    if (!speech || speech.range) return;
    const range = { text: speech.text, startMs: session.elapsedMs };
    speech.started = Date.now();
    speech.range = range;
    speech.session = session;
    (session.notices ||= []).push(range);
    store.save(session);
  }
  function finishNotice(job) {
    if (!job || job !== speech) return;
    speech = null;
    if (job.range) {
      job.range.endMs = Math.max(job.session.elapsedMs, job.range.startMs + Date.now() - job.started);
      store.save(job.session);
    }
    publish();
  }
  function stopNotice() {
    speech?.controller.abort();
    finishNotice(speech);
    return status();
  }
  function sayNotice() {
    if (closing || speech) return status();
    noticeError = '';
    const job = speech = { controller: new AbortController(), text: settings.consentText || DEFAULT_CONSENT };
    if (active()) trackNotice(active());
    publish();
    void (async () => {
      try { await announce(job.text, job.controller.signal); }
      catch { if (speech === job) noticeError = 'Could not play the notice. Copy it into the call chat instead.'; }
      finally { finishNotice(job); }
    })();
    return status();
  }
  const recordError = (session, error) => { session.errors ||= []; const message = failureText(error); if (!session.errors.includes(message)) { session.errors.push(message); store.save(session); } };
  const syncNote = async (session, summary = store.readSummary(session.id)) => {
    if (session.deleted) return;
    try { await writerFor(session).sync(session, store.transcript(session), summary); }
    catch (error) { session.noteError = failureText(error); store.save(session); }
  };
  const recover = session => {
    // A crashed host cannot still own playback. Bound unfinished intervals before recovery.
    for (const notice of session.notices || []) notice.endMs ??= Math.max(notice.startMs, session.elapsedMs);
    if (session.id === activeId) {
      // The native recorder survives a host restart. Only finalized journal entries are safe to replay while it owns .part files.
      const journal = join(store.audioDirectory(session.id), 'manifest.jsonl');
      if (existsSync(journal)) for (const line of readFileSync(journal, 'utf8').split('\n')) {
        let chunk;
        try { chunk = JSON.parse(line); } catch { continue; }
        if (chunk?.type === 'chunk') try { store.addChunk(session, chunk); } catch (error) { recordError(session, error); }
      }
      for (const chunk of session.chunks) {
        if (!chunk.again && existsSync(join(store.folder(session.id), 'transcript', `${chunk.id}.json`))) chunk.status = 'done';
        else if (chunk.status === 'processing') chunk.status = 'pending';
      }
    } else store.recover(session);
    if (session.id !== activeId && activeStates.has(session.state)) {
      session.state = 'interrupted'; session.interrupted = true; session.endedAt = session.endedAt || Date.now();
      recordError(session, new Error('Recording was interrupted. Saved audio is being recovered; recording has not restarted.'));
    }
    if (session.speakerState === 'running') session.speakerState = 'pending';
    if (session.summaryState === 'running') session.summaryState = 'pending';
    store.save(session);
  };
  // Reconcile before recovering any partial WAV: the desktop recorder may still have an open handle after Node alone crashed.
  const capture = await native('meeting-call', { action: 'status' });
  if (!capture || !['idle', 'starting', 'recording', 'paused', 'stopping', 'stopped', 'error'].includes(capture.state)) throw new Error('The native meeting recorder state could not be verified. Audio recovery has not started.');
  const attached = store.sessions.get(capture.sessionId);
  if (attached && ['recording', 'paused'].includes(capture.state)) {
    recordedNow.add(attached.id); activeId = attached.id; attached.state = capture.state; attached.summaryState = 'waiting';
    delete attached.endedAt; delete attached.interrupted; attached.nextSummaryRetryAt = null;
    if (Number.isFinite(capture.elapsedMs)) attached.elapsedMs = Math.max(attached.elapsedMs || 0, capture.elapsedMs);
    if (typeof capture.muted === 'boolean') attached.muted = capture.muted;
    if (Array.isArray(capture.sources)) attached.sources = capture.sources;
    if (capture.loopbackMode) { attached.loopbackMode = capture.loopbackMode; attached.processId = capture.processId; }
  } else if (activeStates.has(capture.state)) {
    const stopped = await native('meeting-call', { action: 'stop', ...(capture.sessionId ? { sessionId: capture.sessionId } : {}) });
    if (!stopped || !['idle', 'stopped', 'error'].includes(stopped.state)) throw new Error('The unrecognized meeting recorder did not confirm stopping. Audio recovery has not started.');
    store.errors.push({ sessionId: capture.sessionId, message: 'An unrecognized recording was stopped and its audio flushed to disk. Existing saved audio is preserved for recovery.' });
  }
  for (const session of store.sessions.values()) recover(session);

  /** Everything that can be done now is done; the pill shows the result for a moment. */
  const finish = session => { finished.set(session.id, Date.now()); store.save(session); publish(); };
  const runningTranslations = session => Object.entries(session.translations || {}).filter(([, value]) => value.state === 'running').map(([language]) => language);
  function requestTranslation(session, language) {
    session.translations = { ...session.translations, [language]: { state: 'running', done: 0, total: 0 } }; store.save(session);
  }
  /** The user's typed notes: in the meeting block of a page, and in the meeting note itself. */
  async function ownNotes(session) {
    const typed = shortText(session.typedNotes, 20_000), page = await writerFor(session).userText(session).catch(() => '');
    return [typed, page].filter(Boolean).join('\n\n');
  }
  /** The agent chosen in Meeting settings starts once per meeting, after its notes are written. Off until the user picks one. */
  async function startAgent(session) {
    const agent = settings.afterAgent;
    if (!agent || !runAgent || session.agentStartedAt || session.deleted || !session.noteId) return;
    session.agentStartedAt = Date.now(); session.agentId = agent; store.save(session);
    const pageIds = [...new Set([session.noteId, ...(session.blockPages || [])])];
    try { await runAgent({ id: agent, pageIds, text: `The meeting "${session.title}" has ended. Its notes, with summary and transcript, are on the page ${session.noteId}.` }); session.agentError = null; }
    catch (error) { session.agentError = failureText(error); }
    if (!session.deleted) { store.save(session); publish(); }
  }
  async function finishSession(session) {
    const segments = store.transcript(session);
    if (!segments.length) { await syncNote(session); session.summaryState = 'empty'; session.state = finalState(session); finish(session); return; }
    session.summaryState = 'running'; store.save(session); publish();
    const { controller } = working = { id: session.id, controller: new AbortController() };
    try {
      const summary = await summarize({ directory, binary, settings: await getSettings(), session, segments, summaryLanguage: settings.summaryLanguage, usualLanguages: chosenLanguages(session).length ? chosenLanguages(session) : await familiar,
        kind: session.summaryKind || settings.summaryKind, ownInstructions: settings.summaryInstructions, ownNotes: await ownNotes(session), signal: controller.signal });
      if (closing || session.deleted || session.summaryState !== 'running') return;
      store.saveSummary(session.id, summary); digests.delete(session.id);
      session.summaryError = null; session.nextSummaryRetryAt = null;
      await syncNote(session);
      if (session.deleted || session.summaryState !== 'running') return;
      if (!settings.retainAudio && !session.noteError && !(session.phoneKey && session.speakerState === 'error')) { store.removeAudio(session.id); session.audioRetained = false; }
      // Whoever sees "ready" opens the note, so the note comes first.
      session.summaryState = 'ready'; session.state = finalState(session);
      if (settings.translateTo && settings.translateTo !== session.spoken?.[0]?.language && !session.translations?.[settings.translateTo]) requestTranslation(session, settings.translateTo);
      finish(session);
      void startAgent(session);
    } catch (error) {
      if (closing || session.deleted || session.summaryState !== 'running') return;
      session.summaryState = 'pending'; session.summaryError = failureText(error);
      session.summaryAttempts = (session.summaryAttempts || 0) + 1;
      session.nextSummaryRetryAt = Date.now() + Math.min(60 * 60_000, 60_000 * 2 ** Math.min(session.summaryAttempts - 1, 6));
      store.save(session);
      await syncNote(session); finish(session);
    } finally { if (working?.controller === controller) working = null; publish(); }
  }
  async function translateSession(session, language) {
    const segments = store.transcript(session), { controller } = working = { id: session.id, controller: new AbortController() };
    const current = session.translations[language], total = segments.length;
    // Changed languages, a deleted meeting or a new request replace this record.
    const stale = () => closing || session.deleted || session.translations?.[language] !== current;
    try {
      await translate({ directory, binary, settings: await getSettings(), segments, language, saved: store.readTranslation(session.id, language), signal: controller.signal,
        save: (value, done) => { if (stale()) return controller.abort(); store.saveTranslation(session, language, value); Object.assign(current, { done, total }); store.save(session); publish(); } });
      if (!stale()) Object.assign(current, { state: 'ready', done: total, total });
    } catch (error) {
      if (!stale()) Object.assign(current, { state: 'error', error: failureText(error) });
    } finally { if (working?.controller === controller) working = null; if (!closing) store.save(session); publish(); }
  }

  async function drain() {
    while (!closing) {
      const waiting = [...store.sessions.values()].filter(value => value.chunks.some(chunk => chunk.status === 'pending'));
      const session = waiting.find(value => value.id === activeId) || waiting[0];
      if (!session) break;
      // Yield the warm worker between meeting chunks to interactive dictation.
      if (transcription.isBusy?.('dictation')) break;
      const chunk = session.chunks.find(value => value.status === 'pending');
      chunk.status = 'processing'; store.save(session);
      const id = currentJob = `meeting:${session.id}:${chunk.id}`;
      try {
        const options = { transcriptOnly: true, cleanupLevel: 'none', languages: chosenLanguages(session), familiar: await familiar, heard: store.heard(session), ...(chunk.imported ? { window: { start: chunk.startMs / 1000 } } : {}) };
        const result = await transcription.send('transcribe', { path: chunk.path, options }, id, { owner: 'meeting' });
        if (session.deleted) continue;
        store.completeChunk(session, chunk, result);
        if (chunk.imported) continueImport(session, chunk, result);
        // Notes receive regular durable checkpoints; audio and transcript chunks are already saved.
        if (!session.lastNoteAt || Date.now() - session.lastNoteAt > 30_000) { await syncNote(session); session.lastNoteAt = Date.now(); store.save(session); }
      } catch (error) {
        chunk.status = closing || error.code === 'CANCELLED' ? 'pending' : 'error'; chunk.error = failureText(error); store.save(session);
      } finally { if (currentJob === id) currentJob = null; publish(); }
      await new Promise(resolve => setImmediate(resolve));
    }
  }
  /** The worker read one part of an uploaded file; the next part starts where it ended. */
  function continueImport(session, chunk, result) {
    const whole = Number.isFinite(result.fileDuration) ? result.fileDuration * 1000 : chunk.endMs;
    session.imported = { ...session.imported, durationMs: Math.max(whole, chunk.endMs) };
    session.elapsedMs = Math.max(session.elapsedMs || 0, chunk.endMs);
    if (whole - chunk.endMs > 500 && !session.chunks.some(item => item.index === chunk.index + 1)) store.addChunk(session, { source: 'remote', index: chunk.index + 1, startMs: chunk.endMs, endMs: whole, path: chunk.path, imported: true });
    store.save(session);
  }
  async function identify(session) {
    const files = remoteFiles(session);
    if (!files.length) { delete session.speakerState; store.save(session); return; }
    const controller = new AbortController();
    separating = { id: session.id, controller };
    session.speakerState = 'running'; store.save(session); publish();
    try {
      const turns = await separateSpeakers(files, controller.signal);
      if (controller.signal.aborted || session.deleted) return;
      session.speakerTurns = turns;
      session.speakerState = 'ready';
    } catch (error) {
      if (!controller.signal.aborted) {
        session.speakerState = 'error'; session.speakerError = failureText(error);
      }
    } finally {
      separating = null;
      if (session.speakerState === 'running') session.speakerState = 'pending';
      store.save(session); publish();
    }
  }

  async function summarizePending() {
    for (const session of store.sessions.values()) {
      if (closing) return;
      if (activeStates.has(session.state) || session.chunks.some(chunk => ['pending', 'processing'].includes(chunk.status))) continue;
      if (session.speakerState === 'pending' && !session.chunks.some(chunk => chunk.status === 'error')) {
        if (activeId) continue;
        await identify(session);
        if (closing || session.deleted || session.speakerState === 'pending') continue;
        if (session.summaryState === 'ready' || session.nextSummaryRetryAt > Date.now()) await syncNote(session);
      }
      if (['ready', 'empty', 'running', 'error'].includes(session.summaryState) || session.nextSummaryRetryAt > Date.now()) continue;
      if (session.chunks.some(chunk => chunk.status === 'error')) { await syncNote(session); session.state = 'error'; session.summaryState = 'error'; finish(session); continue; }
      await syncNote(session); if (!closing) await finishSession(session);
    }
    for (const session of [...store.sessions.values()]) {
      if (activeStates.has(session.state) || session.chunks.some(chunk => ['pending', 'processing'].includes(chunk.status))) continue;
      for (const language of runningTranslations(session)) if (!closing) await translateSession(session, language);
    }
  }
  function wake() {
    if (!draining && !closing) draining = drain().catch(error => { store.errors.push({ message: failureText(error) }); publish(); }).finally(() => {
      draining = null;
      if (!summarizing && !closing) summarizing = summarizePending().catch(error => { store.errors.push({ message: failureText(error) }); publish(); }).finally(() => { summarizing = null; });
    });
  }

  async function probe() {
    capabilities = await native('meeting-call', { action: 'probe' });
    candidates = Array.isArray(capabilities.candidates) ? capabilities.candidates.map(value => ({ ...value, confirmedCall: false })) : [];
    publish(); return capabilities;
  }
  function suppress(value) {
    const now = Date.now(), until = value.calendarEvent?.endMs > now ? value.calendarEvent.endMs + 5 * 60_000 : now + 30 * 60_000;
    if (value.callId) suppressed.set(value.callId, now + 24 * 60 * 60_000);
    // The same call can be known from the browser extension and from the system; whole-computer recording covers every call.
    for (const call of detected.values()) if (value.processId && call.processId === value.processId || value.loopbackMode === 'system') suppressed.set(call.callId, now + 24 * 60 * 60_000);
    if (value.calendarEvent?.id) suppressed.set(`calendar:${value.calendarEvent.id}`, until);
    if (value.conferenceId) suppressed.set(`conference:${value.conferenceId}`, until);
  }
  function makeOffer(value, kind = 'manual') {
    if (active()) return status();
    const callId = shortText(value.callId || value.id || randomUUID(), 500);
    const conferenceId = shortText(value.conferenceId || value.calendarEvent?.conferenceId, 500);
    if (suppressed.has(callId) || conferenceId && suppressed.has(`conference:${conferenceId}`)) return status();
    if (offer?.callId === callId) return status();
    const calendarEvent = value.calendarEvent || (conferenceId ? calendarEvents.find(event => event.conferenceId === conferenceId) : null);
    offer = { id: offer?.conferenceId === conferenceId && conferenceId ? offer.id : randomUUID(), callId, conferenceId, kind, confirmedCall: kind === 'call', createdAt: Date.now(), title: shortText(value.title || calendarEvent?.title), application: shortText(value.application), processId: value.processId, microphoneDeviceId: value.microphoneDeviceId, calendarEvent };
    publish(); return status();
  }
  /** Polls the applications that use the microphone: a call is offered, and the end of the recorded one is noticed. */
  async function detect() {
    // A paired browser extension knows its calls better than the address of the open tab.
    const seen = await native('meeting-call', { action: 'detect', browser: !browser?.status().paired });
    const now = Array.isArray(seen?.candidates) ? seen.candidates.filter(value => typeof value.callId === 'string').map(value => ({ ...value, application: value.service || value.application })) : [];
    // Playing sound while listening makes a call; a voice message only listens.
    const next = new Map(now.map(value => [value.callId, { ...value, calls: value.capture && value.render ? (detected.get(value.callId)?.calls || 0) + 1 : 0, missing: 0 }]));
    for (const [callId, value] of detected) if (!next.has(callId) && value.missing < 1) next.set(callId, { ...value, calls: 0, missing: value.missing + 1 });
    if (offer && detected.has(offer.callId) && !next.has(offer.callId)) { offer = null; publish(); }
    detected = next;
    const session = active();
    if (!session) {
      // Windows tells which of them is a meeting; games and voice chats are not offered.
      const call = settings.automaticOffers && (!offer || offer.kind === 'calendar') && now.find(value => value.service !== null && !(settings.declined?.[value.application] >= 2) && detected.get(value.callId).calls >= 2 && !suppressed.has(value.callId));
      if (call) {
        const time = Date.now(), planned = calendarEvents.filter(event => event.startMs - 5 * 60_000 <= time && event.endMs > time);
        const event = offer?.calendarEvent || (planned.length === 1 ? planned[0] : undefined);
        if (!event || !suppressed.has(`calendar:${event.id}`)) makeOffer({ ...call, title: offer?.title || event?.title, calendarEvent: event }, 'call');
      }
      return;
    }
    const recorded = now.find(value => value.callId === watchedCall) || (session.processId && now.find(value => value.processId === session.processId));
    if (recorded) {
      watchedCall = recorded.callId; watchedMissing = 0; suppressed.set(recorded.callId, Date.now() + 24 * 60 * 60_000);
      if (session.callEnded) { session.callEnded = false; store.save(session); publish(); }
    } else if (watchedCall && ++watchedMissing === 2) { session.callEnded = true; store.save(session); publish(); }
  }
  function poll() {
    if (closing || detecting || !settings.automaticOffers && !active()) return;
    // An older native shell or a denied permission only means that nothing is offered.
    detecting = detect().catch(() => {}).finally(() => { detecting = null; });
  }
  function reminders() {
    if (!settings.automaticOffers || active() || offer) return;
    const now = Date.now();
    for (const [id, until] of suppressed) if (until < now) suppressed.delete(id);
    const event = calendarEvents.find(value => value.startMs - 120_000 <= now && value.endMs > now && !suppressed.has(`calendar:${value.id}`) && !(value.conferenceId && suppressed.has(`conference:${value.conferenceId}`)));
    if (event) makeOffer({ callId: `calendar:${event.id}`, title: event.title, calendarEvent: event }, 'calendar');
  }

  async function start(value = {}) {
    if (active()) return status();
    if (Object.hasOwn(value, 'languages') && value.languages !== undefined) value = { ...value, languages: languageList(value.languages) };
    const loopbackMode = value.loopbackMode === 'system' ? 'system' : 'process';
    if (loopbackMode === 'process' && (!Number.isSafeInteger(value.processId) || value.processId < 1)) throw new Error('Choose the application whose call audio should be recorded.');
    const id = randomUUID(), now = Date.now();
    const session = { id, title: shortText(value.title) || (shortText(value.application) ? `${shortText(value.application, 100)} call` : 'Meeting'), application: shortText(value.application), callId: shortText(value.callId, 500), conferenceId: shortText(value.conferenceId || value.calendarEvent?.conferenceId, 500), calendarEvent: value.calendarEvent,
      startedAt: now, state: 'starting', elapsedMs: 0, muted: false, processId: value.processId || 0, loopbackMode, microphoneDeviceId: value.microphoneDeviceId,
      summaryState: 'waiting', errors: [], chunks: [], audioRetained: true, readable: true, ...(separateSpeakers && settings.separateSpeakers ? { speakerState: 'pending' } : {}), ...(value.languages ? { languages: value.languages } : {}) };
    mkdirSync(store.audioDirectory(id), { recursive: true }); store.save(session); activeId = id; offer = null; recordedNow.add(id);
    separating?.controller.abort();
    watchedCall = [...detected.values()].find(call => call.callId === session.callId || session.processId && call.processId === session.processId)?.callId || null; watchedMissing = 0;
    suppress(session);
    publish();
    try {
      // The recorder comes first: the note can be written a moment later, a spoken word cannot be recorded again.
      const capture = await native('meeting-call', { action: 'start', sessionId: id, directory: store.audioDirectory(id), processId: session.processId, microphoneDeviceId: session.microphoneDeviceId, loopbackMode });
      session.state = capture.state || 'recording'; session.sources = capture.sources || []; store.save(session); publish();
      if (speech) trackNotice(session);
      else if (session.state === 'recording' && settings.sayNotice === true) sayNotice();
      await syncNote(session);
    } catch (error) {
      await native('meeting-call', { action: 'stop', sessionId: id }).catch(() => {});
      session.state = 'error'; session.captureFailed = true; session.endedAt = Date.now(); session.summaryState = 'pending'; activeId = null; recordError(session, error); await syncNote(session); wake(); throw error;
    } finally { publish(); }
    return status();
  }
  /** Another application, without a pause for the microphone. */
  async function setSource(value) {
    const session = active();
    if (!session || session.id !== value.id || !['recording', 'paused'].includes(session.state)) throw new Error('No matching recording.');
    const loopbackMode = value.loopbackMode === 'system' ? 'system' : 'process';
    if (loopbackMode === 'process' && (!Number.isSafeInteger(value.processId) || value.processId < 1)) throw new Error('Choose the application whose call audio should be recorded.');
    const result = await native('meeting-call', { action: 'set-source', sessionId: session.id, loopbackMode, processId: loopbackMode === 'system' ? 0 : value.processId });
    Object.assign(session, { loopbackMode: result.loopbackMode, processId: result.processId, sources: result.sources || [], application: loopbackMode === 'system' ? '' : shortText(value.application), callId: '', callEnded: false });
    watchedCall = null; watchedMissing = 0; store.save(session); publish(); return status();
  }
  async function stop() {
    const session = active(); if (!session) return status();
    stopNotice();
    session.state = 'stopping'; store.save(session); publish();
    try {
      const result = await native('meeting-call', { action: 'stop', sessionId: session.id });
      for (const chunk of result.chunks || []) store.addChunk(session, chunk);
      session.elapsedMs = session.chunks.reduce((end, chunk) => Math.max(end, chunk.endMs), Math.max(session.elapsedMs, result.elapsedMs || 0));
    } catch (error) {
      recordError(session, error);
      const current = await native('meeting-call', { action: 'status' }).catch(() => null);
      if (!current || !['stopped', 'error', 'idle'].includes(current.state)) { session.state = 'error'; store.save(session); publish(); return status(); }
    }
    store.recover(session);
    session.endedAt = Date.now(); session.state = 'processing'; session.summaryState = 'pending'; activeId = null; store.save(session);
    await syncNote(session); publish(); wake(); return status();
  }

  /** A meeting that is not recording and whose text can be worked on again. */
  const settled = id => { const session = store.get(id); if (session.id === activeId || activeStates.has(session.state)) throw new Error('Stop this meeting first.'); return session; };
  const interrupt = session => {
    if (currentJob?.startsWith(`meeting:${session.id}:`)) transcription.cancel(currentJob);
    if (separating?.id === session.id) separating.controller.abort();
    if (working?.id === session.id) working.controller.abort();
  };
  const reopen = session => {
    // Costs nothing when the text stays the same: only changed parts are translated again.
    for (const language of Object.keys(session.translations || {})) requestTranslation(session, language);
    session.summaryState = 'pending'; session.nextSummaryRetryAt = null; session.summaryError = null; session.state = 'processing';
    finished.delete(session.id); dismissed.delete(session.id); store.save(session); publish(); wake();
  };

  const linkPage = (session, pageId) => { if (typeof pageId === 'string' && /^[\w-]{1,100}$/.test(pageId) && pageId !== session.noteId) session.blockPages = [...new Set([...(session.blockPages || []), pageId])].slice(-10); };
  async function createImport(path, value = {}, phone) {
    if (typeof path !== 'string' || !isAbsolute(path) || !importedAudio.test(path)) throw new Error('Choose an audio file: WAV, MP3, M4A, CAF, 3GP, AAC, OGG, Opus, WebM or FLAC.');
    const file = statSync(path);
    if (!file.isFile() || file.size < 64) throw new Error('This file holds no audio.');
    if (file.size > 4 * 1024 ** 3) throw new Error('Recordings larger than 4 GB cannot be transcribed.');
    if (Object.hasOwn(value, 'languages') && value.languages !== undefined) value = { ...value, languages: languageList(value.languages) };
    const id = randomUUID(), extension = extname(path).toLowerCase(), name = phone ? 'Room meeting' + extension : basename(path);
    // The time of the file is the best guess of when the recording ended.
    const startedAt = Math.min(Date.now(), phone?.startedAt ?? (Number.isFinite(file.mtimeMs) && file.mtimeMs > 0 ? file.mtimeMs : Date.now()));
    const session = { id, title: shortText(value.title) || shortText(name.slice(0, -extension.length), 160) || 'Recording', application: '', callId: '', conferenceId: '', startedAt, state: 'processing', elapsedMs: 0, muted: false, processId: 0, loopbackMode: 'system',
      summaryState: 'pending', errors: [], chunks: [], audioRetained: true, readable: true, ...(separateSpeakers && settings.separateSpeakers ? { speakerState: 'pending' } : {}), imported: { name: shortText(name, 200), extension: extension.slice(1) }, ...(value.languages ? { languages: value.languages } : {}) };
    if (phone) { session.phoneKey = phone.key; session.phoneRetry = phone.retry || 0; linkPage(session, phone.pageId); }
    // Publish the session and the first pending chunk in one atomic store write.
    mkdirSync(store.audioDirectory(id), { recursive: true });
    const copy = join(store.audioDirectory(id), `imported${extension}`);
    copyFileSync(path, copy);
    store.addChunk(session, { source: 'remote', index: 0, startMs: 0, endMs: 1000, path: copy, imported: true });
    recordedNow.add(id);
    await syncNote(session); publish(); wake();
    return { id, noteId: session.noteId };
  }
  const running = new Set();
  /** Work that waits for a dialog or the language model; recording controls must not wait behind it. */
  const outside = {
    'stop-notice': stopNotice,
    import: async value => {
      const path = typeof value.path === 'string' ? value.path : (await native('open-dialog', { title: 'Choose a recording', extensions: AUDIO_EXTENSIONS }))?.[0];
      if (!path) return null;
      const operation = actions.then(() => createImport(path, value)); actions = operation.catch(() => {}); return operation;
    },
    'save-audio': async value => {
      const session = settled(value.id);
      if (session.audioRetained === false || !session.chunks.length || !session.chunks.every(chunk => existsSync(chunk.path))) throw new Error('The audio of this meeting was not kept.');
      const imported = session.chunks.find(chunk => chunk.imported), extension = imported ? extname(imported.path).slice(1).toLowerCase() : 'wav';
      let path = await native('save-dialog', { title: 'Save the audio', defaultName: `${fileName(session.title)}.${extension}`, extensions: [extension] });
      if (!path) return null;
      if (!path.toLowerCase().endsWith(`.${extension}`)) path += `.${extension}`;
      return imported ? copyWhole(imported.path, path) : await mixMeetingAudio(session.chunks, path);
    },
    skill: async value => {
      const session = store.get(value.id), controller = new AbortController();
      running.add(controller);
      try {
        return await runMeetingSkill({ directory, binary, settings: await getSettings(), ask, skill: value.skill, topic: shortText(value.topic, 300), session, segments: store.transcript(session), summary: store.readSummary(session.id), ownNotes: await ownNotes(session), summaryLanguage: settings.summaryLanguage, signal: controller.signal });
      } finally { running.delete(controller); }
    },
    /** Every task of a meeting becomes a page in the chosen database, once; it links back to the meeting. */
    tasks: async value => {
      const session = store.get(value.id), tree = (await notes.list()).items;
      const holds = items => items.some(item => item.id === value.databaseId && item.kind === 'database' || holds(item.children || []));
      if (typeof value.databaseId !== 'string' || !holds(tree)) throw new Error('Choose a database for the tasks.');
      const tasks = (Array.isArray(value.tasks) ? value.tasks : store.readSummary(session.id)?.actions || []).filter(task => typeof task?.text === 'string' && task.text.trim()).slice(0, 100);
      if (!tasks.length) throw new Error('This meeting has no tasks yet.');
      const link = session.noteId ? `[${session.title.replace(/[\\[\]]/g, '\\$&')}](localflow-note://${session.noteId})` : session.title.replace(/[\\[\]*_`#<>]/g, '\\$&');
      session.filedTasks ||= {}; let created = 0;
      for (const task of tasks) {
        const key = `${value.databaseId}:${shortText(task.text, 200)}`;
        if (session.filedTasks[key]) continue;
        const page = await notes.create({ kind: 'note', parentId: value.databaseId, label: shortText(task.text, 200), content: [`From the meeting ${link}.`, task.owner && `Owner: ${shortText(task.owner, 200)}`, task.dueDate && `Due: ${shortText(task.dueDate, 200)}`].filter(Boolean).join('\n\n') });
        session.filedTasks[key] = page.id; created++; store.save(session);
      }
      return { created, skipped: tasks.length - created, databaseId: value.databaseId };
    },
  };
  const methods = {
    'say-notice': sayNotice,
    status, list: () => [...store.sessions.values()].sort((a, b) => b.startedAt - a.startedAt).map(publicSession), sources: probe, start,
    offer: async value => {
      if (value.processId || value.callId) return makeOffer(value, value.kind === 'calendar' ? 'calendar' : 'manual');
      const found = (await native('meeting-call', { action: 'detect' }).catch(() => null))?.candidates || [];
      const call = found.find(candidate => candidate.capture && candidate.render) || found[0];
      // Asked for by hand, so a call that was declined earlier is no obstacle.
      return makeOffer({ ...(call && { application: call.application, processId: call.processId, microphoneDeviceId: call.microphoneDeviceId }), ...value }, value.kind === 'calendar' ? 'calendar' : 'manual');
    },
    read: value => detail(store.get(value.id), value.language),
    'read-note': value => { if (typeof value.noteId !== 'string') throw new Error('Choose a meeting note.'); const session = [...store.sessions.values()].find(session => session.noteId === value.noteId); return session ? detail(session, value.language) : null; },
    'separate-speakers': value => {
      const session = settled(value.id);
      if (!separateSpeakers || session.speakerTurns || ['pending', 'running'].includes(session.speakerState)) throw new Error('Speaker separation is unavailable.');
      if (session.chunks.some(chunk => chunk.status !== 'done')) throw new Error('Finish transcription first.');
      if (session.audioRetained === false || !remoteFiles(session).some(file => existsSync(file.path))) throw new Error('No call audio was kept for this meeting.');
      session.speakerState = 'pending'; delete session.speakerError;
      store.save(session); publish(); wake(); return status();
    },
    'edit-speaker': async value => {
      const session = settled(value.id);
      editSpeaker(session, value); digests.delete(session.id);
      store.save(session); publish(); await syncNote(session); return detail(session);
    },
    'action-check': async value => {
      const session = store.get(value.id), summary = store.readSummary(session.id);
      if (!Number.isSafeInteger(value.index) || value.index < 0 || typeof value.checked !== 'boolean' || !summary?.actions[value.index] || summary.actions[value.index].text !== value.text) throw new Error('This meeting action changed. Reload its summary before updating the checklist.');
      const key = meetingActionId(summary.actions[value.index]); session.completedActions ||= {};
      if (value.checked) session.completedActions[key] = true; else delete session.completedActions[key];
      store.save(session); await syncNote(session, summary); publish(); return detail(session);
    },
    'browser-status': () => browser?.status() || null,
    'browser-pair': () => { if (!browser) throw new Error('Browser detection is unavailable. Restart LocalFlow.'); return browser.pair(); },
    'browser-disconnect': () => { browser?.disconnect(); publish(); return status(); },
    accept: value => {
      const selected = offer ? { ...offer, ...value } : value;
      if (settings.declined?.[offer?.application]) methods.configure({ askAgain: offer.application });
      return start(offer && !selected.processId ? { ...selected, processId: 0, loopbackMode: 'system' } : selected);
    },
    dismiss: value => { if (offer?.id === value.id) return methods.decline(); dismissed.add(store.get(value.id).id); publish(); return status(); },
    decline: () => {
      // Some apps listen and play sound without a call. After two refusals in a row LocalFlow stops asking for that app.
      if (offer?.kind === 'call' && offer.application) { settings.declined = { ...settings.declined, [offer.application]: (settings.declined?.[offer.application] || 0) + 1 }; persistSettings(); }
      if (offer) suppress(offer);
      offer = null; publish(); return status();
    },
    stop, 'set-source': setSource,
    configure: value => {
      if (Object.hasOwn(value, 'automaticOffers')) { if (typeof value.automaticOffers !== 'boolean') throw new Error('Invalid meeting notification setting.'); settings.automaticOffers = value.automaticOffers; }
      if (Object.hasOwn(value, 'separateSpeakers')) {
        if (typeof value.separateSpeakers !== 'boolean') throw new Error('Invalid speaker setting.');
        settings.separateSpeakers = value.separateSpeakers;
        if (!value.separateSpeakers) for (const session of store.sessions.values()) {
          if (session.speakerState === 'pending' || session.speakerState === 'running') {
            if (separating?.id === session.id) separating.controller.abort();
            delete session.speakerState; store.save(session);
          }
        }
      }
      if (Object.hasOwn(value, 'retainAudio')) { if (typeof value.retainAudio !== 'boolean') throw new Error('Invalid audio retention setting.'); settings.retainAudio = value.retainAudio; }
      if (Object.hasOwn(value, 'summaryLanguage')) { if (typeof value.summaryLanguage !== 'string' || !/^(auto|[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*)$/.test(value.summaryLanguage)) throw new Error('Choose a language code.'); settings.summaryLanguage = value.summaryLanguage; }
      if (typeof value.askAgain === 'string') { const { [value.askAgain]: _, ...others } = settings.declined || {}; settings.declined = others; }
      if (Object.hasOwn(value, 'languages')) settings.languages = languageList(value.languages);
      if (Object.hasOwn(value, 'translateTo')) { if (value.translateTo !== null && !isLanguage(value.translateTo)) throw new Error('Choose a language code.'); settings.translateTo = value.translateTo; }
      if (Object.hasOwn(value, 'sayNotice')) {
        if (typeof value.sayNotice !== 'boolean') throw new Error('Invalid spoken notice setting.');
        settings.sayNotice = value.sayNotice;
      }
      if (!settings.automaticOffers && offer?.kind !== 'manual') offer = null;
      if (Object.hasOwn(value, 'consentText')) { if (typeof value.consentText !== 'string' || value.consentText.length > 2000) throw new Error('The notice can be at most 2000 characters long.'); settings.consentText = value.consentText.trim() === DEFAULT_CONSENT ? '' : value.consentText.trim(); }
      if (Object.hasOwn(value, 'summaryKind')) { if (!summaryKinds.includes(value.summaryKind)) throw new Error('Choose a kind of summary.'); settings.summaryKind = value.summaryKind; }
      if (Object.hasOwn(value, 'summaryInstructions')) { if (typeof value.summaryInstructions !== 'string' || value.summaryInstructions.length > 2000) throw new Error('Own instructions can be at most 2000 characters long.'); settings.summaryInstructions = value.summaryInstructions.trim(); }
      if (Object.hasOwn(value, 'afterAgent')) { if (value.afterAgent !== null && (typeof value.afterAgent !== 'string' || !/^[\w-]{1,100}$/.test(value.afterAgent))) throw new Error('Choose an agent.'); settings.afterAgent = value.afterAgent; }
      if (Object.hasOwn(value, 'fileIn')) { if (!['folder', 'database'].includes(value.fileIn) || value.fileIn === 'database' && !settings.databaseId) throw new Error('Make the meetings database first.'); settings.fileIn = value.fileIn; }
      persistSettings(); publish(); return status();
    },
    'set-languages': value => {
      const languages = languageList(value.languages);
      if (!value.retranscribe) { const session = store.get(value.id); session.languages = languages; store.save(session); publish(); return status(); }
      const session = settled(value.id);
      if (session.audioRetained === false || !session.chunks.length || !session.chunks.every(chunk => existsSync(chunk.path))) throw new Error('The audio of this meeting was not kept, so its speech cannot be recognized again.');
      session.languages = languages; session.readable = true;
      interrupt(session);
      // The old text stays readable until each part is replaced.
      for (const chunk of session.chunks) { chunk.status = 'pending'; chunk.again = true; delete chunk.error; }
      delete session.translations; store.removeTranslations(session.id);
      reopen(session); return status();
    },
    translate: value => {
      const session = store.get(value.id);
      if (!isLanguage(value.language)) throw new Error('Choose a language code.');
      if (session.translations?.[value.language]?.state !== 'running') requestTranslation(session, value.language);
      publish(); wake(); return status();
    },
    rename: async value => {
      const session = store.get(value.id), title = shortText(value.title);
      if (!title) throw new Error('Enter a title.');
      session.title = title; session.titleEdited = true; store.save(session);
      if (session.noteId) await notes.rename({ id: session.noteId, label: title });
      publish(); return status();
    },
    delete: value => {
      const session = settled(value.id);
      if (value.audioOnly) {
        if (session.chunks.some(chunk => chunk.status !== 'done')) throw new Error('This audio is still needed: not all of it is transcribed yet.');
        if (separating?.id === session.id) separating.controller.abort();
        if (['pending', 'running'].includes(session.speakerState)) delete session.speakerState;
        store.removeAudio(session.id); session.audioRetained = false; store.save(session);
      } else {
        store.remove(session); digests.delete(session.id); recordedNow.delete(session.id);
        interrupt(session);
      }
      publish(); return status();
    },
    'request-permission': value => native('meeting-call', { action: 'request-permission', kind: value.kind }),
    'open-privacy-settings': value => native('meeting-call', { action: 'open-privacy-settings', kind: value.kind }),
    retry: async value => {
      const session = value.id ? store.get(value.id) : [...store.sessions.values()].sort((a, b) => b.startedAt - a.startedAt).find(value => !activeStates.has(value.state));
      if (!session || activeStates.has(session.state)) throw new Error('Finish a meeting before retrying its processing.');
      if (value.kind !== undefined) { if (!summaryKinds.includes(value.kind)) throw new Error('Choose a kind of summary.'); session.summaryKind = value.kind; }
      store.recover(session); for (const chunk of session.chunks) if (chunk.status === 'error') { chunk.status = 'pending'; delete chunk.error; }
      reopen(session); return status();
    },
    'open-note': value => { const session = value.id ? store.get(value.id) : active() || [...store.sessions.values()].sort((a, b) => b.startedAt - a.startedAt)[0]; if (!session?.noteId) throw new Error('This meeting has no note yet.'); notify({ type: 'meeting-open-note', noteId: session.noteId }); return { noteId: session.noteId }; },
    /** What the user typed into the meeting block of a page; the summary reads it. */
    'typed-notes': value => {
      const session = store.get(value.id);
      if (typeof value.text !== 'string' || value.text.length > 20_000) throw new Error('These notes are too long for one meeting.');
      session.typedNotes = value.text; linkPage(session, value.pageId); store.save(session); return { saved: true };
    },
    /** A meeting block in a page shows this meeting. */
    link: value => { const session = store.get(value.id); linkPage(session, value.pageId); store.save(session); return detail(session); },
    'database-setup': async () => {
      const tree = (await notes.list()).items, holds = items => items.some(item => item.id === settings.databaseId && item.kind === 'database' || holds(item.children || []));
      if (!settings.databaseId || !holds(tree)) { settings.databaseId = await createMeetingDatabase(notes, await writer.folder()); }
      settings.fileIn = 'database'; persistSettings(); publish(); return status();
    },
    /** Moves the note of a meeting into a folder, page or database; in the meetings database it gets its row values. */
    'file-in': async value => {
      const session = store.get(value.id);
      if (!session.noteId) throw new Error('This meeting has no note yet.');
      if (typeof value.parentId !== 'string' || !/^[\w-]{1,100}$/.test(value.parentId)) throw new Error('Choose where to file this meeting.');
      await notes.move({ id: session.noteId, parentId: value.parentId });
      if (value.parentId === settings.databaseId) await writer.fillRow(session);
      publish(); return detail(session);
    },
    join: value => {
      const event = calendarEvents.find(item => item.id === value.eventId);
      if (!event?.joinUrl) throw new Error('This event has no link to join.');
      // Joining is asking for this meeting, also after Not now.
      suppressed.delete(`calendar:${event.id}`); if (event.conferenceId) suppressed.delete(`conference:${event.conferenceId}`);
      makeOffer({ callId: `calendar:${event.id}`, title: event.title, calendarEvent: event }, 'calendar');
      return { url: event.joinUrl };
    },
    'calendar-events': value => { calendarEvents = (Array.isArray(value.events) ? value.events : []).filter(event => typeof event.id === 'string' && Number.isFinite(event.startMs) && Number.isFinite(event.endMs) && event.endMs > event.startMs).map(event => ({ id: shortText(event.id, 500), title: shortText(event.title), startMs: event.startMs, endMs: event.endMs, conferenceId: shortText(event.conferenceId, 500), calendarId: shortText(event.calendarId, 500),
      ...(Array.isArray(event.attendees) ? { attendees: event.attendees.filter(name => typeof name === 'string').map(name => shortText(name, 80)).filter(Boolean).slice(0, 50) } : {}), ...(/^https:\/\//.test(event.joinUrl || '') ? { joinUrl: shortText(event.joinUrl, 2000) } : {}), ...(event.seriesId ? { seriesId: shortText(event.seriesId, 500) } : {}) })); reminders(); return status(); },
  };
  for (const action of ['pause', 'resume', 'mute']) methods[action] = async value => {
    const session = active(); if (!session || !['recording', 'paused'].includes(session.state)) throw new Error('No meeting is recording.');
    if (action === 'mute' && typeof value.muted !== 'boolean') throw new Error('Invalid microphone mute state.');
    const result = await native('meeting-call', { action, sessionId: session.id, ...(action === 'mute' ? { muted: value.muted } : {}) });
    session.state = result.state || (action === 'pause' ? 'paused' : action === 'resume' ? 'recording' : session.state);
    if (action === 'mute') session.muted = value.muted;
    store.save(session); publish(); return status();
  };

  function nativeEvent(event) {
    if (!event || typeof event.type !== 'string' || closing) return status();
    if (event.type === 'candidate') {
      candidates = [...candidates.filter(value => value.callId !== event.callId), event].slice(-30);
      if (settings.automaticOffers && event.confirmedCall === true && event.callId) makeOffer(event, 'call'); else publish();
      return status();
    }
    if (event.type === 'call-ended') {
      const ended = candidates.find(value => value.callId === event.callId);
      candidates = candidates.filter(value => value.callId !== event.callId);
      if (event.reason === 'connection-ended' && ended?.conferenceId && !candidates.some(value => value.conferenceId === ended.conferenceId)) suppressed.delete(`conference:${ended.conferenceId}`);
      if (offer?.callId === event.callId) offer = null;
      if (active()?.callId === event.callId) {
        const session = active(); session.callEnded = true; store.save(session);
        if (event.reason === 'connection-ended') { const operation = actions.then(stop); actions = operation.catch(error => recordError(session, error)); }
      }
      publish(); return status();
    }
    const session = store.sessions.get(event.sessionId); if (!session) return status();
    if (event.type === 'chunk') { store.addChunk(session, event); wake(); }
    if (event.type === 'state') {
      const state = event.status || event;
      if (['recording', 'paused'].includes(state.state) && activeId === session.id) session.state = state.state;
      if (Number.isFinite(state.elapsedMs)) session.elapsedMs = Math.max(session.elapsedMs, state.elapsedMs);
      if (typeof state.muted === 'boolean') session.muted = state.muted;
      if (Array.isArray(state.sources)) session.sources = state.sources;
      if (['stopped', 'error'].includes(state.state) && activeId === session.id && session.state !== 'stopping') {
        stopNotice();
        if (state.state === 'error') session.captureFailed = true;
        for (const chunk of state.chunks || []) store.addChunk(session, chunk);
        session.endedAt = Date.now(); session.state = 'processing'; session.summaryState = 'pending'; activeId = null; store.save(session); wake();
      }
    }
    if (['error', 'source-error', 'gap'].includes(event.type)) {
      if (event.fatal === true) session.captureFailed = true;
      if (event.type === 'gap') { session.gaps ||= []; session.gaps.push({ source: event.source, startMs: event.startMs, durationMs: event.durationMs, reason: event.reason }); store.save(session); }
      recordError(session, new Error(event.message || event.error || `${event.source || 'Audio'}: ${event.reason || 'capture interruption'}`));
    }
    if (event.type === 'source-restored') { session.sources = (session.sources || []).map(value => value.source === event.source ? { ...value, available: true, error: null } : value); }
    if (event.type === 'process-ended' && activeId === session.id && event.processId === session.processId) {
      session.callEnded = true; store.save(session);
      const operation = actions.then(stop); actions = operation.catch(error => recordError(session, error));
    }
    publish(); return status();
  }
  try { browser = await createBrowserBridge({ directory, onEvent: nativeEvent, getSources: probe }); }
  catch (error) { store.errors.push({ message: `Browser detection: ${failureText(error)}` }); }
  // publish() is silent unless something changed, such as a finished meeting leaving the pill.
  timer = setInterval(() => { reminders(); wake(); publish(); }, 2000); timer.unref?.();
  const pollTimer = setInterval(poll, pollMs); pollTimer.unref?.();
  wake();
  return {
    call(method, params = {}) {
      if (closing) return Promise.reject(new Error('Meetings are closing.'));
      if (!params || typeof params !== 'object' || Array.isArray(params)) return Promise.reject(new Error('Unknown meeting operation.'));
      if (Object.hasOwn(outside, method)) return Promise.resolve().then(() => outside[method](params));
      if (!Object.hasOwn(methods, method)) return Promise.reject(new Error('Unknown meeting operation.'));
      // A double click and native events cannot create two recording sessions.
      const operation = actions.then(() => methods[method](params)); actions = operation.catch(() => {}); return operation;
    },
    // These two calls are internal to the paired link. No path is accepted from the phone.
    phoneImport(path, phone) {
      if (closing) throw new Error('Meetings are closing.');
      const operation = actions.then(() => createImport(path, { title: phone.title }, phone));
      actions = operation.catch(() => {});
      return operation;
    },
    async phoneStatus(key, retry = 0) {
      const session = [...store.sessions.values()].find(item => item.phoneKey === key);
      if (!session) return null;
      const { summaryState, speakerState, noteId } = session;
      const failed = ['empty', 'error'].includes(summaryState) || (summaryState === 'pending' && session.summaryError)
        || (summaryState === 'ready' && (session.noteError || speakerState === 'error'));
      if (failed && retry > (session.phoneRetry || 0)) {
        session.phoneRetry = retry;
        if (speakerState === 'error') {
          if (settings.separateSpeakers) session.speakerState = 'pending'; else delete session.speakerState;
          delete session.speakerError;
        }
        if (summaryState === 'empty') for (const chunk of session.chunks) { chunk.again = true; chunk.status = 'pending'; }
        await this.call('retry', { id: session.id });
        return { state: 'transcribing', noteId };
      }
      if (failed) return { state: 'failed', noteId, error: summaryState === 'empty' ? 'No speech was heard.' :
        session.noteError ? 'Check that the meeting page can be edited.' : session.summaryError ? 'Check the summary settings on your computer.' :
        speakerState === 'error' ? 'Speaker separation failed on your computer.' : 'Check the speech model on your computer.' };
      return { state: summaryState === 'ready' && noteId ? 'ready' : 'transcribing', noteId, title: session.title };
    },
    nativeEvent,
    async close() {
      if (closing) return;
      closing = true; stopNotice(); separating?.controller.abort(); clearInterval(timer); clearInterval(pollTimer); working?.controller.abort(); for (const controller of running) controller.abort(); if (currentJob) transcription.cancel(currentJob);
      await browser?.close(); await actions; await detecting;
      if (active()) await stop();
      await draining; await summarizing; store.saveSettings(settings);
    },
  };
}
