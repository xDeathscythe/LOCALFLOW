import { DatabaseSync } from 'node:sqlite';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

// Finished transcripts, kept on this computer until the user removes them. Recordings made by LocalFlow
// move from the temporary folder into history/audio; imported files stay where they are.
export const AUDIO_DAYS = [0, 7, 30, 90, -1]; // 0 keeps no recording, -1 keeps all
const DEFAULTS = { enabled: true, audioDays: 30 };
const fold = text => String(text || '').normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase();
const mimes = { '.webm': 'audio/webm', '.wav': 'audio/wav', '.mp4': 'audio/mp4', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.aac': 'audio/aac' };
const recordingName = /^recording-\d+-\d+\.\w+$/;

export function createHistoryStore(directory, { temporary = join(directory, 'runtime', 'temp'), now = Date.now } = {}) {
  const root = join(directory, 'history'), audio = join(root, 'audio');
  mkdirSync(audio, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(root, 'history.sqlite'));
  db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS transcripts(id TEXT PRIMARY KEY,name TEXT NOT NULL,kind TEXT NOT NULL,created INTEGER NOT NULL,path TEXT,owned INTEGER NOT NULL DEFAULT 0,duration REAL,language TEXT,model TEXT,search TEXT NOT NULL,result TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS transcripts_created ON transcripts(created DESC);`);
  const settings = () => ({ ...DEFAULTS, ...Object.fromEntries(db.prepare('SELECT key,value FROM settings').all().map(row => [row.key, JSON.parse(row.value)])) });
  const drop = file => { try { rmSync(file, { force: true }); } catch { /* A file in use is removed by the next cleanup. */ } };
  const isTemporary = file => resolve(dirname(file)) === resolve(temporary) && recordingName.test(basename(file));
  const isOwned = file => resolve(dirname(file)) === resolve(audio);
  let unlisted = ''; // the last recording made while history is off: kept only until the next one
  const summary = row => ({ id: row.id, name: row.name, kind: row.kind, createdAt: row.created, duration: row.duration || 0, language: row.language || undefined, model: row.model || undefined, path: row.path || '', recording: Boolean(row.owned), available: Boolean(row.path && existsSync(row.path)), size: row.path && existsSync(row.path) ? statSync(row.path).size : 0, text: JSON.parse(row.result).text.slice(0, 400) });
  const find = id => { const row = db.prepare('SELECT * FROM transcripts WHERE id=?').get(String(id)); if (!row) throw new Error('This transcript is no longer in History.'); return row; };
  const removeAudio = row => { if (row.owned && row.path && isOwned(row.path)) drop(row.path); };
  function cleanup() {
    const { audioDays } = settings();
    if (audioDays < 0) return;
    const before = now() - audioDays * 86_400_000;
    for (const row of db.prepare('SELECT id,path,owned FROM transcripts WHERE owned=1 AND path IS NOT NULL AND created<?').all(before)) { removeAudio(row); db.prepare('UPDATE transcripts SET path=NULL WHERE id=?').run(row.id); }
  }
  const leftovers = () => (existsSync(temporary) ? readdirSync(temporary) : []).filter(name => recordingName.test(name)).map(name => join(temporary, name)).filter(file => file !== unlisted);
  const bytes = files => files.reduce((sum, file) => { try { return sum + statSync(file).size; } catch { return sum; } }, 0);

  function add({ id = randomUUID(), name, kind = 'recording', path, result, model }) {
    const { enabled, audioDays } = settings(), temporaryFile = Boolean(path && isTemporary(path));
    if (unlisted && unlisted !== path) { drop(unlisted); unlisted = ''; }
    if (!enabled) { if (temporaryFile) unlisted = path; return { id: null, path }; }
    let file = path || null, owned = temporaryFile || Boolean(path && isOwned(path));
    const previous = db.prepare('SELECT * FROM transcripts WHERE path=? AND owned=1').get(path || '');
    if (previous) id = previous.id; // transcribed again: the same recording keeps one entry
    else if (temporaryFile) {
      if (audioDays === 0) { unlisted = path; file = null; }
      else {
        file = join(audio, `${id}${extname(path)}`);
        try { renameSync(path, file); } catch { copyFileSync(path, file); drop(path); }
      }
    }
    const text = result.polishedText || result.rawText || '';
    db.prepare('INSERT OR REPLACE INTO transcripts VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(id, String(previous?.name || name || 'Recording').slice(0, 300), previous?.kind || kind, previous?.created || now(), file, owned ? 1 : 0, result.duration ?? null, result.language ?? null, model ?? null,
      fold([previous?.name || name, result.rawText, result.polishedText].join('\n')), JSON.stringify({ text, rawText: result.rawText || '', polishedText: result.polishedText || '', segments: result.segments || [] }));
    cleanup();
    // Without kept audio the file stays available for "Retry" until the next recording.
    return { id, path: file || path };
  }
  const methods = {
    settings,
    configure(patch) {
      const next = { ...settings(), ...patch };
      if (typeof next.enabled !== 'boolean' || !AUDIO_DAYS.includes(next.audioDays)) throw new Error('Invalid history settings.');
      for (const key of ['enabled', 'audioDays']) db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run(key, JSON.stringify(next[key]));
      cleanup(); return next;
    },
    list({ search = '', limit = 50, before, audioOnly = false } = {}) {
      const words = fold(search).split(/\s+/).filter(Boolean).slice(0, 12), where = words.map(() => "instr(search,?)>0"), values = [...words];
      if (Number.isFinite(before)) { where.push('created<?'); values.push(before); }
      if (audioOnly) where.push('path IS NOT NULL');
      const size = Math.min(200, Math.max(1, Number(limit) || 50)), condition = where.length ? ` WHERE ${where.join(' AND ')}` : '';
      const rows = db.prepare(`SELECT * FROM transcripts${condition} ORDER BY created DESC,rowid DESC LIMIT ?`).all(...values, size + 1);
      return { items: rows.slice(0, size).map(summary), more: rows.length > size, total: db.prepare('SELECT COUNT(*) AS n FROM transcripts').get().n };
    },
    read({ id }) { const row = find(id), { rawText, polishedText, segments } = JSON.parse(row.result); return { ...summary(row), result: { rawText, polishedText, segments, language: row.language || undefined, duration: row.duration ?? undefined } }; },
    rename({ id, name }) {
      if (typeof name !== 'string' || !name.trim() || name.length > 300) throw new Error('Enter a name of 1–300 characters.');
      const row = find(id), result = JSON.parse(row.result);
      db.prepare('UPDATE transcripts SET name=?,search=? WHERE id=?').run(name.trim(), fold([name, result.rawText, result.polishedText].join('\n')), row.id); return summary(find(id));
    },
    remove({ id }) { const row = find(id); removeAudio(row); db.prepare('DELETE FROM transcripts WHERE id=?').run(row.id); return true; },
    removeAudio({ id }) { const row = find(id); if (!row.owned) throw new Error('Imported files stay where they are. Remove them in your file manager.'); removeAudio(row); db.prepare('UPDATE transcripts SET path=NULL WHERE id=?').run(row.id); return summary(find(id)); },
    clear() { for (const row of db.prepare('SELECT path,owned FROM transcripts WHERE owned=1').all()) removeAudio(row); db.exec('DELETE FROM transcripts'); db.exec('VACUUM'); return true; },
    audio({ id }) {
      const row = find(id);
      if (!row.path || !existsSync(row.path)) throw new Error('The audio file is no longer on this computer.');
      if (statSync(row.path).size > 60_000_000) throw new Error('This file is too large to play here. Open its folder instead.');
      return { mime: mimes[extname(row.path).toLowerCase()] || 'application/octet-stream', data: readFileSync(row.path).toString('base64') };
    },
    path: ({ id }) => { const row = find(id); if (!row.path || !existsSync(row.path)) throw new Error('The audio file is no longer on this computer.'); return row.path; },
    storage: () => { const kept = readdirSync(audio).map(name => join(audio, name)), old = leftovers(); return { folder: root, recordings: kept.length, bytes: bytes(kept), leftovers: old.length, leftoverBytes: bytes(old) }; },
    // Recordings from before History existed stay in the temporary folder until the user removes them here.
    removeLeftovers: () => { leftovers().forEach(drop); return methods.storage(); },
  };
  cleanup();
  return { add, call: (method, value) => { if (!Object.hasOwn(methods, method)) throw new Error('Unknown history operation.'); return methods[method](value ?? {}); }, close: () => { if (unlisted) drop(unlisted); db.close(); } };
}
