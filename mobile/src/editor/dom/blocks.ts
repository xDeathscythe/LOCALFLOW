import type { Editor, JSONContent } from '@tiptap/core';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';

// A list row is a block; tables stay together. Structural node IDs never depend on language.
export function currentBlock(editor: Editor, position = editor.state.selection.from) {
  const { doc } = editor.state;
  const $pos = doc.resolve(Math.max(0, Math.min(position, doc.content.size)));
  if (editor.state.selection instanceof NodeSelection && position === editor.state.selection.from) return { from: position, to: position + editor.state.selection.node.nodeSize, node: editor.state.selection.node };
  for (let depth = $pos.depth; depth > 0; depth--) {
    if (['listItem', 'taskItem'].includes($pos.node(depth).type.name)) return { from: $pos.before(depth), to: $pos.after(depth), node: $pos.node(depth) };
    if (['doc', 'column', 'detailsContent', 'callout', 'tab', 'aiBlock', 'meetingBlock'].includes($pos.node(depth - 1).type.name)) return { from: $pos.before(depth), to: $pos.after(depth), node: $pos.node(depth) };
  }
  const node = doc.nodeAt(position);
  return node ? { from: position, to: position + node.nodeSize, node } : null;
}

export function moveBlock(editor: Editor, direction: -1 | 1) {
  const block = currentBlock(editor);
  if (!block) return false;
  const $from = editor.state.doc.resolve(block.from), index = $from.index(), parent = $from.parent;
  if (index + direction < 0 || index + direction >= parent.childCount) return false;
  const neighbor = parent.child(index + direction);
  const from = direction < 0 ? block.from - neighbor.nodeSize : block.from;
  const to = direction < 0 ? block.to : block.to + neighbor.nodeSize;
  const tr = editor.state.tr.replaceWith(from, to, direction < 0 ? [block.node, neighbor] : [neighbor, block.node]);
  const selected = direction < 0 ? from : from + neighbor.nodeSize;
  tr.setSelection(NodeSelection.create(tr.doc, selected));
  editor.view.dispatch(tr.scrollIntoView()); editor.commands.focus();
  return true;
}

function selectBlockText(editor: Editor) {
  const block = currentBlock(editor);
  if (!block) return;
  const start = TextSelection.near(editor.state.doc.resolve(block.from + 1), 1);
  const end = TextSelection.near(editor.state.doc.resolve(block.to - 1), -1);
  editor.commands.setTextSelection({ from: start.from, to: end.to });
}

function replaceCurrentBlock(editor: Editor, content: JSONContent[]) {
  const block = currentBlock(editor);
  if (!block) return false;
  if (!['listItem', 'taskItem'].includes(block.node.type.name)) return editor.commands.insertContentAt({ from: block.from, to: block.to }, content);
  const $from = editor.state.doc.resolve(block.from), list = $from.parent, index = $from.index();
  const items = list.toJSON().content!, before = items.slice(0, index), after = items.slice(index + 1);
  const wrap = (items: JSONContent[], offset: number) => ({ type: list.type.name, attrs: { ...list.attrs, ...(list.type.name === 'orderedList' ? { start: (list.attrs.start || 1) + offset } : {}) }, content: items });
  return editor.commands.insertContentAt({ from: $from.before(), to: $from.after() }, [...(before.length ? [wrap(before, 0)] : []), ...content, ...(after.length ? [wrap(after, index + 1)] : [])]);
}

export function transformBlock(editor: Editor, kind: string) {
  const original = currentBlock(editor);
  if (original && ['listItem', 'taskItem'].includes(original.node.type.name) && ['bulletList', 'orderedList', 'taskList'].includes(kind)) {
    const list = editor.state.doc.resolve(original.from).parent;
    if (list.type.name === kind) return true;
    return replaceCurrentBlock(editor, [{ type: kind, content: [{ type: kind === 'taskList' ? 'taskItem' : 'listItem', attrs: original.node.attrs, content: original.node.toJSON().content }] }]);
  }
  if (original && ['listItem', 'taskItem'].includes(original.node.type.name)) selectBlockText(editor);
  const chain = editor.chain().focus();
  if (kind === 'paragraph') return chain.clearNodes().setParagraph().run();
  if (/^h[1-6]$/.test(kind)) return chain.clearNodes().setHeading({ level: Number(kind[1]) as 1 | 2 | 3 | 4 | 5 | 6 }).run();
  if (kind === 'bulletList') return chain.toggleBulletList().run();
  if (kind === 'orderedList') return chain.toggleOrderedList().run();
  if (kind === 'taskList') return chain.toggleTaskList().run();
  if (kind === 'blockquote') return chain.toggleBlockquote().run();
  if (kind === 'codeBlock') return chain.toggleCodeBlock().run();
  if (kind === 'details') return editor.isActive('details') ? chain.unsetDetails().run() : chain.setDetails().run();
  if (kind === 'callout') return editor.isActive('callout') ? chain.lift('callout').run() : chain.wrapIn('callout').run();
  return false;
}
