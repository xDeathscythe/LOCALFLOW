// ZIP files without a package: the reader lists the central directory and unpacks one entry at a time,
// the writer streams entries to a file and removes it again when writing fails.
import { closeSync, createReadStream, createWriteStream, fstatSync, mkdirSync, openSync, readSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { crc32, createInflateRaw, deflateRawSync, inflateRawSync } from 'node:zlib';

const LIMIT = 20_000_000_000, ENTRIES = 200_000;
const utf8 = new TextDecoder('utf-8', { fatal: true }), latin = new TextDecoder('windows-1252');
const decodeName = bytes => { try { return utf8.decode(bytes); } catch { return latin.decode(bytes); } };

/** `source` is a file path or a Buffer (a ZIP inside a ZIP). Names use "/" and never leave the archive. */
export function openZip(source) {
  const buffer = Buffer.isBuffer(source) ? source : null, file = buffer ? null : openSync(source, 'r');
  const size = buffer ? buffer.length : fstatSync(file).size;
  const read = (position, length) => {
    if (position < 0 || length < 0 || position + length > size) throw new Error('This ZIP file is damaged or incomplete.');
    if (buffer) return buffer.subarray(position, position + length);
    const target = Buffer.allocUnsafe(length); let done = 0;
    while (done < length) { const count = readSync(file, target, done, length - done, position + done); if (!count) throw new Error('This ZIP file is damaged or incomplete.'); done += count; }
    return target;
  };
  const close = () => { if (file !== null) closeSync(file); };
  try {
    const tail = read(Math.max(0, size - 65_557), Math.min(size, 65_557)), end = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
    if (end < 0) throw new Error('This is not a ZIP file.');
    let count = tail.readUInt16LE(end + 10), length = tail.readUInt32LE(end + 12), start = tail.readUInt32LE(end + 16);
    if (end >= 20 && tail.readUInt32LE(end - 20) === 0x07064b50) {
      const wide = read(Number(tail.readBigUInt64LE(end - 12)), 56);
      if (wide.readUInt32LE(0) !== 0x06064b50) throw new Error('This ZIP file is damaged or incomplete.');
      count = Number(wide.readBigUInt64LE(32)); length = Number(wide.readBigUInt64LE(40)); start = Number(wide.readBigUInt64LE(48));
    }
    if (count > ENTRIES) throw new Error('This ZIP file has too many entries.');
    const directory = read(start, length), entries = []; let at = 0, total = 0;
    for (let index = 0; index < count; index++) {
      if (directory.readUInt32LE(at) !== 0x02014b50) throw new Error('This ZIP file is damaged or incomplete.');
      const flags = directory.readUInt16LE(at + 8), method = directory.readUInt16LE(at + 10), crc = directory.readUInt32LE(at + 16);
      let compressed = directory.readUInt32LE(at + 20), plain = directory.readUInt32LE(at + 24), offset = directory.readUInt32LE(at + 42);
      const names = directory.readUInt16LE(at + 28), extra = directory.readUInt16LE(at + 30), comment = directory.readUInt16LE(at + 32), mode = directory.readUInt32LE(at + 38) >>> 16;
      let name = decodeName(directory.subarray(at + 46, at + 46 + names));
      for (let field = at + 46 + names, stop = field + extra; field + 4 <= stop;) {
        const id = directory.readUInt16LE(field), bytes = directory.readUInt16LE(field + 2); let value = field + 4;
        if (id === 1) {
          if (plain === 0xffffffff) { plain = Number(directory.readBigUInt64LE(value)); value += 8; }
          if (compressed === 0xffffffff) { compressed = Number(directory.readBigUInt64LE(value)); value += 8; }
          if (offset === 0xffffffff) offset = Number(directory.readBigUInt64LE(value));
        } else if (id === 0x7075 && bytes > 5) name = decodeName(directory.subarray(value + 5, value + bytes));
        field += 4 + bytes;
      }
      at += 46 + names + extra + comment; name = name.replace(/\\/g, '/').normalize('NFC'); total += plain;
      if (total > LIMIT) throw new Error('This ZIP file is too large to unpack.');
      const parts = name.split('/').filter(part => part && part !== '.');
      if (name.startsWith('/') || /^[a-z]:/i.test(name) || parts.includes('..') || name.includes('\0') || (mode & 0o170000) === 0o120000) throw new Error('This ZIP file contains an unsafe path.');
      if (flags & 1) throw new Error('This ZIP file is protected by a password. Unpack it first.');
      if (name.endsWith('/') || !parts.length) continue;
      entries.push({ name: parts.join('/'), size: plain, compressed, method, crc, offset });
    }
    const begin = entry => { const head = read(entry.offset, 30); if (head.readUInt32LE(0) !== 0x04034b50) throw new Error('This ZIP file is damaged or incomplete.'); return entry.offset + 30 + head.readUInt16LE(26) + head.readUInt16LE(28); };
    const check = entry => { if (![0, 8].includes(entry.method)) throw new Error(`This ZIP file uses an unsupported compression: ${entry.name}`); };
    return {
      entries, close,
      read(entry) {
        check(entry); if (entry.size > 1_000_000_000) throw new Error(`This file is too large to read at once: ${entry.name}`);
        const bytes = read(begin(entry), entry.compressed);
        const value = entry.method ? inflateRawSync(bytes, { maxOutputLength: Math.max(1, entry.size) }) : bytes;
        if (value.length !== entry.size || crc32(value) !== entry.crc) throw new Error(`A file in the ZIP is damaged: ${entry.name}`);
        return value;
      },
      async save(entry, target) {
        check(entry); mkdirSync(dirname(target), { recursive: true });
        if (buffer || entry.size < 32_000_000) { const { writeFile } = await import('node:fs/promises'); await writeFile(target, this.read(entry)); return; }
        const from = begin(entry), input = createReadStream(source, { start: from, end: from + entry.compressed - 1 });
        // The stated size is a promise of the archive: more bytes, or other ones, stop the copy and remove the file.
        let written = 0, sum = 0; const guard = new Transform({ transform(chunk, _, done) { written += chunk.length; sum = crc32(chunk, sum); done(written > entry.size ? new Error(`A file in the ZIP is damaged: ${entry.name}`) : null, chunk); }, flush(done) { done(written !== entry.size || sum !== entry.crc ? new Error(`A file in the ZIP is damaged: ${entry.name}`) : null); } });
        try { await pipeline(...(entry.method ? [input, createInflateRaw(), guard] : [input, guard]), createWriteStream(target)); } catch (error) { rmSync(target, { force: true }); throw error; }
      },
    };
  } catch (error) { close(); throw error; }
}

/** const zip = createZip(path); zip.add('folder/name.txt', bytes); await zip.addFile(name, path); await zip.close(); */
export function createZip(target) {
  mkdirSync(dirname(target), { recursive: true });
  const output = createWriteStream(target), entries = [], names = new Set(); let position = 0, failure;
  let waiting; const settle = error => { const current = waiting; waiting = null; if (error) current?.reject(error); else current?.resolve(); };
  output.on('error', error => { failure = error; settle(error); }); output.on('drain', () => settle());
  const write = bytes => { if (failure) throw failure; position += bytes.length; return output.write(bytes) ? undefined : new Promise((resolve, reject) => { waiting = { resolve, reject }; }); };
  const now = new Date(), time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1, date = (now.getFullYear() - 1980) << 9 | (now.getMonth() + 1) << 5 | now.getDate();
  const head = (name, method, crc, compressed, size) => {
    const value = Buffer.alloc(30); value.writeUInt32LE(0x04034b50, 0); value.writeUInt16LE(20, 4); value.writeUInt16LE(0x800, 6); value.writeUInt16LE(method, 8);
    value.writeUInt16LE(time, 10); value.writeUInt16LE(date, 12); value.writeUInt32LE(crc, 14); value.writeUInt32LE(compressed, 18); value.writeUInt32LE(size, 22); value.writeUInt16LE(name.length, 26);
    return Buffer.concat([value, name]);
  };
  const add = async (name, data) => {
    const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data); if (names.has(name)) throw new Error(`Two files have the same name: ${name}`); names.add(name);
    const packed = bytes.length > 200 && !/\.(png|jpe?g|gif|webp|avif|mp4|mov|webm|mp3|m4a|ogg|zip|docx|xlsx|pptx|woff2)$/i.test(name) ? deflateRawSync(bytes) : bytes;
    const method = packed.length < bytes.length ? 8 : 0, body = method ? packed : bytes, crc = crc32(bytes), label = Buffer.from(name);
    entries.push({ label, method, crc, compressed: body.length, size: bytes.length, offset: position });
    await write(head(label, method, crc, body.length, bytes.length)); await write(body);
  };
  return {
    add,
    async addFile(name, file) { const { readFile } = await import('node:fs/promises'); await add(name, await readFile(file)); },
    async close() {
      const start = position;
      for (const entry of entries) {
        const value = Buffer.alloc(46), wide = entry.offset >= 0xffffffff; value.writeUInt32LE(0x02014b50, 0); value.writeUInt16LE(wide ? 45 : 20, 4); value.writeUInt16LE(wide ? 45 : 20, 6); value.writeUInt16LE(0x800, 8); value.writeUInt16LE(entry.method, 10);
        value.writeUInt16LE(time, 12); value.writeUInt16LE(date, 14); value.writeUInt32LE(entry.crc, 16); value.writeUInt32LE(entry.compressed, 20); value.writeUInt32LE(entry.size, 24); value.writeUInt16LE(entry.label.length, 28);
        value.writeUInt16LE(wide ? 12 : 0, 30); value.writeUInt32LE(wide ? 0xffffffff : entry.offset, 42);
        const extra = Buffer.alloc(wide ? 12 : 0); if (wide) { extra.writeUInt16LE(1, 0); extra.writeUInt16LE(8, 2); extra.writeBigUInt64LE(BigInt(entry.offset), 4); }
        await write(Buffer.concat([value, entry.label, extra]));
      }
      const length = position - start, wide = start >= 0xffffffff || entries.length >= 0xffff;
      if (wide) {
        const at = position, value = Buffer.alloc(76); value.writeUInt32LE(0x06064b50, 0); value.writeBigUInt64LE(44n, 4); value.writeUInt16LE(45, 12); value.writeUInt16LE(45, 14); value.writeBigUInt64LE(BigInt(entries.length), 24); value.writeBigUInt64LE(BigInt(entries.length), 32);
        value.writeBigUInt64LE(BigInt(length), 40); value.writeBigUInt64LE(BigInt(start), 48); value.writeUInt32LE(0x07064b50, 56); value.writeBigUInt64LE(BigInt(at), 64); value.writeUInt32LE(1, 72); await write(value);
      }
      const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Math.min(entries.length, 0xffff), 8); end.writeUInt16LE(Math.min(entries.length, 0xffff), 10); end.writeUInt32LE(length, 12); end.writeUInt32LE(wide ? 0xffffffff : start, 16); await write(end);
      await new Promise((resolve, reject) => { output.once('error', reject); output.end(resolve); }); if (failure) throw failure;
      return { path: target, files: entries.length, bytes: position };
    },
    abort() { output.destroy(); rmSync(target, { force: true }); },
  };
}
