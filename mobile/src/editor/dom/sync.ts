import type { Node } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';

/** An empty last line is an invitation to write, not a change to the page. */
const body = (doc: Node) => { let { content } = doc; while (content.childCount > 1 && content.lastChild!.type.name === 'paragraph' && !content.lastChild!.childCount) content = content.cut(0, content.size - content.lastChild!.nodeSize); return content; };
export const sameWords = (a: Node, b: Node) => a.eq(b) || body(a).eq(body(b));

const children = (node: Node) => Array.from({ length: node.childCount }, (_, i) => node.child(i));
/** Pairs of children that are the same in both, in order. Pages that differ in hundreds of places are matched from the ends only. */
function anchors(a: Node[], b: Node[]): [number, number][] {
  let head = 0, tail = 0; const count = Math.min(a.length, b.length);
  while (head < count && a[head].eq(b[head])) head++;
  while (tail < count - head && a[a.length - 1 - tail].eq(b[b.length - 1 - tail])) tail++;
  const pairs: [number, number][] = Array.from({ length: head }, (_, i) => [i, i]), n = a.length - head - tail, m = b.length - head - tail;
  if (n * m && n * m <= 40_000) {
    const best = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1)), same = (i: number, j: number) => a[head + i].eq(b[head + j]);
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) best[i][j] = same(i, j) ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
    for (let i = 0, j = 0; i < n && j < m;) if (same(i, j)) pairs.push([head + i++, head + j++]); else if (best[i + 1][j] >= best[i][j + 1]) i++; else j++;
  }
  for (let i = tail; i > 0; i--) pairs.push([a.length - i, b.length - i]);
  return pairs;
}

/** Turns the open document into `next` by changing only the lines that differ, so the caret and the scroll position stay where they are. */
export function morph(tr: Transaction, next: Node): Transaction {
  const patch = (old: Node, now: Node, start: number) => {
    if (old.inlineContent) {
      const from = old.content.findDiffStart(now.content); if (from === null) return;
      let { a: to, b: nowTo } = old.content.findDiffEnd(now.content)!; const overlap = Math.max(0, from - Math.min(to, nowTo)); to += overlap; nowTo += overlap;
      tr.replaceWith(start + from, start + to, now.content.cut(from, nowTo)); return;
    }
    const a = children(old), b = children(now), starts = [start]; for (const child of a) starts.push(starts.at(-1)! + child.nodeSize);
    // Later changes first: then every position before them is still right.
    let [i, j] = [a.length, b.length];
    for (const [k, l] of [...anchors(a, b).reverse(), [-1, -1]]) {
      const was = a.slice(k + 1, i), is = b.slice(l + 1, j);
      if (was.length === is.length && was.every((node, at) => node.sameMarkup(is[at]))) for (let at = was.length - 1; at >= 0; at--) patch(was[at], is[at], starts[k + 1 + at] + 1);
      else if (was.length || is.length) tr.replaceWith(starts[k + 1], starts[i], is);
      [i, j] = [k, l];
    }
  };
  patch(tr.doc, next, 0);
  return tr.doc.eq(next) ? tr : tr.replaceWith(0, tr.doc.content.size, next.content);
}

/** Decides what a page that arrives from outside means for the words on screen. */
export function createKeeper(first: Node, label: string, revision: string) {
  let known = first, title = label, base = revision, sent: Node[] = [];
  return {
    get revision() { return base; },
    changed: (doc: Node, now: string) => now !== title || !sameWords(doc, known),
    textChanged: (doc: Node) => !sameWords(doc, known),
    /** These words were handed to the app. */
    report(doc: Node, now: string) { known = doc; title = now; sent = [...sent.slice(-19), doc]; },
    /** `echo`: our own words coming back. `keep`: the person is ahead of it. `take`: show it. */
    receive(next: { doc: Node; label: string; revision: string }, doc: Node, now: string): 'echo' | 'keep' | 'take' {
      const at = sent.findLastIndex(value => sameWords(value, next.doc));
      if (at >= 0 || (next.label === title && sameWords(next.doc, known))) { sent = sent.slice(Math.max(at, 0)); base = next.revision; return 'echo'; }
      if (now !== title || !sameWords(doc, known)) return 'keep';
      known = next.doc; title = next.label; base = next.revision; sent = [];
      return 'take';
    },
  };
}
