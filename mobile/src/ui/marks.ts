const bare = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const wordsOf = (query: string): string[] => bare(query).split(/\s+/).filter(Boolean);
export const matches = (text: string, query: string): boolean => { const inside = bare(text); return wordsOf(query).every(word => inside.includes(word)); };

/** Splits text into parts that match a word of the query and parts that do not. Ignores case and accents in every script. */
export function marks(text: string, query: string): { text: string; hit: boolean }[] {
  const words = wordsOf(query);
  if (!words.length) return [{ text, hit: false }];
  const chars = [...text]; let folded = ''; const owner: number[] = [];
  chars.forEach((char, i) => { const value = bare(char); folded += value; for (let n = 0; n < value.length; n++) owner.push(i); });
  const hit = new Array<boolean>(chars.length).fill(false);
  for (const word of words) for (let at = folded.indexOf(word); at >= 0; at = folded.indexOf(word, at + word.length)) for (let i = owner[at]; i <= owner[at + word.length - 1]; i++) hit[i] = true;
  const parts: { text: string; hit: boolean }[] = [];
  chars.forEach((char, i) => { const last = parts.at(-1); if (last && last.hit === hit[i]) last.text += char; else parts.push({ text: char, hit: hit[i] }); });
  return parts;
}
