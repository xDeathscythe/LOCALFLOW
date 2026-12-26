import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { appendFile, mkdir, rm, truncate, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { linkError } from './errors.mjs';

const WAIT = 20_000, KEEP = 10 * 60_000, CHUNK = 4 * 1024 * 1024, LARGEST = 1024 ** 3, STALE = 60 * 60_000;
const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
const identity = value => { if (typeof value !== 'string' || !/^[\w-]{8,100}$/.test(value)) throw linkError('invalid', 'An identifier of 8–100 letters and digits is required.'); return value; };
const gone = () => linkError('gone', 'The computer no longer has this recording. Send it again.');
const cancelled = () => linkError('cancelled', 'The transcription was cancelled.');
// The decoder reads the file's own header, so names and types from a request never reach the disk.
const isSound = mime => typeof mime === 'string' && mime.length <= 200 && /^(audio|video)\/[\w.+-]+|^application\/ogg/i.test(mime);

export function createTranscriber({ directory, transcription }) {
  const folder = join(directory, 'runtime', 'temp', 'phone'), jobs = new Map(), uploads = new Map();
  const clear = () => { try { rmSync(folder, { recursive: true, force: true }); } catch { /* The worker may still hold a file; the next start clears it. */ } };
  const remove = file => rm(file, { force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {}); // Leftovers go with clear() at the next start.
  const newFile = async () => { await mkdir(folder, { recursive: true, mode: 0o700 }); return join(folder, randomUUID()); };
  const forgetUpload = (key, entry) => { uploads.delete(key); void entry.writing.then(() => entry.file && remove(entry.file)); };
  const sweep = setInterval(() => { for (const [key, entry] of uploads) if (entry.at < Date.now() - STALE) forgetUpload(key, entry); }, KEEP); sweep.unref();
  let turn = Promise.resolve();
  clear();

  // One phone recording is in the worker at a time, and the computer's own dictation always goes first:
  // a running recording steps aside and starts again afterwards.
  async function run(job, file, options) {
    for (;;) {
      while (!job.stopped && transcription.isBusy('dictation')) await delay(100);
      if (job.stopped) throw cancelled();
      let yielded = false;
      job.worker = `phone:${randomUUID()}`;
      const watch = setInterval(() => { if (!yielded && transcription.isBusy('dictation')) { yielded = true; transcription.cancel(job.worker); } }, 100);
      try { return await transcription.send('transcribe', { path: file, options }, job.worker, { owner: 'phone' }); }
      catch (error) { if (!yielded || job.stopped) throw error; }
      finally { clearInterval(watch); }
    }
  }
  async function process(key, job, payload, upload, options) {
    let file = upload?.file;
    try {
      if (upload) await upload.writing; else await writeFile(file = await newFile(), payload, { mode: 0o600 });
      const mine = turn.then(() => run(job, file, options)); turn = mine.catch(() => {});
      const result = await Promise.race([mine, job.stop]);
      job.result = { text: result.polishedText || result.rawText, rawText: result.rawText, language: result.language, duration: result.duration, segments: result.segments };
    } catch (error) {
      // The words are never lost because their cleanup failed.
      if (job.partial && !job.stopped) job.result = { text: job.partial.rawText, ...job.partial };
      else job.error = error.link ? error : linkError('failed', error.syscall || (file && error.message.includes(basename(file))) ? 'The computer could not read this recording.' : error.message);
    }
    setTimeout(() => { if (jobs.get(key) === job) jobs.delete(key); }, KEEP).unref();
    if (file) void remove(file);
  }
  function stop(job) {
    if (job.result || job.error || job.stopped) return false;
    job.stopped = true; job.reject(cancelled()); if (job.worker) transcription.cancel(job.worker);
    return true;
  }
  async function wait(job, signal) {
    let timer, done;
    await Promise.race([job.done, new Promise(resolve => { done = resolve; timer = setTimeout(done, WAIT); signal.addEventListener('abort', done, { once: true }); })]);
    clearTimeout(timer); signal.removeEventListener('abort', done);
    if (job.error) throw job.error;
    return job.result ? { done: true, result: job.result } : { done: false };
  }
  const keyOf = (device, id) => `${device.id}:${identity(id)}`;

  return {
    start({ requestId, mime, language, cleanup = 'none', uploadId }, { device, payload, signal }) {
      const key = keyOf(device, requestId), known = jobs.get(key);
      if (known && !known.error) return wait(known, signal);
      if (!isSound(mime)) throw linkError('invalid', 'This is not an audio recording.');
      if (language !== undefined && (typeof language !== 'string' || !/^(auto|sr-en|[a-z]{2,3})$/.test(language))) throw linkError('invalid', 'This language is not supported.');
      if (!['none', 'light', 'medium', 'high'].includes(cleanup)) throw linkError('invalid', 'Choose none, light, medium or high cleanup.');
      const upload = uploadId === undefined ? undefined : uploads.get(keyOf(device, uploadId));
      if (uploadId === undefined ? !payload.length : !upload?.received) throw gone();
      if ([...jobs.values()].filter(job => job.device === device && !job.result && !job.error).length >= 64) throw linkError('failed', 'The computer is still working on earlier recordings.');
      if (upload) uploads.delete(keyOf(device, uploadId));
      const { promise, reject } = Promise.withResolvers(); promise.catch(() => {});
      const job = { device, stop: promise, reject }; jobs.set(key, job);
      job.done = process(key, job, payload, upload, { language, cleanup: cleanup !== 'none', cleanupLevel: cleanup });
      return wait(job, signal);
    },
    wait({ requestId }, { device, signal }) { const job = jobs.get(keyOf(device, requestId)); if (!job) throw gone(); return wait(job, signal); },
    cancel({ requestId }, { device }) { const job = jobs.get(keyOf(device, requestId)); return { cancelled: Boolean(job) && stop(job) }; },
    async upload({ uploadId, offset }, { device, payload }) {
      const key = keyOf(device, uploadId);
      if (!Number.isSafeInteger(offset) || offset < 0 || payload.length > CHUNK) throw linkError('invalid', 'Send parts of at most 4 MB from the next offset.');
      let entry = uploads.get(key);
      if (!entry) {
        if (offset) return { received: 0 };
        if ([...uploads.values()].filter(entry => entry.device === device).length >= 8) throw linkError('failed', 'Finish the earlier uploads first.');
        entry = { device, received: 0, at: Date.now(), writing: newFile().then(file => { entry.file = file; }) }; uploads.set(key, entry);
      }
      const part = entry.writing.then(async () => {
        if (offset !== entry.received) return;
        if (entry.received + payload.length > LARGEST) throw linkError('invalid', 'Recordings can be at most 1 GB.');
        try { await appendFile(entry.file, payload, { mode: 0o600 }); }
        catch (error) { await truncate(entry.file, entry.received).catch(() => {}); throw error; }
        entry.received += payload.length; entry.at = Date.now();
      });
      entry.writing = part.catch(() => {}); await part;
      return { received: entry.received };
    },
    // The raw words arrive before their cleanup.
    progress({ id, type, data }) { if (type === 'partial-result') for (const job of jobs.values()) if (job.worker === id) job.partial = { rawText: data.rawText, language: data.language, duration: data.duration, segments: data.segments }; },
    forget(id) {
      for (const [key, job] of jobs) if (job.device.id === id) { stop(job); jobs.delete(key); }
      for (const [key, entry] of uploads) if (entry.device.id === id) forgetUpload(key, entry);
    },
    close() { clearInterval(sweep); for (const job of jobs.values()) stop(job); jobs.clear(); uploads.clear(); clear(); },
  };
}
