// Text helpers that work in any language: Unicode segmentation and character trigrams, no word lists.
const segmenter = granularity => new Intl.Segmenter(undefined, { granularity });
const wordSegments = segmenter('word');

export const words = text => [...wordSegments.segment(text.normalize('NFKC').toLowerCase())].filter(part => part.isWordLike).map(part => part.segment);

/** One line of at most `max` characters, cut between words. */
export function clip(text, max) {
  const line = text.replace(/\s+/g, ' ').trim();
  if (line.length <= max) return line;
  let end = 0;
  for (const { index, segment } of wordSegments.segment(line)) { if (index + segment.length >= max) break; end = index + segment.length; }
  return `${line.slice(0, end || max - 1).trimEnd()}…`;
}

/** Splits text at paragraph ends, then lines, then spaces, so every piece fits and no word is lost. */
export function pieces(text, max) {
  const parts = [];
  let rest = text.trim();
  while (rest.length > max) {
    const at = ['\n\n', '\n', ' '].map(mark => rest.lastIndexOf(mark, max)).find(index => index > 0) ?? (/[\ud800-\udbff]/.test(rest[max - 1]) ? max - 1 : max);
    parts.push(rest.slice(0, at).trimEnd()); rest = rest.slice(at).trimStart();
  }
  return rest ? [...parts, rest] : parts;
}

function trigrams(text) {
  const plain = ` ${text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()} `;
  return new Set(Array.from({ length: Math.max(0, plain.length - 2) }, (_, at) => plain.slice(at, at + 3)));
}

/** Whether two thoughts say nearly the same in nearly the same words, or one repeats a part of the other. */
export function alike(one, other) {
  const a = trigrams(one), b = trigrams(other), small = Math.min(a.size, b.size);
  const shared = a.intersection(b).size;
  return small > 0 && (2 * shared / (a.size + b.size) >= .7 || shared / small >= .92);
}
