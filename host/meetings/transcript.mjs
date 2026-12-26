// The stored chunks stay as recognized. This is the readable timeline built from them.
const words = text => text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').match(/[\p{L}\p{N}]+/gu) || [];

/** How many words of the first list appear in the second one in the same order. */
function common(first, second) {
  let row = new Array(second.length + 1).fill(0);
  for (const word of first) {
    const next = [0];
    for (let at = 1; at <= second.length; at++) next[at] = word === second[at - 1] ? row[at - 1] + 1 : Math.max(row[at], next[at - 1]);
    row = next;
  }
  return row[second.length];
}

/** Suppress the local announcement on either track, including partial sentences across chunks.
 * Keep unrelated speech in the same time window and repetitions later in the call. */
export function withoutNotices(segments, notices) {
  if (!notices?.length) return segments;
  return segments.flatMap(segment => {
    for (const { startMs, endMs, text } of notices) {
      if (segment.endMs < startMs - 1000 || segment.startMs > (endMs ?? Infinity) + 1500) continue;
      const heard = words(segment.text), notice = words(text);
      if (!heard.length || !notice.length) continue;
      // Recognition can put the first real reply in the same segment as the announcement.
      if (heard.length > notice.length) {
        const at = (' ' + heard.join(' ') + ' ').indexOf(' ' + notice.join(' ') + ' ');
        if (at < 0) continue;
        const first = words(heard.join(' ').slice(0, at)).length;
        const tokens = [...segment.text.matchAll(/[\p{L}\p{N}\p{M}]+/gu)];
        const before = segment.text.slice(0, tokens[first].index).trim();
        const after = segment.text.slice(tokens[first + notice.length]?.index ?? segment.text.length);
        return [{ ...segment, text: [before, after].filter(Boolean).join(' ') }];
      }
      if (heard.length === 1) {
        if (notice.includes(heard[0]) && (heard[0].length >= 5 || notice.length === 1)) return [];
      } else if (common(heard, notice) >= heard.length * 0.7) return [];
    }
    return [segment];
  });
}

/** Speakers play the call into the room, so the microphone hears it again at the same moment. */
export function withoutEcho(segments) {
  const remote = segments.filter(segment => segment.source === 'remote').map(segment => ({ ...segment, words: words(segment.text) }));
  return segments.filter(segment => {
    if (segment.source !== 'microphone') return true;
    const own = words(segment.text);
    // Only what was heard in the same moment counts; a person may repeat a sentence later on purpose.
    const heard = remote.filter(value => value.startMs < segment.endMs + 1500 && value.endMs > segment.startMs - 1500).flatMap(value => value.words);
    if (!own.length || !heard.length) return true;
    // A lone "yes" is easily said by both sides.
    return common(own, heard) < (own.length < 3 ? Infinity : Math.max(2, own.length * 0.6));
  });
}

/** Recognition splits speech at every breath. A paragraph keeps the ID of its first part, which evidence points to. */
export function mergeNeighbours(segments) {
  const result = [];
  // Splitting a paragraph at a new speaker must not swallow the next old citation
  // when its 40-second limit moves. Keep the original paragraph clock as well.
  let paragraphStart = 0;
  for (const segment of [...segments].sort((a, b) => a.startMs - b.startMs || a.id.localeCompare(b.id))) {
    const last = result.at(-1);
    const sameParagraph = last && last.source === segment.source && last.language === segment.language && segment.startMs - last.endMs < 1500 && segment.endMs - paragraphStart < 40_000;
    if (!sameParagraph) paragraphStart = segment.startMs;
    if (sameParagraph && last.originalSpeaker === segment.originalSpeaker) {
      last.text += ` ${segment.text}`; last.endMs = Math.max(last.endMs, segment.endMs);
    } else result.push({ ...segment });
  }
  return result;
}

export const readableTranscript = segments => mergeNeighbours(withoutEcho(segments));
