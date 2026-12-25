import { inflateSync } from 'node:zlib';

// Reads the text of a PDF: objects, object streams, page order, fonts with ToUnicode tables or standard encodings.
// Scanned pages have no text; encrypted files are refused.
const space = code => code === 32 || code === 10 || code === 13 || code === 9 || code === 12 || code === 0;
const winAnsi = { 0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡', 0x88: 'ˆ', 0x89: '‰', 0x8a: 'Š', 0x8b: '‹', 0x8c: 'Œ', 0x8e: 'Ž', 0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—', 0x98: '˜', 0x99: '™', 0x9a: 'š', 0x9b: '›', 0x9c: 'œ', 0x9e: 'ž', 0x9f: 'Ÿ' };
const glyphs = { space: ' ', quoteright: '’', quoteleft: '‘', quotedblleft: '“', quotedblright: '”', bullet: '•', endash: '–', emdash: '—', fi: 'fi', fl: 'fl', ff: 'ff', ffi: 'ffi', hyphen: '-', period: '.', comma: ',', colon: ':', semicolon: ';', parenleft: '(', parenright: ')', slash: '/', zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9' };

class Reader {
  constructor(buffer, at = 0) { this.b = buffer; this.at = at; }
  skip() { for (;;) { while (this.at < this.b.length && space(this.b[this.at])) this.at++; if (this.b[this.at] !== 37) return; while (this.at < this.b.length && this.b[this.at] !== 10 && this.b[this.at] !== 13) this.at++; } }
  // Numbers, /names, { s: bytes }, arrays, Maps, { ref } and { op } for anything else.
  value() {
    this.skip(); const { b } = this, code = b[this.at];
    if (code === undefined) return undefined;
    if (code === 47) { let name = '/'; this.at++; while (this.at < b.length && !space(b[this.at]) && !'()<>[]{}/%'.includes(String.fromCharCode(b[this.at]))) name += String.fromCharCode(b[this.at++]); return name.replace(/#([\da-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16))); }
    if (code === 40) return this.string();
    if (code === 60 && b[this.at + 1] === 60) { this.at += 2; const map = new Map(); for (;;) { this.skip(); if (b[this.at] === 62) { this.at += 2; return map; } const key = this.value(); if (typeof key !== 'string') return map; map.set(key, this.value()); } }
    if (code === 60) { this.at++; let hex = ''; while (this.at < b.length && b[this.at] !== 62) hex += String.fromCharCode(b[this.at++]); this.at++; hex = hex.replace(/[^\da-fA-F]/g, ''); return { s: Buffer.from(hex.length % 2 ? hex + '0' : hex, 'hex') }; }
    if (code === 91) { this.at++; const list = []; for (;;) { this.skip(); if (this.at >= b.length) return list; if (b[this.at] === 93) { this.at++; return list; } list.push(this.value()); } }
    if ([62, 93, 41, 123, 125].includes(code)) { this.at++; return { op: String.fromCharCode(code) }; }
    let word = ''; while (this.at < b.length && !space(b[this.at]) && !'()<>[]{}/%'.includes(String.fromCharCode(b[this.at]))) word += String.fromCharCode(b[this.at++]);
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(word)) {
      const ref = /^\d+$/.test(word) && /^\s+\d+\s+R(?![A-Za-z])/.exec(b.toString('latin1', this.at, this.at + 24)); if (ref) { this.at += ref[0].length; return { ref: Number(word) }; }
      return Number(word);
    }
    return word === 'true' ? true : word === 'false' ? false : word === 'null' ? null : { op: word };
  }
  string() {
    const { b } = this, out = []; let depth = 1; this.at++;
    while (this.at < b.length && depth) {
      let code = b[this.at++];
      if (code === 92) { code = b[this.at++]; const map = { 110: 10, 114: 13, 116: 9, 98: 8, 102: 12 }; if (code >= 48 && code <= 55) { let octal = code - 48; for (let i = 0; i < 2 && b[this.at] >= 48 && b[this.at] <= 55; i++) octal = octal * 8 + b[this.at++] - 48; out.push(octal & 255); } else if (code === 13) { if (b[this.at] === 10) this.at++; } else if (code !== 10) out.push(map[code] ?? code); continue; }
      if (code === 40) depth++; if (code === 41 && !--depth) break; out.push(code);
    }
    return { s: Buffer.from(out) };
  }
}
const utf16 = bytes => Buffer.from(bytes).swap16().toString('utf16le');

export function pdfText(buffer) {
  if (buffer.toString('latin1', 0, 1024).indexOf('%PDF-') < 0) throw new Error('This is not a PDF file.');
  const whole = buffer.toString('latin1'), objects = new Map(), streams = new Map();
  for (const match of whole.matchAll(/(?<!\d)(\d{1,10})\s+\d{1,5}\s+obj\b/g)) {
    const reader = new Reader(buffer, match.index + match[0].length); const value = reader.value(); reader.skip();
    objects.set(Number(match[1]), value);
    if (value instanceof Map && whole.startsWith('stream', reader.at)) { let start = reader.at + 6; if (buffer[start] === 13) start++; if (buffer[start] === 10) start++; streams.set(Number(match[1]), { dict: value, start }); }
  }
  if (/\/Encrypt\s+\d+\s+\d+\s+R/.test(whole)) throw new Error('This PDF is protected with a password.');
  const get = value => { for (let i = 0; i < 20 && value && typeof value === 'object' && 'ref' in value; i++) value = objects.get(value.ref); return value; };
  const data = id => {
    const stream = streams.get(id); if (!stream) return Buffer.alloc(0);
    const length = get(stream.dict.get('/Length')), end = Number.isFinite(length) && /^\s*endstream/.test(whole.slice(stream.start + length, stream.start + length + 20)) ? stream.start + length : whole.indexOf('endstream', stream.start);
    let bytes = buffer.subarray(stream.start, end < 0 ? undefined : end);
    for (const filter of [get(stream.dict.get('/Filter'))].flat().filter(Boolean)) {
      if (filter === '/FlateDecode') { try { bytes = inflateSync(bytes, { finishFlush: 2, maxOutputLength: 100_000_000 }); } catch { return Buffer.alloc(0); } }
      else if (filter === '/ASCIIHexDecode') bytes = Buffer.from(bytes.toString('latin1').replace(/[^\da-fA-F]/g, ''), 'hex');
      else return Buffer.alloc(0);
    }
    return bytes;
  };
  for (const [id, { dict }] of [...streams]) if (dict.get('/Type') === '/ObjStm') {
    const bytes = data(id), first = get(dict.get('/First')), header = new Reader(bytes);
    for (let i = 0; i < get(dict.get('/N')); i++) { const number = header.value(), offset = header.value(); if (typeof offset !== 'number') break; if (!streams.has(number)) objects.set(number, new Reader(bytes, first + offset).value()); }
  }
  const fonts = new Map();
  const font = reference => {
    const key = reference?.ref ?? reference; if (fonts.has(key)) return fonts.get(key);
    const dict = get(reference), result = { bytes: get(dict?.get?.('/Subtype')) === '/Type0' ? 2 : 1, map: new Map() }; fonts.set(key, result);
    const encoding = get(dict?.get?.('/Encoding'));
    if (encoding instanceof Map) { let code = 0; for (const item of get(encoding.get('/Differences')) || []) if (typeof item === 'number') code = item; else { const name = String(item).slice(1), text = glyphs[name] || (/^uni[\dA-F]{4}$/.test(name) ? String.fromCharCode(parseInt(name.slice(3), 16)) : name.length === 1 ? name : undefined); if (text) result.map.set(code, text); code++; } }
    const table = dict?.get?.('/ToUnicode'); if (!table?.ref) return result;
    const reader = new Reader(data(table.ref)); let stack = [];
    for (let item; (item = reader.value()) !== undefined;) {
      if (!item?.op) { stack.push(item); continue; }
      const number = value => value.s.reduce((sum, byte) => sum * 256 + byte, 0);
      if (item.op === 'endcodespacerange' && stack.at(-1)?.s) result.bytes = stack.at(-1).s.length;
      if (item.op === 'endbfchar') for (let i = 0; i + 1 < stack.length; i += 2) if (stack[i]?.s && stack[i + 1]?.s) result.map.set(number(stack[i]), utf16(stack[i + 1].s));
      if (item.op === 'endbfrange') for (let i = 0; i + 2 < stack.length; i += 3) { const [from, to, target] = stack.slice(i, i + 3); if (!from?.s || !to?.s) continue; for (let code = number(from), index = 0; code <= number(to) && index < 65536; code++, index++) { if (Array.isArray(target)) { if (target[index]?.s) result.map.set(code, utf16(target[index].s)); } else if (target?.s) { const text = utf16(target.s); result.map.set(code, text.slice(0, -1) + String.fromCharCode(text.charCodeAt(text.length - 1) + index)); } } }
      stack = [];
    }
    return result;
  };
  const decode = (bytes, current) => { let text = ''; if (!current) return bytes.toString('latin1'); for (let i = 0; i + current.bytes <= bytes.length; i += current.bytes) { const code = current.bytes === 2 ? bytes.readUInt16BE(i) : bytes[i]; text += current.map.get(code) ?? (current.bytes === 1 ? winAnsi[code] || String.fromCharCode(code) : ''); } return text; };
  const draw = (bytes, resources, out, depth = 0) => {
    const reader = new Reader(bytes), named = get(resources?.get?.('/Font')), forms = get(resources?.get?.('/XObject')); let stack = [], current, line = null, x = null, scale = 1;
    const write = text => { if (text) out.push(text); };
    for (let item; (item = reader.value()) !== undefined;) {
      if (!item?.op) { stack.push(item); continue; }
      const last = stack.at(-1);
      switch (item.op) {
        case 'Tf': current = font(named?.get?.(stack.at(-2))); break;
        case 'Td': case 'TD': if (last) out.push('\n'); else if (stack.at(-2) > 0) out.push(' '); break;
        case 'T*': out.push('\n'); break;
        case 'Tm': { const y = last, nextX = stack.at(-2); scale = Math.abs(stack.at(-3)) || Math.abs(stack.at(-6)) || 1; if (line !== null && Math.abs(y - line) > scale * 0.3) out.push('\n'); else if (line !== null && nextX !== x) out.push(' '); line = y; x = nextX; break; }
        case 'Tj': if (last?.s) write(decode(last.s, current)); break;
        case "'": case '"': out.push('\n'); if (last?.s) write(decode(last.s, current)); break;
        case 'TJ': for (const part of last || []) if (part?.s) write(decode(part.s, current)); else if (part < -200) out.push(' '); break;
        case 'ET': out.push('\n'); line = null; break;
        case 'BI': { const at = bytes.indexOf('EI', reader.at); reader.at = at < 0 ? bytes.length : at + 2; break; }
        case 'Do': { const reference = forms?.get?.(last), form = get(reference); if (depth < 5 && form?.get?.('/Subtype') === '/Form') draw(data(reference.ref), get(form.get('/Resources')) || resources, out, depth + 1); break; }
      }
      stack = [];
    }
  };
  const pages = [], visit = (reference, resources, seen) => {
    const node = get(reference); if (!(node instanceof Map) || seen.has(node)) return; seen.add(node);
    const own = get(node.get('/Resources')) || resources;
    if (node.has('/Kids')) for (const kid of get(node.get('/Kids')) || []) visit(kid, own, seen); else pages.push({ node, resources: own });
  };
  const root = [...objects.values()].filter(value => value instanceof Map && value.get('/Type') === '/Catalog').at(-1); visit(root?.get('/Pages'), undefined, new Set());
  if (!pages.length) for (const value of objects.values()) if (value instanceof Map && value.get('/Type') === '/Page') pages.push({ node: value, resources: get(value.get('/Resources')) });
  return pages.map(({ node, resources }) => {
    const contents = node.get('/Contents'), direct = get(contents), parts = Array.isArray(direct) ? direct : [contents], out = [];
    draw(Buffer.concat(parts.flatMap(part => part?.ref ? [data(part.ref), Buffer.from('\n')] : [])), resources, out);
    return out.join('').replace(/[\u2f00-\u2fdf]/g, sign => sign.normalize('NFKC')).replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{2,}/g, '\n').trim();
  });
}
