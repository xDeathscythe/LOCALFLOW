import type { Editor, JSONContent } from '@tiptap/core';
import type { Node as ProseNode } from '@tiptap/pm/model';
import { insertEntries, isItem, isList, removeBlocks, targetBlocks, type Entry } from './block-ops';
import { bridgeOf } from './bridge';
import { pageDocument } from './page-document';

// Blocks that become pages: alone, inside another page, or as rows of a database.
export const title = (node: ProseNode) => { const first = node.isTextblock ? node : (() => { let found: ProseNode | null = null; node.descendants(child => { if (!found && child.isTextblock) found = child; return !found; }); return found as ProseNode | null; })(); return (first?.textBetween(0, first.content.size, ' ', ' ') || '').replace(/\s+/g, ' ').trim().slice(0, 300) || 'Untitled'; };
/** What is left when the first line is the title. */
export function body(node: ProseNode): JSONContent[] {
  if (node.isTextblock && node.type.name !== 'codeBlock') return [];
  if (node.type.name === 'details') return node.child(1).toJSON().content || [];
  if (isItem(node.type.name) || node.type.name === 'callout' || node.type.name === 'blockquote') return (node.toJSON().content || []).slice(1);
  return [node.toJSON()];
}
export const markdownOf = (editor: Editor, content: JSONContent[]) => editor.markdown!.serialize({ type: 'doc', content });
async function make(editor: Editor, node: ProseNode, parentId?: string) { const content = body(node); return window.localflow.notesCreate({ label: title(node), parentId, content: content.length ? markdownOf(editor, content) : '', ...(content.length ? { document: { type: 'doc', content } } : {}) }); }
export const unchanged = (editor: Editor, positions: number[], nodes: ProseNode[]) => { if (editor.isDestroyed || positions.some((pos, index) => !editor.state.doc.nodeAt(pos)?.eq(nodes[index]))) throw new Error('The page changed in the meantime. The new pages were made; the text is still here.'); };
export async function rowsFromBlocks(editor: Editor, positions: number[], databaseId: string, copy = false) {
  const nodes = positions.map(pos => editor.state.doc.nodeAt(pos)!); for (const node of nodes) await make(editor, node, databaseId);
  if (copy) return; unchanged(editor, positions, nodes); const { tr } = editor.state; removeBlocks(tr, positions); editor.view.dispatch(tr);
}
/** Turn into page: the block stays as a link to its new page. */
export async function pagesFromBlocks(editor: Editor, parentId = bridgeOf(editor).noteId, positions = targetBlocks(editor.state)) {
  const nodes = positions.map(pos => editor.state.doc.nodeAt(pos)!), pages: { id: string; label: string }[] = []; for (const node of nodes) pages.push(await make(editor, node, parentId));
  unchanged(editor, positions, nodes); const { tr, schema } = editor.state;
  for (let index = positions.length - 1; index >= 0; index--) { const steps = tr.mapping.maps.length; insertEntries(tr, positions[index], [{ node: schema.nodes.pageLink.create({ id: pages[index].id, label: pages[index].label }) }]); removeBlocks(tr, [tr.mapping.slice(steps).map(positions[index], 1)]); }
  editor.view.dispatch(tr); return pages;
}
/** Moves blocks to the end of another page. A database receives them as pages. */
export async function moveToPage(editor: Editor, pageId: string, kind: string, positions = targetBlocks(editor.state)) {
  if (kind === 'database') return rowsFromBlocks(editor, positions, pageId);
  const { doc } = editor.state, nodes = positions.map(pos => doc.nodeAt(pos)!), entries: Entry[] = positions.map(pos => { const $pos = doc.resolve(pos); return { node: $pos.nodeAfter!, ...(isList($pos.parent.type.name) ? { list: $pos.parent } : {}) }; });
  const note = await window.localflow.notesRead(pageId), content = pageDocument(editor, note).content || [];
  const moved = wrap(entries), document = { type: 'doc', content: [...content.filter((node, index) => index < content.length - 1 || node.type !== 'paragraph' || node.content?.length), ...moved] };
  await window.localflow.notesSave({ ...note, document, content: editor.markdown!.serialize(document), html: undefined }); unchanged(editor, positions, nodes); const { tr } = editor.state; removeBlocks(tr, positions); editor.view.dispatch(tr);
}
const wrap = (entries: Entry[]): JSONContent[] => { const list: JSONContent[] = []; for (const { node, list: parent } of entries) { const json = node.toJSON() as JSONContent; if (!isItem(node.type.name)) { list.push(json); continue; } const type = node.type.name === 'taskItem' ? 'taskList' : parent?.type.name === 'orderedList' ? 'orderedList' : 'bulletList', last = list.at(-1); if (last?.type === type) last.content!.push(json); else list.push({ type, content: [json] }); } return list; };
/** The blocks move into their own hidden page; this copy shows it and edits it. */
export async function syncBlocks(editor: Editor, positions = targetBlocks(editor.state)) {
  const { doc } = editor.state, nodes = positions.map(pos => doc.nodeAt(pos)!), entries: Entry[] = positions.map(pos => { const $pos = doc.resolve(pos); return { node: $pos.nodeAfter!, ...(isList($pos.parent.type.name) ? { list: $pos.parent } : {}) }; }), content = wrap(entries);
  const page = await window.localflow.notesCreate({ label: title(nodes[0]).slice(0, 80) || 'Synced block', parentId: bridgeOf(editor).noteId, content: markdownOf(editor, content), document: { type: 'doc', content } });
  if ('revision' in page) await window.localflow.notesSave({ ...page, presentation: { ...page.presentation, template: 'synced' } });
  unchanged(editor, positions, nodes); const { tr, schema } = editor.state, steps = tr.mapping.maps.length; insertEntries(tr, positions[0], [{ node: schema.nodes.syncedBlock.create({ sourceId: page.id }) }]); const mapping = tr.mapping.slice(steps); removeBlocks(tr, positions.map(pos => mapping.map(pos, 1))); editor.view.dispatch(tr); return page.id;
}
