import type { Editor, JSONContent } from '@tiptap/core';
import { bridgeOf } from './bridge';
import { syncBlocks, markdownOf } from './block-pages';
import { pageDocument } from './page-document';

// A pasted block link as a synced copy: the block moves into its own hidden page, its old place and this one show it.
const lists = new Set(['bulletList', 'orderedList', 'taskList']);
type Found = { node: JSONContent; parent?: JSONContent; index: number; siblings: JSONContent[] };
function find(content: JSONContent[], blockId: string, parent?: JSONContent): Found | null {
  for (const [index, node] of content.entries()) { if (node.attrs?.blockId === blockId) return { node, parent, index, siblings: content }; const inner = node.content && find(node.content, blockId, node); if (inner) return inner; }
  return null;
}
export const blockLink = (url: string) => { const match = /^localflow-note:\/\/([\w-]+)#block-([\w-]+)$/.exec(url); return match ? { pageId: match[1], blockId: match[2] } : null; };
/** The id of the hidden page that holds the block, made now when the block is not synced yet. */
export async function syncedSource(editor: Editor, pageId: string, blockId: string): Promise<string> {
  if (pageId === bridgeOf(editor).noteId) {
    let at = -1; editor.state.doc.descendants((node, pos) => { if (at < 0 && node.attrs.blockId === blockId) at = pos; return at < 0; }); if (at < 0) throw new Error('This block is no longer on the page.');
    const node = editor.state.doc.nodeAt(at)!; if (node.type.name === 'syncedBlock') return node.attrs.sourceId; return syncBlocks(editor, [at]);
  }
  const note = await window.localflow.notesRead(pageId), document = pageDocument(editor, note), found = find(document.content || [], blockId);
  if (!found) throw new Error('This block is no longer on its page.'); if (found.node.type === 'syncedBlock') return String(found.node.attrs?.sourceId || '');
  // A list item keeps its kind of list.
  const content = found.parent && lists.has(found.parent.type || '') ? [{ type: found.parent.type, content: [found.node] }] : [found.node];
  const source = await window.localflow.notesCreate({ label: (JSON.stringify(found.node).match(/"text":"([^"]{1,80})/)?.[1] || 'Synced block'), parentId: pageId, content: markdownOf(editor, content), document: { type: 'doc', content } });
  if ('revision' in source) await window.localflow.notesSave({ ...source, presentation: { ...source.presentation, template: 'synced' } });
  const synced = { type: 'syncedBlock', attrs: { sourceId: source.id } };
  if (found.parent && lists.has(found.parent.type || '')) {
    // The item leaves its list there; the list is split around the synced block.
    const outer = locate(document, found.parent);
    if (outer) { const before = found.siblings.slice(0, found.index), after = found.siblings.slice(found.index + 1); outer.list.splice(outer.index, 1, ...[before.length ? { ...found.parent, content: before } : null, synced, after.length ? { ...found.parent, content: after } : null].filter(Boolean) as JSONContent[]); }
  } else found.siblings.splice(found.index, 1, synced);
  await window.localflow.notesSave({ ...note, document, content: markdownOf(editor, document.content || []), html: undefined });
  return source.id;
}
function locate(root: JSONContent, target: JSONContent): { list: JSONContent[]; index: number } | null {
  const content = root.content || []; const index = content.indexOf(target); if (index >= 0) return { list: content, index };
  for (const child of content) { const inner = locate(child, target); if (inner) return inner; } return null;
}
