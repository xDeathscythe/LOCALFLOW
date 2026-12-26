import type { Editor } from '@tiptap/react';
import { DOMSerializer, type Node } from '@tiptap/pm/model';
import { NodeSelection, Selection } from '@tiptap/pm/state';
import { currentBlock, moveBlock } from '~/src/components/notes/block-actions';
import { transformBlock } from '~/src/components/notes/block-transforms';
import type { Command, EditorState, ListKind, Mark } from '../contract';

const LISTS: ListKind[] = ['bulletList', 'orderedList', 'taskList'], MARKS: Mark[] = ['bold', 'italic', 'underline', 'strike', 'code'];
/** "/" at the start of a line or after a space, and what follows it. "／" is the same key on a Japanese keyboard. */
const SLASH = /(?:^|\s)[/／]((?:[^\s/／][^/／]{0,23})?)$/u;

const holding = new WeakSet<Editor>();
/** The block a long press picked up. A selected picture while writing is not one. */
export const picked = (editor: Editor) => { const { selection } = editor.state; return holding.has(editor) && selection instanceof NodeSelection ? selection : null; };
const itemType = (editor: Editor) => { const { $from } = editor.state.selection; for (let depth = $from.depth; depth > 0; depth--) { const { name } = $from.node(depth).type; if (name === 'listItem' || name === 'taskItem') return name; } return null; };

export function slashRange(editor: Editor) {
  const { selection } = editor.state, { $from } = selection;
  if (!selection.empty || !$from.parent.inlineContent || $from.parent.type.spec.code) return null;
  const found = SLASH.exec($from.parent.textBetween(Math.max(0, $from.parentOffset - 26), $from.parentOffset, null, '\ufffc'));
  return found && { from: $from.pos - found[1].length - 1, to: $from.pos, query: found[1] };
}

function styleOf(editor: Editor): string {
  const item = itemType(editor), { parent } = editor.state.selection.$from;
  if (parent.type.name === 'heading') return `h${parent.attrs.level}`;
  if (parent.type.name === 'codeBlock') return 'codeBlock';
  if (item) return LISTS.find(name => editor.isActive(name) && (item === 'taskItem') === (name === 'taskList')) ?? 'paragraph';
  return ['details', 'callout', 'blockquote'].find(name => editor.isActive(name)) ?? 'paragraph';
}

export function readState(editor: Editor, focus: EditorState['focus'], slash: string | null): EditorState {
  const block = focus ? null : picked(editor), writing = focus === 'page', item = writing && itemType(editor), can = editor.can();
  const $block = block && editor.state.doc.resolve(block.from);
  return {
    focus, slash, style: writing ? styleOf(editor) : 'paragraph', marks: writing ? MARKS.filter(mark => editor.isActive(mark)) : [], link: writing && editor.isActive('link'),
    indent: !!item && can.sinkListItem(item), outdent: !!item && can.liftListItem(item), undo: can.undo(), redo: can.redo(),
    block: block && $block && { type: block.node.type.name === 'heading' ? `h${block.node.attrs.level}` : block.node.type.name, tone: block.node.attrs.tone ?? '', up: $block.index() > 0, down: $block.index() < $block.parent.childCount - 1 },
  };
}

/** How many lines of text start before a position; turning a block into another never reorders lines. */
const linesBefore = (doc: Node, position: number) => { let count = 0; doc.nodesBetween(0, position, node => { if (node.isTextblock) count++; return !node.isTextblock; }); return count; };
const lineStart = (doc: Node, index: number) => { let count = 0, at = 1; doc.descendants((node, pos) => { if (node.isTextblock && count++ === index) at = pos + 1; return !node.isTextblock; }); return at; };

/** Changes the block at the caret, or the picked one, and leaves the caret after the same character. */
function turn(editor: Editor, kind: string) {
  const block = picked(editor), { doc, selection: { $head } } = editor.state;
  const line = block ? linesBefore(doc, block.from) : linesBefore(doc, $head.pos) - 1, offset = $head.parentOffset;
  transformBlock(editor, !block && LISTS.includes(kind as ListKind) && styleOf(editor) === kind ? 'paragraph' : kind);
  if (block) pick(editor, lineStart(editor.state.doc, line));
  else if (kind !== 'details') editor.commands.setTextSelection(lineStart(editor.state.doc, line) + offset);
}

/** Picks up the block at a position: a list row, a table as a whole, anything else as one piece. */
export function pick(editor: Editor, position: number) {
  const { state } = editor, inside = state.doc.nodeAt(position), block = inside?.isBlock && inside.isAtom ? { from: position } : currentBlock(editor, position);
  if (!block || state.doc.nodeAt(block.from)?.type.spec.selectable === false) return;
  holding.add(editor); editor.view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, block.from)));
}
export function release(editor: Editor) {
  const block = picked(editor), { state } = editor; holding.delete(editor);
  if (block) editor.view.dispatch(state.tr.setSelection(Selection.near(block.$from)));
}

