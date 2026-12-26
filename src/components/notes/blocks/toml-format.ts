// Tidies TOML without a library: spaces around "=" and after commas, one blank line before each table, nested
// arrays indented by two spaces. Strings (also multi-line ones) and comments are kept exactly as written.

type Piece = { code: boolean; text: string };
/** Splits one line into code and literal parts; `open` is the multi-line string still open from earlier lines. */
function pieces(line: string, open: string, number: number): { parts: Piece[]; open: string } {
  const parts: Piece[] = []; let at = 0, code = '';
  const flush = () => { if (code) parts.push({ code: true, text: code }); code = ''; };
  if (open) { const end = line.indexOf(open); if (end < 0) return { parts: [{ code: false, text: line }], open }; parts.push({ code: false, text: line.slice(0, end + 3) }); at = end + 3; }
  while (at < line.length) {
    const char = line[at];
    if (char === '#') { flush(); parts.push({ code: false, text: line.slice(at) }); return { parts, open: '' }; }
    if (char === '"' || char === "'") {
      flush(); const triple = line.startsWith(char.repeat(3), at);
      if (triple) { const end = line.indexOf(char.repeat(3), at + 3); if (end < 0) { parts.push({ code: false, text: line.slice(at) }); return { parts, open: char.repeat(3) }; } parts.push({ code: false, text: line.slice(at, end + 3) }); at = end + 3; continue; }
      let end = at + 1; while (end < line.length && line[end] !== char) end += char === '"' && line[end] === '\\' ? 2 : 1;
      if (end >= line.length) throw new Error(`TOML: the string on line ${number} is not closed.`);
      parts.push({ code: false, text: line.slice(at, end + 1) }); at = end + 1; continue;
    }
    code += char; at++;
  }
  flush(); return { parts, open: '' };
}
const spaced = (text: string) => text.replace(/\s*=\s*/g, ' = ').replace(/\s*,\s*/g, ', ').replace(/\[\s+/g, '[').replace(/\s+\]/g, ']').replace(/\{\s*/g, '{ ').replace(/\s*\}/g, ' }').replace(/\{ \}/g, '{}').replace(/[ \t]+/g, ' ');

export function formatToml(source: string) {
  const out: string[] = []; let open = '', depth = 0, blank = false;
  const count = (parts: Piece[]) => { for (const part of parts) if (part.code) for (const char of part.text) { if (char === '[' || char === '{') depth++; else if (char === ']' || char === '}') depth = Math.max(0, depth - 1); } };
  source.replace(/\r\n?/g, '\n').split('\n').forEach((raw, index) => {
    // Inside a multi-line string every character counts: the line stays as it is.
    if (open) { const result = pieces(raw, open, index + 1); open = result.open; if (open) { out.push(raw); return; } out.push(result.parts.map((part, at) => at && part.code ? spaced(part.text) : part.text).join('').replace(/\s+$/, '')); count(result.parts.slice(1)); return; }
    const line = raw.trim();
    if (!line) { blank = out.length > 0; return; }
    const header = /^\[\[?/.test(line) && depth === 0;
    if (header && out.length) { if (out[out.length - 1] !== '') out.push(''); } else if (blank) out.push('');
    blank = false;
    const result = pieces(line, '', index + 1); open = result.open;
    let text = result.parts.map((part, at) => {
      if (!part.code) return part.text.startsWith('#') && at > 0 ? ` ${part.text}` : part.text;
      return header ? part.text.replace(/\s*\.\s*/g, '.').replace(/\[\s+/g, '[').replace(/\s+\]/g, ']') : spaced(part.text);
    }).join('').replace(/ {2,}#/g, ' #').replace(/\s+$/, '');
    if (header) text = text.replace(/^\[\[\s*/, '[[').replace(/^\[\s*/, '[');
    const closing = /^[\]}]/.test(text) ? 1 : 0;
    out.push('  '.repeat(Math.max(0, depth - closing)) + text);
    if (header) depth = 0; else count(result.parts);
  });
  if (open) throw new Error('TOML: a multi-line string is not closed.');
  return out.join('\n').replace(/\n+$/, '');
}
