import { isOffline } from './link/errors';
import type { Context } from './sync/context';
import type { CoreActions } from './types';

type Part = { name: string; mime: string; size: number; etag: string; offset: number; nextOffset: number };
const LARGEST = 25 * 1024 * 1024;

export function createAssets({ platform: { files, sha256 }, link, resolve }: Context): Pick<CoreActions, 'assetFile' | 'uploadAsset'> {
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
      const known = running.get(url) ?? download(noteId, url).finally(() => running.delete(url));
      running.set(url, known);
      return known;
    },
    async uploadAsset({ uri, name, mime }) {
      const size = files.size(uri);
      if (size > LARGEST) throw new Error('Files can be at most 25 MB.');
      try {
        const { value } = await link.call<{ name: string; url: string; mime: string; size: number }>('notes.upload', { name, mime }, { payload: await files.read(uri, 0, size), timeout: 60_000 });
        // The page that will show it may not be saved yet, and the computer only gives files that a page uses.
        await files.copy(uri, await place(value.url));
        return value;
      } catch (error) { throw isOffline(error) ? new Error('Files are added through your computer, and it is not reachable right now.') : error; }
    },
  };
}