/** A copy gets its own identity, and comments stay with the block they were written on. */
const withoutIdentity = (json: unknown) => JSON.parse(JSON.stringify(json, (name, value) => name === 'blockId' || name === 'comments' ? undefined : value));
/** An empty line under the block at the caret. */
function lineBelow(editor: Editor) {
  const { state } = editor, at = currentBlock(editor)?.to ?? state.doc.content.size, tr = state.tr.insert(at, state.schema.nodes.paragraph.create());
  editor.view.dispatch(tr.setSelection(Selection.near(tr.doc.resolve(at), 1)).scrollIntoView());
}
const html = (editor: Editor, node: Node) => { const box = document.createElement('div'); box.append(DOMSerializer.fromSchema(editor.schema).serializeNode(node)); return box.innerHTML; };

function insert(editor: Editor, { kind, image }: Extract<Command, { do: 'insert' }>, askMath: () => void) {
  const slash = slashRange(editor); if (slash) editor.commands.deleteRange(slash);
  const { parent } = editor.state.selection.$from;
  if (picked(editor) || !parent.inlineContent || parent.content.size) lineBelow(editor);
  if (kind === 'image') { if (image) editor.chain().insertContent({ type: 'image', attrs: { src: image.url, alt: image.name } }).run(); }
  else if (kind === 'table') editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
  else if (kind === 'horizontalRule') editor.chain().focus().setHorizontalRule().run();
  else if (kind === 'blockMath') askMath();
  else if (kind !== 'paragraph') transformBlock(editor, kind);
}

/** The address someone typed, or null when it is not one. */
export function linkTo(typed: string): string | null {
  const text = typed.trim(), href = /^(https?|mailto|tel|localflow-note):/i.test(text) ? text : `https://${text}`;
  return URL.canParse(href) && !/\s/.test(text) ? href : null;
}
/** Links the selected words, changes the link at the caret, or writes the address itself. Nothing typed removes the link. */
export function setLink(editor: Editor, typed: string) {
  const chain = editor.chain().extendMarkRange('link'), href = linkTo(typed);
  if (!href) return chain.unsetLink().run();
  return editor.state.selection.empty && !editor.isActive('link') ? editor.commands.insertContent({ type: 'text', text: typed.trim(), marks: [{ type: 'link', attrs: { href } }] }) : chain.setLink({ href }).run();
}

type Host = { askLink(): void; askMath(): void; leave(): void; copy(html: string): void };
/** Runs what a button asked for. Dictation is handled by the surface. */
export function runCommand(editor: Editor, command: Command, host: Host) {
  const block = picked(editor), chain = () => editor.chain().focus(undefined, { scrollIntoView: false });
  switch (command.do) {
    case 'mark': return chain().toggleMark(command.mark).run();
    case 'turn': return turn(editor, command.kind);
    case 'insert': return insert(editor, command, host.askMath);
    case 'indent': case 'outdent': { const item = itemType(editor); return item && chain()[command.do === 'indent' ? 'sinkListItem' : 'liftListItem'](item).run(); }
    case 'undo': return chain().undo().scrollIntoView().run();
    case 'redo': return chain().redo().scrollIntoView().run();
    case 'link': return host.askLink();
    case 'blocks': {
      // The menu listens to what is typed after "/", so the button types one.
      if (slashRange(editor)) return;
      const { $from } = editor.state.selection;
      if (!$from.parent.inlineContent || $from.parent.type.spec.code || $from.parent.content.size) lineBelow(editor);
      return chain().insertContent('/').run();
    }
    case 'dismiss': { const slash = slashRange(editor); return slash && editor.commands.deleteRange(slash); }
    case 'leave': return host.leave();
    case 'release': return release(editor);
  }
  if (!block) return;
  switch (command.do) {
    case 'tone': { const tr = editor.state.tr.setNodeAttribute(block.from, 'tone', command.tone); return editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, block.from))); }
    case 'duplicate': { const copy = editor.schema.nodeFromJSON(withoutIdentity(block.node.toJSON())), tr = editor.state.tr.insert(block.to, copy); return editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, block.to)).scrollIntoView()); }
    case 'delete': { holding.delete(editor); const tr = editor.state.tr.deleteRange(block.from, block.to); return editor.view.dispatch(tr.setSelection(Selection.near(tr.doc.resolve(Math.min(block.from, tr.doc.content.size))))); }
    case 'copy': return host.copy(html(editor, block.node));
    case 'up': return moveBlock(editor, -1);
    case 'down': return moveBlock(editor, 1);
  }
}
