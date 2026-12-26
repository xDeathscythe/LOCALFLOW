import { randomUUID } from 'node:crypto';
import { marked } from 'marked';
import { MarkdownManager } from '@tiptap/markdown';
import StarterKit from '@tiptap/starter-kit';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { TableKit } from '@tiptap/extension-table';
import Image from '@tiptap/extension-image';

const manager = new MarkdownManager({ extensions: [StarterKit.configure({ link: { protocols: ['localflow-note', 'localflow-asset'] } }), TaskList, TaskItem.configure({ nested: true }), TableKit, Image] });
// Nodes this file cannot write as Markdown again. A page holding one keeps its document and is changed in place.
const plain = new Set(['doc', 'paragraph', 'text', 'heading', 'bulletList', 'orderedList', 'listItem', 'taskList', 'taskItem', 'blockquote', 'codeBlock', 'horizontalRule', 'hardBreak', 'table', 'tableRow', 'tableCell', 'tableHeader', 'image', 'mention']);

// The editor shows people and dates as chips, and pictures as blocks of their own.
const chip = node => {
  const href = node.marks?.find(mark => mark.type === 'link')?.attrs?.href || ''; if (!/^localflow-(person|date):/.test(href)) return node;
  if (href.startsWith('localflow-person:')) { let label = node.text.replace(/^@/, ''); try { label = decodeURIComponent(href.slice(17)) || label; } catch { /* The text is the name. */ } return { type: 'mention', attrs: { kind: 'person', label } }; }
  const [start, end] = href.slice(15).split('?')[0].split('/'); return /^\d{4}-\d{2}-\d{2}/.test(start) ? { type: 'mention', attrs: { kind: 'date', value: { start, ...(end ? { end } : {}) } } } : node;
};
const tidy = node => {
  if (!node.content) return [chip(node)];
  const content = node.content.flatMap(tidy); if (node.type !== 'paragraph' || !content.some(item => item.type === 'image')) return [{ ...node, content }];
  const parts = []; for (const item of content) if (item.type === 'image') parts.push(item); else if (parts.at(-1)?.type === 'paragraph') parts.at(-1).content.push(item); else parts.push({ ...node, content: [item] });
  return parts.filter(part => part.type === 'image' || part.content.some(item => item.type !== 'text' || item.text.trim()));
};
export const parseMarkdown = text => (manager.parse(text).content || []).flatMap(tidy).map(node => ({ ...node, attrs: { ...node.attrs, blockId: randomUUID() } }));
const escape = text => String(text || '').replace(/[[\]\\]/g, '\\$&');
const linked = node => node.type === 'mention' ? { type: 'text', text: node.attrs?.kind === 'date' ? node.attrs.value?.start || 'date' : `${node.attrs?.kind === 'person' ? '@' : ''}${escape(node.attrs?.label || node.attrs?.url || 'Untitled')}`, marks: [{ type: 'link', attrs: { href: node.attrs?.kind === 'date' ? `localflow-date:${node.attrs.value?.start || ''}${node.attrs.value?.end ? `/${node.attrs.value.end}` : ''}` : node.attrs?.kind === 'person' ? `localflow-person:${encodeURIComponent(node.attrs.label || '')}` : node.attrs?.kind === 'page' ? `localflow-note://${node.attrs.id}` : node.attrs?.url || '' } }] } : node.content ? { ...node, content: node.content.map(linked) } : node;
export const serializeNodes = nodes => manager.serialize({ type: 'doc', content: nodes.map(linked) });
/** Text of blocks this file has no Markdown form for: their paragraphs, so that nothing is hidden from the reader. */
export const blockText = node => { try { const text = serializeNodes([node]).trim(); if (text) return text; } catch { /* A block of the editor only. */ } const inside = item => item.text || (item.content || []).map(inside).join(item.content?.some(child => child.type === 'text') ? '' : '\n'); return inside(linked(node)).trim(); };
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
