import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { labelSpeakers, renderSpeakerReferences } from './speakers.mjs';
import { readableTranscript, withoutNotices } from './transcript.mjs';

export function writeRecord(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.${randomUUID()}.tmp`;
  const file = openSync(temporary, 'w', 0o600);
  try { writeFileSync(file, JSON.stringify(value)); fsyncSync(file); } finally { closeSync(file); }
  renameSync(temporary, path);
}

const read = (path, fallback) => existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback;
const sessionId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);
/** Formats an uploaded recording may have; the speech worker reads them all. */
export const importedAudio = /\.(wav|mp3|m4a|mp4|caf|3gp|aac|ogg|oga|opus|webm|flac)$/i;

export function createMeetingStore(directory) {
  const root = resolve(directory, 'meetings');
  mkdirSync(root, { recursive: true });
  const sessions = new Map(), errors = [], removed = new Set();
  const folder = id => { if (!sessionId(id)) throw new Error('Invalid meeting ID.'); return join(root, id); };
  for (const entry of readdirSync(root, { withFileTypes: true })) if (entry.isDirectory() && sessionId(entry.name)) {
    try {
      const value = read(join(folder(entry.name), 'session.json'));
      if (value?.id === entry.name && Array.isArray(value.chunks)) sessions.set(value.id, value);
    } catch (error) { errors.push({ sessionId: entry.name, message: `Meeting metadata needs recovery: ${error.message}` }); }
  }
  const get = id => { const value = sessions.get(id); if (!value) throw new Error('Meeting not found.'); return value; };
  // Work that was still running when its meeting was deleted must not bring it back.
  const save = session => { if (session.deleted) return session; writeRecord(join(folder(session.id), 'session.json'), session); sessions.set(session.id, session); return session; };
  const audioDirectory = id => join(folder(id), 'audio');
  const chunkPath = (id, chunk) => join(folder(id), 'transcript', `${chunk.id}.json`);
  function addChunk(session, event) {
    if (!['microphone', 'remote'].includes(event.source) || !Number.isSafeInteger(event.index) || event.index < 0 ||
        !Number.isFinite(event.startMs) || !Number.isFinite(event.endMs) || event.startMs < 0 || event.endMs <= event.startMs ||
        typeof event.path !== 'string' || !isAbsolute(event.path)) throw new Error('Invalid recorded audio chunk.');
    const id = `${event.source}-${event.index}`;
    if (session.chunks.some(chunk => chunk.id === id)) return false;
    const path = realpathSync(event.path), base = realpathSync(audioDirectory(session.id));
    const child = relative(base, path), imported = event.imported === true && session.imported;
    if (!child || child.startsWith('..') || isAbsolute(child) || !(imported ? importedAudio.test(path) : path.endsWith('.wav')) || !statSync(path).isFile()) throw new Error('Recorded audio is outside this meeting.');
    // An uploaded file is read in windows of one file; the worker ends each at a pause and reports its real length.
    const chunk = { id, source: event.source, index: event.index, path, startMs: event.startMs, endMs: event.endMs, status: 'pending', ...(imported ? { imported: true } : {}) };
    if (existsSync(chunkPath(session.id, chunk))) chunk.status = 'done';
    session.chunks.push(chunk);
    session.chunks.sort((a, b) => a.startMs - b.startMs || a.id.localeCompare(b.id));
    save(session);
    return true;
  }
  function recover(session) {
    const audio = audioDirectory(session.id);
    if (!existsSync(audio) || session.audioRetained === false) return;
    const journal = join(audio, 'manifest.jsonl');
    const candidates = [], recoveredParts = [];
    if (existsSync(journal)) {
      for (const line of readFileSync(journal, 'utf8').split('\n')) if (line.trim()) {
        try { const event = JSON.parse(line); if (event.type === 'chunk') candidates.push(event); }
        catch { /* A terminated process can leave only the last journal line incomplete. WAV discovery below recovers it. */ }
      }
    }
    for (const name of readdirSync(audio)) {
      if (name.endsWith('.wav.part.json')) {
        try {
          const metadata = read(join(audio, name)), path = join(audio, name.slice(0, -5));
          if (metadata.sessionId !== session.id || !['microphone', 'remote'].includes(metadata.source) || !Number.isSafeInteger(metadata.index) || metadata.index < 0 || !Number.isFinite(metadata.startMs) || metadata.startMs < 0 || !existsSync(path)) continue;
          if (statSync(path).size > 64 * 1024 * 1024) throw new Error('Partial meeting chunk exceeds the recovery limit.');
          const bytes = readFileSync(path), align = metadata.channels * 2;
          if (bytes.length < 44 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE' || bytes.toString('ascii', 36, 40) !== 'data' || bytes.readUInt16LE(20) !== 1 || bytes.readUInt16LE(34) !== 16 || ![1, 2].includes(metadata.channels) || bytes.readUInt16LE(22) !== metadata.channels || !Number.isInteger(metadata.sampleRate) || metadata.sampleRate < 8000 || metadata.sampleRate > 192000 || bytes.readUInt32LE(24) !== metadata.sampleRate) throw new Error('Partial audio has an unsupported WAV header.');
          const length = Math.floor((bytes.length - 44) / align) * align;
          if (!length) continue;
          const endMs = metadata.startMs + length / align / metadata.sampleRate * 1000;
          const recoveredPath = join(audio, `${metadata.source}-${metadata.index}-${Math.round(metadata.startMs * 1000)}-${Math.round(endMs * 1000)}.wav`);
          if (!existsSync(recoveredPath)) {
            bytes.writeUInt32LE(length + 36, 4); bytes.writeUInt32LE(length, 40);
            const temporary = `${recoveredPath}.recovery`, handle = openSync(temporary, 'w', 0o600);
            try { writeFileSync(handle, bytes.subarray(0, length + 44)); fsyncSync(handle); } finally { closeSync(handle); }
            renameSync(temporary, recoveredPath);
          }
          candidates.push({ ...metadata, path: recoveredPath, endMs });
          recoveredParts.push({ id: `${metadata.source}-${metadata.index}`, path, sidecar: join(audio, name), recoveredPath });
        } catch (error) { session.errors ||= []; if (!session.errors.includes(error.message)) session.errors.push(error.message); }
      }
      const match = /^(microphone|remote)-(\d+)-(\d+)-(\d+)\.wav$/.exec(name);
      if (match) candidates.push({ source: match[1], index: Number(match[2]), startMs: Number(match[3]) / 1000, endMs: Number(match[4]) / 1000, path: join(audio, name) });
    }
    for (const chunk of candidates) {
      try { addChunk(session, chunk); }
      catch (error) { session.errors ||= []; if (!session.errors.includes(error.message)) session.errors.push(error.message); }
    }
    // The replacement WAV and its session index are durable before removing the incomplete copy.
    for (const part of recoveredParts) if (session.chunks.some(chunk => chunk.id === part.id && chunk.path === realpathSync(part.recoveredPath))) {
      try { unlinkSync(part.path); unlinkSync(part.sidecar); }
      catch (error) { if (error.code !== 'ENOENT') { session.errors ||= []; session.errors.push(error.message); } }
    }
    for (const chunk of session.chunks) {
      if (existsSync(chunkPath(session.id, chunk)) && !chunk.again) chunk.status = 'done';
      else if (chunk.status === 'processing') chunk.status = 'pending';
    }
    save(session);
  }
  // The parts of the meeting read last. The live view and the note ask for all of them again after every new one.
  const cache = new Map();
  let cachedSession;
  function completeChunk(session, chunk, result) {
    if (session.deleted) return;
    if (chunk.imported && Number.isFinite(result.duration) && result.duration > 0) chunk.endMs = chunk.startMs + Math.round(result.duration * 1000);
    const duration = chunk.endMs - chunk.startMs;
    const source = Array.isArray(result.segments) ? result.segments : [];
    const segments = source.filter(segment => typeof segment.text === 'string' && segment.text.trim() && Number.isFinite(segment.start) && Number.isFinite(segment.end) && segment.end > segment.start).map((segment, index) => ({
      id: `${chunk.id}-${index}`, source: chunk.source,
      startMs: chunk.startMs + Math.max(0, Math.min(duration, segment.start * 1000)),
      endMs: chunk.startMs + Math.max(0, Math.min(duration, segment.end * 1000)),
      text: segment.text.trim(), language: segment.language || result.language || 'auto',
    })).filter(segment => segment.endMs > segment.startMs);
    if (!segments.length && typeof result.rawText === 'string' && result.rawText.trim()) segments.push({ id: `${chunk.id}-0`, source: chunk.source, startMs: chunk.startMs, endMs: chunk.endMs, text: result.rawText.trim(), language: result.language || 'auto' });
    writeRecord(chunkPath(session.id, chunk), { ...chunk, status: 'done', segments });
    if (cachedSession === session.id) cache.set(chunk.id, { segments });
    chunk.status = 'done'; delete chunk.error; delete chunk.again;
    // Kept with the chunk so the totals stay right when a part is recognized again.
    chunk.heard = result.heard || {}; chunk.spoken = {};
    for (const segment of segments) if (segment.language !== 'auto') chunk.spoken[segment.language] = Math.round((chunk.spoken[segment.language] || 0) + segment.endMs - segment.startMs);
    const spoken = Object.entries(total(session, 'spoken')).sort((a, b) => b[1] - a[1]), all = spoken.reduce((sum, [, ms]) => sum + ms, 0);
    session.spoken = spoken.map(([language, ms]) => ({ language, share: Math.round(ms / all * 1000) / 1000 }));
    save(session);
  }
  function total(session, field) {
    const sum = {};
    for (const chunk of session.chunks) if (!chunk.again) for (const [language, amount] of Object.entries(chunk[field] || {})) sum[language] = (sum[language] || 0) + amount;
    return sum;
  }
  function transcript(session) {
    if (cachedSession !== session.id) { cache.clear(); cachedSession = session.id; }
    const parts = new Map();
    for (const chunk of session.chunks) if (chunk.status === 'done' || chunk.again) {
      const record = cache.get(chunk.id) || read(chunkPath(session.id, chunk), { segments: [] });
      cache.set(chunk.id, record);
      // Windows 0.3.27 to 0.4.0 recognized four short parts once more together; the last one holds the better text.
      for (const id of record.replaces || []) parts.delete(id);
      parts.set(chunk.id, record.segments);
    }
    const segments = [...parts.values()].flat().sort((a, b) => a.startMs - b.startMs || a.id.localeCompare(b.id));
    // Older meetings lack this field; their summaries cite every single fragment.
    const conversation = labelSpeakers(withoutNotices(segments, session.notices), session);
    return session.readable ? readableTranscript(conversation) : conversation;
  }
  const translationPath = (id, language) => join(folder(id), 'translations', `${language}.json`);
  return { root, errors, folder, audioDirectory, sessions, get, save, addChunk, recover, completeChunk, transcript, heard: session => total(session, 'heard'),
    readSettings: () => read(join(root, 'settings.json'), {}),
    saveSettings: value => writeRecord(join(root, 'settings.json'), value),
    readGenerated: id => read(join(folder(id), 'generated-note.json'), null),
    saveGenerated: (id, value) => removed.has(id) || writeRecord(join(folder(id), 'generated-note.json'), value),
    /** { language, segments: { id: { source, text } } }: a part whose source text changed is translated again. */
    readTranslation: (id, language) => read(translationPath(id, language), { language, segments: {} }),
    saveTranslation: (session, language, value) => { if (!session.deleted) writeRecord(translationPath(session.id, language), value); },
    removeTranslations: id => rmSync(join(folder(id), 'translations'), { recursive: true, force: true }),
    removeAudio: id => rmSync(audioDirectory(id), { recursive: true, force: true }),
    remove: session => { session.deleted = true; removed.add(session.id); sessions.delete(session.id); rmSync(folder(session.id), { recursive: true, force: true }); },
    saveSummary: (id, value) => writeRecord(join(folder(id), 'summary.json'), value),
    readSummary: id => renderSpeakerReferences(read(join(folder(id), 'summary.json'), null), sessions.get(id)),
  };
}
