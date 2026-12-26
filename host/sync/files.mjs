// Files of pages (pictures, PDFs, videos) between computers: in parts, so that a broken connection goes on where it stopped.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { readAsset } from '../remote/assets.mjs';

const reserved = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
/** Where a file of the notes belongs, as address → path; the same rule the interface reads it with. */
export function assetTarget(root, url, platform = process.platform) {
  const parsed = new URL(url); if (parsed.protocol !== 'localflow-asset:' || !/^[a-f0-9]{32}$/.test(parsed.hostname)) throw new Error('Invalid file address.');
  const parts = decodeURIComponent(parsed.pathname).replace(/^[/\\]+/, '').split(platform === 'win32' ? /[/\\]/ : '/'); if (!parts.length || parts.some(part => !part || part === '.' || part === '..' || part.includes('\0'))) throw new Error('Invalid file address.');
  if (platform === 'win32' && parts.some(part => /[<>:"|?*\x01-\x1f]/.test(part) || /[. ]$/.test(part) || reserved.test(part))) throw new Error(`Windows cannot store a file with the name “${parts.at(-1)}”.`);
  const base = join(root, 'imports', parsed.hostname), file = resolve(base, ...parts); if (!file.startsWith(base + sep)) throw new Error('Invalid file address.'); return { file, id: parsed.hostname };
}
export function createFileStore({ directory }) {
  const root = join(directory, 'notes'), folder = join(root, 'imports', '.sync'), part = (url, etag) => join(folder, `${createHash('sha256').update(`${url}\0${etag}`).digest('hex').slice(0, 40)}.part`), busy = new Map();
  const one = (key, work) => { const run = (busy.get(key) || Promise.resolve()).then(work, work); busy.set(key, run.catch(() => {})); return run.finally(() => { if (busy.size > 200) busy.clear(); }); };
  async function finish(url, file) {
    const { file: target, id } = assetTarget(root, url), hash = createHash('sha256'); for await (const chunk of createReadStream(file)) hash.update(chunk); const digest = hash.digest('hex').slice(0, 32);
    await mkdir(dirname(target), { recursive: true }); await rename(file, target);
    // A folder this address was mapped to on another disk may be gone; the file counts from here on.
    const map = join(root, 'imports', 'locations.json'); try { const locations = JSON.parse(await readFile(map, 'utf8')); if (locations[id]) { try { await stat(locations[id]); } catch { delete locations[id]; await writeFile(`${map}.tmp`, JSON.stringify(locations)); await rename(`${map}.tmp`, map); } } } catch (error) { if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error; }
    return { done: true, verified: digest === id };
  }
  return {
    read: ({ url, offset, etag }) => readAsset({ directory, url, offset, etag }),
    /** How much of this version of a file is already here. */
    async have({ url, etag }) { try { return (await stat(part(url, etag))).size; } catch { return 0; } },
    write: ({ url, etag, size, offset, data }) => one(url, async () => {
      assetTarget(root, url); if (!Number.isSafeInteger(size) || size < 1 || size > 2_000_000_000 || typeof etag !== 'string' || !Number.isSafeInteger(offset)) throw new Error('Invalid file part.'); await mkdir(folder, { recursive: true }); const file = part(url, etag), bytes = Buffer.from(data, 'base64');
      let have = 0; try { have = (await stat(file)).size; } catch { /* The first part. */ } if (have > size) { await rm(file, { force: true }); have = 0; } if (offset !== have) return { offset: have, done: false }; const handle = await open(file, 'a'); try { await handle.write(bytes); await handle.sync(); } finally { await handle.close(); }
      const now = (await stat(file)).size; if (now > size) { await rm(file, { force: true }); throw new Error('A file arrived damaged. It is sent again.'); } return now === size ? { offset: now, ...await finish(url, file) } : { offset: now, done: false };
    }),
    /** Parts nobody finished within a month. */
    async tidy(age = 30 * 86_400_000) { let names = []; try { names = await readdir(folder); } catch { return; } for (const name of names) { const file = join(folder, name), info = await stat(file).catch(() => null); if (info && Date.now() - info.mtimeMs > age) await rm(file, { force: true }); } },
  };
}
