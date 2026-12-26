// HEIC and TIFF pictures become JPEG and PNG when they are added, so that every web view shows them.
// macOS converts with sips, Windows with its imaging component (WIC); TIFF also has a small decoder of its own here.
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { deflateSync, inflateSync } from 'node:zlib';

const kinds = { '.heic': 'jpeg', '.heif': 'jpeg', '.tif': 'png', '.tiff': 'png' };
export const needsConversion = name => Boolean(kinds[extname(name).toLowerCase()]);
const run = (file, args) => new Promise((resolve, reject) => execFile(file, args, { timeout: 60_000, windowsHide: true, maxBuffer: 1_000_000 }, error => error ? reject(error) : resolve()));
const WIC = `param([string]$In,[string]$Out,[string]$Kind)
$ErrorActionPreference='Stop'; Add-Type -AssemblyName PresentationCore
$source=[IO.File]::OpenRead($In); try { $decoder=[Windows.Media.Imaging.BitmapDecoder]::Create($source,[Windows.Media.Imaging.BitmapCreateOptions]::PreservePixelFormat,[Windows.Media.Imaging.BitmapCacheOption]::OnLoad) } finally { $source.Close() }
if ($Kind -eq 'jpeg') { $encoder=New-Object Windows.Media.Imaging.JpegBitmapEncoder; $encoder.QualityLevel=90 } else { $encoder=New-Object Windows.Media.Imaging.PngBitmapEncoder }
$encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($decoder.Frames[0])); $target=[IO.File]::Create($Out); try { $encoder.Save($target) } finally { $target.Close() }`;
/** The converter of the system: sips on macOS, WIC through Windows PowerShell on Windows. */
async function systemConvert(data, ext, kind, platform) {
  const folder = await mkdtemp(join(tmpdir(), 'localflow-picture-'));
  try {
    const input = join(folder, `in${ext}`), output = join(folder, kind === 'jpeg' ? 'out.jpg' : 'out.png'); await writeFile(input, data);
    if (platform === 'darwin') await run('/usr/bin/sips', ['-s', 'format', kind, ...(kind === 'jpeg' ? ['-s', 'formatOptions', '90'] : []), input, '--out', output]);
    else if (platform === 'win32') { const script = join(folder, 'convert.ps1'); await writeFile(script, WIC); await run(join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, input, output, kind]); }
    else throw new Error('No converter on this system.');
    const result = new Uint8Array(await readFile(output)); if (!result.length) throw new Error('The converter wrote nothing.'); return result;
  } finally { await rm(folder, { recursive: true, force: true }).catch(() => {}); }
}
/** The picture as a file every web view shows, or null when it already is one or nothing could convert it. */
export async function convertPicture(name, data, { platform = process.platform, system = true } = {}) {
  const ext = extname(name).toLowerCase(), kind = kinds[ext]; if (!kind) return null; const base = name.slice(0, name.length - ext.length) || 'picture';
  if (system) try { return { name: `${base}.${kind === 'jpeg' ? 'jpg' : 'png'}`, data: await systemConvert(data, ext, kind, platform) }; } catch { /* The own decoder below, or the original file. */ }
  if (kind === 'png') try { const image = decodeTiff(data); return { name: `${base}.png`, data: encodePng(image) }; } catch { /* Kept as it is. */ }
  return null;
}

