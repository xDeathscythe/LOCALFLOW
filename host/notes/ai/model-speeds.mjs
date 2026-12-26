import { join } from 'node:path';
import { createJsonFile } from './store.mjs';

// Keep totals only, outside the synchronized agent and chat folders.
export function modelSpeeds(directory) {
  const file = createJsonFile(join(directory, 'niwa', 'notes-speed.json'), {});
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });
  return {
    list: () => Object.entries(file.get()).map(([model, { count, delay, elapsed, words }]) =>
      ({ model, count, first: delay / count / 1000, rate: words * 1000 / elapsed })),
    record(model, text, delay, elapsed) {
      if (!model || !(elapsed > 0) || !(delay >= 0)) return;
      let words = 0;
      for (const part of segmenter.segment(text)) if (part.isWordLike) words++;
      if (!words) return;
      const old = file.get()[model] || {};
      file.save({ [model]: { count: (old.count || 0) + 1, delay: (old.delay || 0) + delay, elapsed: (old.elapsed || 0) + elapsed, words: (old.words || 0) + words } });
    },
  };
}
