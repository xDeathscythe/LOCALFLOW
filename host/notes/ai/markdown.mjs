import { randomUUID } from 'node:crypto';
import { marked } from 'marked';
import { MarkdownManager } from '@tiptap/markdown';
import StarterKit from '@tiptap/starter-kit';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { TableKit } from '@tiptap/extension-table';

const manager = new MarkdownManager({ extensions: [StarterKit.configure({ link: { protocols: ['localflow-note', 'localflow-asset'] } }), TaskList, TaskItem.configure({ nested: true }), TableKit] });
// Nodes this file cannot write as Markdown again. A page holding one keeps its document and is changed in place.
const plain = new Set(['doc', 'paragraph', 'text', 'heading', 'bulletList', 'orderedList', 'listItem', 'taskList', 'taskItem', 'blockquote', 'codeBlock', 'horizontalRule', 'hardBreak', 'table', 'tableRow', 'tableCell', 'tableHeader', 'image']);

export const parseMarkdown = text => (manager.parse(text).content || []).map(node => ({ ...node, attrs: { ...node.attrs, blockId: randomUUID() } }));
export const serializeNodes = nodes => manager.serialize({ type: 'doc', content: nodes });
/** Names of blocks that a rewrite as Markdown would lose. */
export function richBlocks(document) {
  const found = new Set(), visit = node => { if (node?.type && !plain.has(node.type)) found.add(node.type); (node?.content || []).forEach(visit); };
  visit(document); return [...found];
}

/** Replaces `find` inside single text blocks and keeps every other block, mark and attribute. */
export function replaceInDocument(document, find, replacement) {
  let count = 0;
  const visit = node => {
    const content = node.content || [];
    if (!content.length || !content.every(child => child.type === 'text')) return { ...node, ...(node.content ? { content: content.map(visit) } : {}) };
    let runs = content, whole = runs.map(run => run.text).join(''), from = 0;
    for (;;) {
      const at = whole.indexOf(find, from); if (at < 0) break;
      const end = at + find.length, next = []; let position = 0, placed = false;
      for (const run of runs) {
        const start = position, stop = position + run.text.length; position = stop;
        if (start < at) next.push({ ...run, text: run.text.slice(0, Math.min(stop, at) - start) });
        if (!placed && stop > at) { placed = true; if (replacement) next.push({ ...run, text: replacement }); }
        if (stop > end) next.push({ ...run, text: run.text.slice(Math.max(start, end) - start) });
      }
      runs = next.filter(run => run.text); whole = runs.map(run => run.text).join(''); from = at + replacement.length; count++;
    }
    return { ...node, content: runs };
  };
  const result = visit(document); return { document: result, count };
}

/** Keeps the Markdown copy in step with a change made in the document. */
export function replaceInMarkdown(content, before, after, find, replacement) {
  if (!before || content.includes(find)) return content.split(find).join(replacement);
  // The text is split by formatting signs: rewrite only the blocks that changed.
  const pairs = (before.content || []).map((node, index) => [node, after.content[index]]).filter(([left, right]) => JSON.stringify(left) !== JSON.stringify(right));
  for (const [left, right] of pairs) { try { const old = serializeNodes([left]).trim(); if (old && content.includes(old)) content = content.replace(old, () => serializeNodes([right]).trim()); } catch { /* A block without a Markdown form is written by the editor on its next save. */ } }
  return content;
}
export const appendHtml = (html, markdown, position) => { const added = marked.parse(markdown, { async: false }); return position === 'start' ? added + html : html + added; };