// TIFF: strips, 8 or 16 bits, no compression, LZW, PackBits or Deflate, gray, RGB(A) or palette.
export function decodeTiff(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), little = view.getUint16(0) === 0x4949; if (!little && view.getUint16(0) !== 0x4d4d || view.getUint16(2, little) !== 42) throw new Error('Not a TIFF file.');
  const u16 = at => view.getUint16(at, little), u32 = at => view.getUint32(at, little), ifd = u32(4), tags = new Map(), sizes = { 1: 1, 2: 1, 3: 2, 4: 4, 6: 1, 7: 1, 8: 2, 9: 4, 16: 8 };
  for (let index = 0, count = u16(ifd); index < count; index++) {
    const entry = ifd + 2 + index * 12, tag = u16(entry), type = u16(entry + 2), length = u32(entry + 4), size = (sizes[type] || 1) * length, start = size > 4 ? u32(entry + 8) : entry + 8, values = [];
    for (let item = 0; item < Math.min(length, 1 << 20); item++) values.push(type === 3 || type === 8 ? u16(start + item * 2) : type === 4 || type === 9 ? u32(start + item * 4) : view.getUint8(start + item));
    tags.set(tag, values);
  }
  const one = (tag, fallback) => tags.get(tag)?.[0] ?? fallback, width = one(256), height = one(257), bits = one(258, 1), compression = one(259, 1), photometric = one(262, 1), samples = one(277, 1), rows = one(278, height), predictor = one(317, 1);
  if (!width || !height || width * height > 80_000_000) throw new Error('The picture is too large.'); if (tags.has(322)) throw new Error('Tiled TIFF files are not supported.'); if (one(284, 1) !== 1) throw new Error('Planar TIFF files are not supported.'); if (bits !== 8 && bits !== 16) throw new Error('Only 8 and 16 bit TIFF files are supported.');
  const offsets = tags.get(273) || [], counts = tags.get(279) || [], depth = bits / 8, line = width * samples * depth, raw = new Uint8Array(line * height);
  offsets.forEach((offset, index) => {
    const part = bytes.subarray(offset, offset + counts[index]), strip = compression === 1 ? part : compression === 5 ? lzw(part) : compression === 8 || compression === 32946 ? inflateSync(part) : compression === 32773 ? packBits(part) : null;
    if (!strip) throw new Error('This TIFF compression is not supported.'); const target = index * rows * line; raw.set(strip.subarray(0, Math.max(0, Math.min(strip.length, raw.length - target))), target);
  });
  if (predictor === 2 && depth === 1) for (let y = 0; y < height; y++) for (let x = samples; x < line; x++) raw[y * line + x] = (raw[y * line + x] + raw[y * line + x - samples]) & 255;
  const sample = (index) => depth === 1 ? raw[index] : raw[index * 2 + (little ? 1 : 0)], palette = tags.get(320), pixels = new Uint8Array(width * height * 4);
  for (let pixel = 0; pixel < width * height; pixel++) {
    const base = pixel * samples, out = pixel * 4; let r, g, b, a = 255;
    if (photometric === 2) { r = sample(base); g = sample(base + 1); b = sample(base + 2); if (samples > 3) a = sample(base + 3); }
    else if (photometric === 3 && palette) { const value = raw[base], size = palette.length / 3; r = palette[value] >> 8; g = palette[size + value] >> 8; b = palette[size * 2 + value] >> 8; }
    else { const value = photometric === 0 ? 255 - sample(base) : sample(base); r = g = b = value; if (samples > 1) a = sample(base + 1); }
    pixels[out] = r; pixels[out + 1] = g; pixels[out + 2] = b; pixels[out + 3] = a;
  }
  return { width, height, pixels };
}
function packBits(data) { const out = []; for (let index = 0; index < data.length;) { const n = (data[index++] << 24) >> 24; if (n >= 0) { for (let k = 0; k <= n; k++) out.push(data[index++]); } else if (n !== -128) { const value = data[index++]; for (let k = 0; k <= -n; k++) out.push(value); } } return Uint8Array.from(out); }
function lzw(data) {
  const out = []; let table = [], width = 9, bit = 0; const reset = () => { table = Array.from({ length: 258 }, (_, index) => index < 256 ? [index] : []); width = 9; };
  const read = () => { let value = 0; for (let index = 0; index < width; index++) { const byte = data[(bit + index) >> 3]; if (byte === undefined) return 257; value = (value << 1) | ((byte >> (7 - ((bit + index) & 7))) & 1); } bit += width; return value; };
  reset(); let previous = null;
  for (;;) {
    const code = read(); if (code === 257) break; if (code === 256) { reset(); previous = null; continue; }
    const entry = code < table.length ? table[code] : previous ? [...previous, previous[0]] : null; if (!entry) break;
    for (const value of entry) out.push(value); if (previous) table.push([...previous, entry[0]]); previous = entry;
    if (table.length + 1 >= 1 << width && width < 12) width++;
  }
  return Uint8Array.from(out);
}
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = bytes => { let c = 0xffffffff; for (const byte of bytes) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function encodePng({ width, height, pixels }) {
  const rows = new Uint8Array((width * 4 + 1) * height); for (let y = 0; y < height; y++) rows.set(pixels.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  const chunk = (type, body) => { const out = new Uint8Array(12 + body.length), view = new DataView(out.buffer); view.setUint32(0, body.length); out.set(Buffer.from(type, 'latin1'), 4); out.set(body, 8); view.setUint32(8 + body.length, crc32(out.subarray(4, 8 + body.length))); return out; };
  const header = new Uint8Array(13), view = new DataView(header.buffer); view.setUint32(0, width); view.setUint32(4, height); header.set([8, 6, 0, 0, 0], 8);
  return Uint8Array.from(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', new Uint8Array())]));
}
