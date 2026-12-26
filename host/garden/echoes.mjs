import { alike, words } from './text.mjs';

const CANDIDATES = 40, SHOWN = 6, ENOUGH = 1.85;
const spaceless = /\p{sc=Han}|\p{sc=Hiragana}|\p{sc=Katakana}|\p{sc=Thai}|\p{sc=Lao}|\p{sc=Khmer}|\p{sc=Myanmar}/u;
// Endings change in many languages; a long shared beginning is the same word.
const same = (a, b) => { if (a === b) return true; let i = 0; while (i < a.length && a[i] === b[i]) i++; return i >= 4 && i >= .7 * Math.max(a.length, b.length); };

/** Passages from Notes that share enough telling words with `text`. Runs on this computer, without a model. */
export async function findEchoes(notes, text, garden) {
  const { results } = await notes.quickSearch({ query: text, limit: CANDIDATES, any: true });
  const wanted = [...new Set(words(text))], passages = results.filter(result => result.quote).map(result => ({ ...result, words: [...new Set(words(`${result.label} ${result.quote}`))] }));
  // Words found in many passages say little, and so do short ones: in every language the common words are short.
  const weights = new Map(wanted.map(word => {
    const seen = passages.filter(passage => passage.words.some(other => same(word, other))).length;
    return [word, Math.log(1 + passages.length / (seen || 1)) / Math.log(1 + passages.length) * Math.min(1, word.length * (spaceless.test(word) ? 2.5 : 1) / 6)];
  }));
  const total = [...weights.values()].reduce((sum, weight) => sum + weight, 0);
  return passages
    .map(passage => ({ ...passage, score: wanted.reduce((sum, word) => passage.words.some(other => same(word, other)) ? sum + weights.get(word) : sum, 0) }))
    .filter(({ id, quote, score }) => score >= Math.min(ENOUGH, total / 2) && !garden?.noteIds?.includes(id) && !garden?.thoughts.some(thought => thought.source?.noteId === id && alike(thought.text, quote)))
    .sort((a, b) => b.score - a.score).slice(0, SHOWN)
    .map(({ id, label, quote, updatedAt }) => ({ noteId: id, label, quote, updatedAt }));
}
