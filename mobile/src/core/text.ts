// Search text for every script: no diacritics, no case, and single characters where words are not separated by spaces.
const LETTERS: Record<string, string> = { đ: 'd', ð: 'd', ł: 'l', ø: 'o', ħ: 'h', ŧ: 't', ı: 'i', ß: 'ss', æ: 'ae', œ: 'oe' };
const UNSPACED = /[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]|[\ud840-\udbff][\udc00-\udfff]/g;

export const fold = (text: string): string => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[đðłøħŧıßæœ]/g, letter => LETTERS[letter]);
export const searchText = (text: string): string => fold(text).replace(UNSPACED, ' $& ');

/** Every word must be present; the last one may be unfinished. */
export function searchQuery(query: string): string {
  const words = fold(query).replace(/"/g, ' ').split(/\s+/).filter(word => /[\p{L}\p{N}]/u.test(word));
  return words.map((word, i) => `"${searchText(word).trim()}"${i === words.length - 1 ? '*' : ''}`).join(' ');
}

/** Markdown without its marks, for previews. */
export const plain = (markdown: string): string => markdown.replace(/<[^>]+>/g, ' ').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^[#>\s*+-]+|[*_`~|]+/gm, ' ').replace(/\s+/g, ' ').trim();

/** The part of the text around the first match. */
export function quote(markdown: string, query: string, length = 140): string {
  const text = plain(markdown), word = fold(query).trim().split(/\s+/)[0] ?? '';
  let at = fold(text).indexOf(word);
  if (at < 0) at = 0;
  const from = at < 40 ? 0 : text.indexOf(' ', at - 40) + 1 || at;
  return `${from ? '…' : ''}${text.slice(from, from + length)}${text.length > from + length ? '…' : ''}`;
}
