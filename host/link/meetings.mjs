import { createHash } from 'node:crypto';
import { appendFile, mkdir, readdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { linkError } from './errors.mjs';

const invalid = () => linkError('invalid', 'Send a meeting recording in parts of at most 4 MB.');
const formats = new Set(['aac', 'caf', 'm4a', '3gp', 'wav', 'mp4']);
const size = async path => (await stat(path).catch(error => { if (error.code !== 'ENOENT') throw error; }))?.size ?? 0;

// One durable byte stream per paired device and recording. A reply always names the
// next byte wanted, including after a dropped response or a partial disk write.
export function createMeetingUpload(directory, getMeetings) {
  const root = join(directory, 'link', 'meetings'), turns = new Map();
  const keyFor = value => createHash('sha256').update(value).digest('hex');
  async function send({ format, offset, total, startedAt, pageId, title, retry }, { payload, signal }, folder, key) {
    if (!formats.has(format) || !Number.isSafeInteger(total) || total < 64 || total > 1024 ** 3 ||
        !Number.isSafeInteger(offset) || offset < 0 || payload.length > 4194304 || offset + payload.length > total ||
        !Number.isSafeInteger(startedAt) || startedAt <= 0 || (retry !== undefined && (!Number.isSafeInteger(retry) || retry < 0))) throw invalid();
    const service = await getMeetings(), path = join(folder, key + '.' + format);
    signal.throwIfAborted();
    const known = await service.phoneStatus(key, retry);
    if (known) return known;
    let received = await size(path);
    if (!received && payload.length && offset === 0) {
      await mkdir(folder, { recursive: true, mode: 0o700 });
      const names = await readdir(folder);
      for (const name of names) {
        const file = join(folder, name);
        if ((await stat(file)).mtimeMs < Date.now() - 7 * 86400000) await rm(file, { force: true });
      }
      if ((await readdir(folder)).length >= 8) throw linkError('busy', 'Finish the earlier meeting uploads first.');
    }
    if (received === offset && payload.length) {
      signal.throwIfAborted();
      await appendFile(path, payload, { mode: 0o600, flush: true });
      received += payload.length;
    }
    if (received !== total) return { state: 'sending', received };
    signal.throwIfAborted();
    await service.phoneImport(path, { key, startedAt, pageId, title, retry });
    await rm(path, { force: true }).catch(() => {});
    return service.phoneStatus(key);
  }

  return {
    upload(args, call) {
      if (!getMeetings) throw linkError('unknown', 'Update LocalFlow on your computer to record meetings.');
      if (typeof args.requestId !== 'string' || !/^meeting-[\w-]{8,80}$/.test(args.requestId)) throw invalid();
      const device = keyFor(call.device.id), key = keyFor(device + args.requestId);
      const result = (turns.get(device) ?? Promise.resolve()).then(() => send(args, call, join(root, device), key));
      const turn = result.catch(() => {}).finally(() => { if (turns.get(device) === turn) turns.delete(device); });
      turns.set(device, turn);
      return result;
    },
    forget(id) {
      const device = keyFor(id);
      void (turns.get(device) ?? Promise.resolve()).then(() => rm(join(root, device), { recursive: true, force: true })).catch(() => {});
    },
  };
}
