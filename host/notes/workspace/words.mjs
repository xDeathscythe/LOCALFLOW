// Text for searching: one form for upper and lower case and accents, and single characters for the scripts that are
// written without spaces, so that a part of a Japanese or Thai sentence is found like a word.
const joined = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/gu;
const alone = new RegExp(joined.source, 'u');
const letters = { đ: 'd', ł: 'l', ø: 'o', ß: 'ss', æ: 'ae', œ: 'oe', ı: 'i', ð: 'd', þ: 'th', ё: 'е' };
export const fold = value => String(value ?? '').toLowerCase().normalize('NFD').replace(/(?<=[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}])\p{M}+/gu, '').normalize('NFC').replace(/[đłøßæœıðþё]/g, char => letters[char]);
export const spread = value => fold(value).replace(joined, ' $& ');
/** "exact phrase" and single words; every word also matches as the start of a longer one. */
export function parseQuery(query) {
  const terms = []; for (const match of String(query ?? '').matchAll(/["“„]([^"”“]+)["”“]|([^\s"“”„]+)/g)) { const text = fold(match[1] ?? match[2]).trim(); if (text && /[\p{L}\p{N}]/u.test(text)) terms.push({ text, exact: match[1] !== undefined }); }
  const match = terms.map(term => { const tokens = spread(term.text).match(/[\p{L}\p{N}\p{M}\p{Co}]+/gu) || []; return tokens.length ? `"${tokens.join(' ')}"${term.exact ? '' : '*'}` : ''; }).filter(Boolean).join(' AND ');
  return { terms, match };
}
/** Positions of the terms in the original text, although folding can change its length. */
export function marksIn(text, terms, limit = 20, anywhere = false) {
  if (!terms.length || !text) return [];
  // Usually the folded string has the same offsets as the original. Expansions and combining marks need a map.
  let flat = fold(text), map;
  if (flat.length !== text.length || /\p{M}/u.test(text)) {
    map = []; let at = 0; flat = '';
    for (const char of text) {
      const part = fold(char);
      for (let i = 0; i < part.length; i++) map.push(at);
      flat += part; at += char.length;
    }
    map.push(at);
  }
  const marks = [];
  for (const { text: term } of terms) for (let from = flat.indexOf(term); from >= 0 && marks.length < limit; from = flat.indexOf(term, from + term.length)) if (anywhere || !from || !/[\p{L}\p{N}]/u.test(flat[from - 1]) || alone.test(flat[from])) marks.push(map ? [map[from], map[from + term.length]] : [from, from + term.length]);
  marks.sort((a, b) => a[0] - b[0]); return marks.filter((mark, index) => !index || mark[0] >= marks[index - 1][1]);
}
export function plainText(markdown) {
  return String(markdown || '').replace(/<\/?[a-z][^>]*>/gi, ' ').replace(/!?\[((?:[^\]\\]|\\.)*)\]\([^)\s]*(?:\([^)]*\))?[^)]*\)/g, '$1').replace(/^\s*(?:#{1,6}|>|[-*+]|\d+\.)\s+(?:\[[ xX]\]\s*)?/gm, '').replace(/^\s*(?:`{3,}.*|~{3,}.*|---+|\|?[\s:|-]{3,}\|?)$/gm, ' ').replace(/(\*\*|__|~~|`)/g, '').replace(/(^|\s)[*_](?=\S)|(?<=\S)[*_](?=\s|$|[.,;:!?])/g, '$1').replace(/\\([\\`*_[\]#|])/g, '$1').replace(/&(amp|lt|gt|quot|nbsp);/g, (_, name) => ({ amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' })[name]).replace(/\s+/g, ' ').trim();
}
export function snippetOf(text, terms, length = 180) {
  const marks = marksIn(text.slice(0, 200_000), terms, 1), at = marks[0]?.[0] ?? 0; let start = Math.max(0, at - 60); if (start) { const space = text.indexOf(' ', start); if (space > 0 && space < at) start = space + 1; }
  const part = `${start ? '…' : ''}${text.slice(start, start + length)}${start + length < text.length ? '…' : ''}`; return { text: part, marks: marksIn(part, terms, 12) };
}
