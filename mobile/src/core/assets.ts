import { isOffline } from './link/errors';
import type { Context } from './sync/context';
import type { CoreActions } from './types';

type Part = { name: string; mime: string; size: number; etag: string; offset: number; nextOffset: number };
const LARGEST = 25 * 1024 * 1024;

type Pending = { file: string; name: string; mime: string; uploaded?: string };
const prefix = 'localflow-asset://pending/';
export function createAssets({ platform: { files, sha256 }, link, resolve, values, newId }: Context): Pick<CoreActions, 'assetFile' | 'uploadAsset'> {
  const running = new Map<string, Promise<string>>();
  const place = async (url: string): Promise<string> => files.path(`${(await sha256(url)).slice(0, 40)}${/\.[a-z0-9]{1,8}$/i.exec(url.split(/[?#]/)[0])?.[0] ?? ''}`, false);
  async function download(noteId: string, url: string): Promise<string> {
    const target = await place(url), part = `${target}.part`;
    if (files.exists(target)) return target;
    files.remove(part);
    try {
      for (let offset = 0, etag: string | undefined, size = 1; offset < size;) {
        const { value, data } = await link.call<Part>('notes.asset', { noteId: resolve(noteId), url, offset, etag }, { timeout: 60_000 });
        await files.append(part, data); ({ etag, size } = value); offset = value.nextOffset;
      }
    } catch (error) { files.remove(part); throw isOffline(error) ? new Error('This file is not on the phone yet. It opens when your computer is reachable.') : error; }
    await files.move(part, target);
    return target;
  }
  return {
    async assetFile(noteId, url) {
      if (!url.startsWith('localflow-asset:')) return url;
      if (url.startsWith(prefix)) {
        const entry = values.get<Pending | null>(url, null);
        if (!entry) throw new Error('This file is no longer on the phone.');
        if (!entry.uploaded) return files.path(entry.file, true);
        url = entry.uploaded;
      }
      const known = running.get(url) ?? download(noteId, url).finally(() => running.delete(url));
      running.set(url, known);
      return known;
    },
    async uploadAsset({ uri, name, mime, defer }) {
      const size = files.size(uri);
      if (!size) throw new Error('This file is empty or could not be read.');
      if (size > LARGEST) throw new Error('Files can be at most 25 MB.');
      if (defer) {
        // Store relative names: iOS can move the app container between launches.
        const file = newId('share') + (/\.[a-z0-9]{1,8}$/i.exec(name)?.[0] ?? ''), url = prefix + file;
        await files.copy(uri, files.path(file, true));
        values.set(url, { file, name, mime });
        return { name, mime, url, size, discard() {
          files.remove(files.path(file, true));
          values.set(url, null);
        } };
      }
      try {
        const { value } = await link.call<{ name: string; url: string; mime: string; size: number }>('notes.upload', { name, mime }, { payload: await files.read(uri, 0, size), timeout: 60_000 });
        // The page that will show it may not be saved yet, and the computer only gives files that a page uses.
        await files.copy(uri, await place(value.url));
        return value;
      } catch (error) { throw isOffline(error) ? new Error('Files are added through your computer, and it is not reachable right now.') : error; }
    },
  };
}

// One copy per attachment even if the editor has saved both Markdown and JSON,
// or saves the old local address again while a previous version is in flight.
export async function sendAttachments(ctx: Context, value: unknown): Promise<unknown> {
  let serialized = JSON.stringify(value);
  if (!serialized.includes(prefix)) return value;
  const { values, platform: { files } } = ctx;
  const { uploadAsset } = createAssets(ctx);
  for (const url of new Set(serialized.match(/localflow-asset:\/\/pending\/share-[\w-]+(?:\.[a-z0-9]{1,8})?/gi))) {
    const pending = values.get<Pending | null>(url, null);
    if (!pending) continue;
    if (!pending.uploaded) {
      const { file, name, mime } = pending, uri = files.path(file, true);
      pending.uploaded = (await uploadAsset({ uri, name, mime })).url;
      values.set(url, pending);
      files.remove(uri);
    }
    serialized = serialized.replaceAll(url, () => pending.uploaded!);
  }
  return JSON.parse(serialized);
}
