import type { Editor } from '@tiptap/core';
import { settleCaret } from './caret-repair';
import { Fragment, Slice, type Node as ProseNode, type NodeType, type ResolvedPos } from '@tiptap/pm/model';
import { NodeSelection, Selection, SelectionRange, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { ReplaceAroundStep, type Mappable } from '@tiptap/pm/transform';
import { closeHistory } from '@tiptap/pm/history';

// A block is what one can select, drag and turn into something else: a paragraph, a list row with everything below it, a
// toggle, a picture. Lists themselves, columns and the parts of toggles are structure around blocks.
export const isList = (name: string) => name === 'bulletList' || name === 'orderedList' || name === 'taskList';
export const isItem = (name: string) => name === 'listItem' || name === 'taskItem';
const parents = new Set(['doc', 'column', 'detailsContent', 'callout', 'tab', 'aiBlock', 'meetingBlock', 'bulletList', 'orderedList', 'taskList']);

/** Start of the innermost block around a position, or null. */
export function blockAt(doc: ProseNode, position: number): number | null {
  const $pos = doc.resolve(Math.max(0, Math.min(position, doc.content.size)));
  // Directly before a block that has no text, such as a picture.
  if (parents.has($pos.parent.type.name) && $pos.nodeAfter) return isList($pos.nodeAfter.type.name) ? $pos.pos + 1 : $pos.pos;
  for (let depth = $pos.depth; depth > 0; depth--) if (parents.has($pos.node(depth - 1).type.name) && !isList($pos.node(depth).type.name)) return $pos.before(depth);
  if ($pos.nodeBefore && parents.has($pos.parent.type.name)) return isList($pos.nodeBefore.type.name) ? $pos.pos - 1 - $pos.nodeBefore.lastChild!.nodeSize : $pos.pos - $pos.nodeBefore.nodeSize;
  return null;
}
/** Every block in reading order. Blocks inside closed toggles are left out when asked. */
export function allBlocks(doc: ProseNode, visibleOnly = false) {
  const list: number[] = [];
  const visit = (node: ProseNode, start: number) => node.forEach((child, offset) => {
    const pos = start + offset, name = child.type.name;
    if (parents.has(node.type.name) && !isList(name)) list.push(pos);
    if (child.isTextblock || child.isAtom || name === 'table' || name === 'blockquote' || name === 'codeBlock') return;
    if (visibleOnly && name === 'details' && !child.attrs.open) return;
    visit(child, pos + 1);
  });
  visit(doc, 0); return list;
}
const outermost = (doc: ProseNode, positions: number[]) => { const sorted = [...new Set(positions)].sort((a, b) => a - b), kept: number[] = []; let end = -1; for (const pos of sorted) { if (pos < end) continue; const node = doc.nodeAt(pos); if (!node) continue; kept.push(pos); end = pos + node.nodeSize; } return kept; };

class BlockBookmark {
  constructor(readonly positions: number[], readonly anchorBlock: number, readonly headBlock: number) {}
  map(mapping: Mappable) { return new BlockBookmark(this.positions.map(pos => mapping.map(pos, 1)), mapping.map(this.anchorBlock, 1), mapping.map(this.headBlock, 1)); }
  resolve(doc: ProseNode): Selection { return BlockSelection.create(doc, this.positions, this.anchorBlock, this.headBlock) || Selection.near(doc.resolve(Math.min(this.positions[0] ?? 0, doc.content.size))); }
}
/** Whole blocks, also ones that are not next to each other. Copy, cut, delete, undo and drag treat it like any selection. */
export class BlockSelection extends Selection {
  declare visible: boolean;
  constructor(doc: ProseNode, readonly positions: number[], readonly anchorBlock = positions[0], readonly headBlock = positions.at(-1)!) {
    const ranges = positions.map(pos => new SelectionRange(doc.resolve(pos), doc.resolve(pos + doc.nodeAt(pos)!.nodeSize)));
    super(ranges[0].$from, ranges.at(-1)!.$to, ranges);
  }
  static create(doc: ProseNode, positions: number[], anchor?: number, head?: number) {
    const kept = outermost(doc, positions.filter(pos => { if (pos < 0 || pos >= doc.content.size) return false; const $pos = doc.resolve(pos); return Boolean($pos.nodeAfter && !$pos.nodeAfter.isText && parents.has($pos.parent.type.name)); }));
    return kept.length ? new BlockSelection(doc, kept, anchor ?? kept[0], head ?? kept.at(-1)) : null;
  }
  map(doc: ProseNode, mapping: Mappable): Selection {
    const positions = this.positions.flatMap(pos => { const result = mapping.mapResult(pos, 1); return result.deletedAfter ? [] : [result.pos]; });
    return BlockSelection.create(doc, positions, mapping.map(this.anchorBlock, 1), mapping.map(this.headBlock, 1)) || Selection.near(doc.resolve(Math.min(mapping.map(this.from), doc.content.size)));
  }
  content() { return new Slice(Fragment.from(wrapItems(this.positions.map(pos => entryAt(this.$from.doc, pos)))), 0, 0); }
  eq(other: Selection) { return other instanceof BlockSelection && other.positions.length === this.positions.length && other.positions.every((pos, index) => pos === this.positions[index]); }
  replace(tr: Transaction, content = Slice.empty) {
    if (!content.size) { const at = this.positions[0]; removeBlocks(tr, this.positions); tr.setSelection(Selection.near(tr.doc.resolve(Math.min(at, tr.doc.content.size)), at > 0 ? -1 : 1)); return; }
    const entries: Entry[] = []; content.content.forEach(node => { entries.push({ node }); }); const from = tr.mapping.maps.length; insertEntries(tr, this.positions[0], entries); const mapping = tr.mapping.slice(from); removeBlocks(tr, this.positions.map(pos => mapping.map(pos, 1)));
  }
  toJSON() { return { type: 'blocks', positions: this.positions }; }
  static fromJSON(doc: ProseNode, json: { positions: number[] }) { return BlockSelection.create(doc, json.positions) || Selection.atStart(doc); }
  getBookmark() { return new BlockBookmark(this.positions, this.anchorBlock, this.headBlock); }
}
BlockSelection.prototype.visible = false;
try { Selection.jsonID('blocks', BlockSelection); } catch { /* Registered by an earlier copy of this module. */ }

export type Entry = { node: ProseNode; /** the list a row came from */ list?: ProseNode };
const entryAt = (doc: ProseNode, pos: number): Entry => { const $pos = doc.resolve(pos), node = $pos.nodeAfter!; return { node, ...(isItem(node.type.name) ? { list: $pos.parent } : {}) }; };
/** Rows get a list of the kind they came from; neighbours share one. */
function wrapItems(entries: Entry[]) {
  const nodes: ProseNode[] = []; let run: { list?: ProseNode; type: NodeType; items: ProseNode[] } | null = null;
  const flush = () => { if (run) nodes.push(run.type.create(run.list?.type === run.type ? { ...run.list.attrs, blockId: null, comments: [] } : null, run.items)); run = null; };
  for (const { node, list } of entries) {
    if (!isItem(node.type.name)) { flush(); nodes.push(node); continue; }
    const type = node.type.name === 'taskItem' ? node.type.schema.nodes.taskList : list && list.type.name !== 'taskList' ? list.type : node.type.schema.nodes.bulletList;
    if (!run || run.type !== type || (list && run.list && list !== run.list && list.attrs.listStyle !== run.list.attrs.listStyle)) { flush(); run = { list, type, items: [] }; } run.items.push(node);
  }
  flush(); return nodes;
}
const asItem = (node: ProseNode, list: ProseNode): ProseNode | null => {
  const { schema } = list.type, type = list.type.name === 'taskList' ? schema.nodes.taskItem : schema.nodes.listItem;
  if (node.type === type) return node;
  if (isItem(node.type.name)) return type.create(node.attrs, node.content);
  return node.type.name === 'paragraph' ? type.create({ tone: node.attrs.tone, textTone: node.attrs.textTone, blockId: node.attrs.blockId }, node) : null;
};
/** Puts blocks between two others and returns where they start. Lists are split or joined as needed.
 *  Moved blocks take the kind of the list they come to; `exact` keeps every block what it is. */
export function insertEntries(tr: Transaction, position: number, entries: Entry[], exact = false): number[] {
  const $at = tr.doc.resolve(position), { parent } = $at;
  if (isList(parent.type.name)) {
    const items = entries.map(entry => exact && !(isItem(entry.node.type.name) && entry.list?.type === parent.type) ? null : asItem(entry.node, parent));
    if (items.every(Boolean)) { tr.insert(position, items as ProseNode[]); let at = position; return items.map(item => { const start = at; at += item!.nodeSize; return start; }); }
    if ($at.index() === 0) return insertEntries(tr, $at.before(), entries, exact);
    if ($at.index() === parent.childCount) return insertEntries(tr, $at.after(), entries, exact);
    tr.split(position); if (parent.type.name === 'orderedList') { const second = position + 1; tr.setNodeMarkup(second, undefined, { ...parent.attrs, blockId: null, start: (parent.attrs.start || 1) + $at.index() }); }
    return insertEntries(tr, position + 1, entries, exact);
  }
  const nodes = wrapItems(entries), starts: number[] = []; let at = position; tr.insert(position, nodes);
  for (const node of nodes) { if (isList(node.type.name)) { let inside = at + 1; node.forEach(item => { starts.push(inside); inside += item.nodeSize; }); } else starts.push(at); at += node.nodeSize; }
  const end = at, joinAt = (place: number) => { const $place = tr.doc.resolve(place), before = $place.nodeBefore, after = $place.nodeAfter; if (before && after && before.type === after.type && isList(before.type.name) && before.attrs.listStyle === after.attrs.listStyle) { tr.join(place); return true; } return false; };
  if (nodes.length && isList(nodes.at(-1)!.type.name)) joinAt(end);
  if (nodes.length && isList(nodes[0].type.name) && joinAt(position)) return starts.map(start => start - 2);
  return starts;
}
/** Removes blocks together with lists, columns and column groups that would stay empty. */
export function removeBlocks(tr: Transaction, positions: number[]) {
  for (const position of outermost(tr.doc, positions).reverse()) {
    let $pos = tr.doc.resolve(position), node = $pos.nodeAfter; if (!node) continue;
    while ($pos.parent.childCount === 1 && $pos.depth > 0 && isList($pos.parent.type.name)) { $pos = tr.doc.resolve($pos.before()); node = $pos.nodeAfter!; }
    if ($pos.parent.type.name === 'column' && $pos.parent.childCount === 1) {
      const columnAt = $pos.before(), $column = tr.doc.resolve(columnAt), group = $column.parent, groupAt = $column.before(), column = $pos.parent;
      if (group.childCount > 2) { tr.delete(columnAt, columnAt + column.nodeSize); spread(tr, groupAt); }
      else { const other = group.child($column.index() === 0 ? 1 : 0); tr.replaceWith(groupAt, groupAt + group.nodeSize, other.content); }
      continue;
    }
    tr.delete($pos.pos, $pos.pos + node.nodeSize);
  }
}
/** Columns share the width again after one was added or removed. */
const spread = (tr: Transaction, groupAt: number) => { const group = tr.doc.nodeAt(groupAt); if (group?.type.name === 'columns') group.forEach((column, offset) => { if (column.attrs.width) tr.setNodeAttribute(groupAt + 1 + offset, 'width', null); }); };

export type Side = 'before' | 'after' | 'inside' | 'left' | 'right';
export type Target = { pos: number; side: Side };
/** Where blocks dropped "inside" a block go, or null when it cannot hold any. */
export function insideOf(doc: ProseNode, pos: number): number | null {
  const node = doc.nodeAt(pos); if (!node) return null; const name = node.type.name, end = pos + node.nodeSize;
  if (isItem(name)) return end - 1;
  if (name === 'details') return end - 2;
  return ['callout', 'column', 'tab', 'aiBlock', 'meetingBlock'].includes(name) ? end - 1 : null;
}
function place(tr: Transaction, target: Target, entries: Entry[]): number[] | null {
  const doc = tr.doc, { schema } = doc.type; let { pos } = target; let node = doc.nodeAt(pos); if (!node) return null;
  if (target.side === 'before') return insertEntries(tr, pos, entries);
  if (target.side === 'after') return insertEntries(tr, pos + node.nodeSize, entries);
  if (target.side === 'inside') { const at = insideOf(doc, pos); if (at === null) return null; if (node.type.name === 'details' && !node.attrs.open) tr.setNodeAttribute(pos, 'open', true); return insertEntries(tr, at, entries); }
  // To the side: a new column. Rows take their whole list along.
  let $pos = doc.resolve(pos); while ($pos.depth && (isList($pos.parent.type.name) || isItem($pos.parent.type.name))) { pos = $pos.before(); node = $pos.parent; $pos = doc.resolve(pos); }
  const column = schema.nodes.column.create(null, wrapItems(entries)), starts: number[] = [];
  const count = (at: number) => { let inside = at + 1; column.forEach(child => { if (isList(child.type.name)) { let row = inside + 1; child.forEach(item => { starts.push(row); row += item.nodeSize; }); } else starts.push(inside); inside += child.nodeSize; }); return starts; };
  if ($pos.parent.type.name === 'column' || node.type.name === 'columns') {
    let at: number, group: number;
    if (node.type.name === 'columns') { group = pos; at = target.side === 'left' ? pos + 1 : pos + node.nodeSize - 1; } else { const own = $pos.before(); group = doc.resolve(own).before(); at = target.side === 'left' ? own : own + $pos.parent.nodeSize; }
    tr.insert(at, column); spread(tr, group); return count(at);
  }
  if (!parents.has($pos.parent.type.name)) return null;
  const empty = schema.nodes.column.create(null), left = target.side === 'left', slice = new Slice(Fragment.from(schema.nodes.columns.create(null, left ? [column, empty] : [empty, column])), 0, 0), gap = left ? 1 + column.nodeSize + 1 : 2;
  tr.step(new ReplaceAroundStep(pos, pos + node.nodeSize, pos, pos + node.nodeSize, slice, gap, true)); return count(left ? pos + 1 : pos + 1 + 2 + node.nodeSize);
}
/** Moves (or copies) blocks to another place in the page. */
export function moveBlocks(state: EditorState, positions: number[], target: Target, copy = false): Transaction | null {
  const kept = outermost(state.doc, positions), { tr } = state;
  if (!copy && kept.some(pos => { const end = pos + state.doc.nodeAt(pos)!.nodeSize; return target.pos > pos && target.pos < end || target.pos === pos && (kept.length === 1 || target.side === 'inside'); })) return null;
  const entries = kept.map(pos => entryAt(state.doc, pos)).map(entry => copy ? { ...entry, node: withoutIdentity(entry.node) } : entry);
  const starts = place(tr, target, entries); if (!starts) return null;
  const steps = tr.mapping.maps.length; if (!copy) removeBlocks(tr, kept.map(pos => tr.mapping.map(pos, 1)));
  const rest = tr.mapping.slice(steps), selection = BlockSelection.create(tr.doc, starts.map(start => rest.map(start, 1))); if (selection) tr.setSelection(selection);
  return tr;
}
/** Copies are new blocks: links and comments stay with the original. */
export function withoutIdentity(node: ProseNode): ProseNode {
  const content: ProseNode[] = []; node.forEach(child => { content.push(withoutIdentity(child)); });
  const marks = node.marks.filter(mark => mark.type.name !== 'comment');
  if (node.isText) return node.mark(marks);
  return node.type.create({ ...node.attrs, ...(node.attrs.blockId ? { blockId: null } : {}), ...(node.attrs.comments?.length ? { comments: [] } : {}) }, content, marks);
}

/** The blocks an action applies to: the selected ones, those under selected text, or the one with the caret. */
export function targetBlocks(state: EditorState): number[] {
  const { selection, doc } = state;
  if (selection instanceof BlockSelection) return selection.positions;
  if (selection instanceof NodeSelection && !selection.node.isInline) { const at = blockAt(doc, selection.from); return at === null ? [] : [at]; }
  const first = blockAt(doc, selection.from), last = selection.empty ? first : blockAt(doc, Math.max(selection.from, selection.to - ($atStart(selection.$to) ? 1 : 0)));
  if (first === null || last === null || first === last) return first === null ? [] : [first];
  return outermost(doc, allBlocks(doc).filter(pos => pos >= first && pos <= last));
}
const $atStart = ($pos: ResolvedPos) => $pos.parentOffset === 0;
export function selectBlocks(editor: Editor, positions: number[], anchor?: number, head?: number) { const selection = BlockSelection.create(editor.state.doc, positions, anchor, head); if (selection) editor.view.dispatch(editor.state.tr.setSelection(selection).setMeta('addToHistory', false)); return Boolean(selection); }
/** Shift with arrows or click: everything between the first and the last block. */
export function extendBlocks(editor: Editor, anchor: number, head: number) { const [from, to] = anchor < head ? [anchor, head] : [head, anchor]; return selectBlocks(editor, allBlocks(editor.state.doc, true).filter(pos => pos >= from && pos <= to), anchor, head); }

/** Every block action is one step to undo. */
const commit = (editor: Editor, tr: Transaction) => editor.view.dispatch(closeHistory(tr.scrollIntoView()));
/** Up or down past the neighbour; at the end of a toggle, column or nested list one level out. */
export function shiftBlocks(editor: Editor, direction: -1 | 1) {
  const { state } = editor, positions = targetBlocks(state); if (!positions.length) return false;
  const edge = direction < 0 ? positions[0] : positions.at(-1)!, $edge = state.doc.resolve(edge), node = $edge.nodeAfter!, caret = state.selection instanceof TextSelection ? { from: state.selection.from - positions[0], to: state.selection.to - positions[0] } : null;
  let target: Target | null = null; const sibling = direction < 0 ? $edge.nodeBefore : state.doc.resolve(edge + node.nodeSize).nodeAfter;
  if (sibling) target = { pos: direction < 0 ? edge - sibling.nodeSize : edge + node.nodeSize, side: direction < 0 ? 'before' : 'after' };
  else for (let depth = $edge.depth; depth > 0; depth--) {
    const around = $edge.node(depth).type.name; if (around === 'column' || around === 'tab') return false;
    if (isList(around) && depth === 1 || isList(around) && !isItem($edge.node(depth - 1).type.name)) { const at = $edge.before(depth), $list = state.doc.resolve(at), next = direction < 0 ? $list.nodeBefore : state.doc.resolve($edge.after(depth)).nodeAfter; if (next) target = { pos: direction < 0 ? at - next.nodeSize : $edge.after(depth), side: direction < 0 ? 'before' : 'after' }; break; }
    if (isItem(around) || around === 'details' || around === 'callout' || around === 'aiBlock' || around === 'meetingBlock') { target = { pos: $edge.before(depth), side: direction < 0 ? 'before' : 'after' }; break; }
  }
  if (target && isList(state.doc.nodeAt(target.pos)!.type.name) && isItem(node.type.name)) { const list = state.doc.nodeAt(target.pos)!; target = direction < 0 ? { pos: target.pos + list.nodeSize - 1 - list.lastChild!.nodeSize, side: 'after' } : { pos: target.pos + 1, side: 'before' }; }
  const tr = target && moveBlocks(state, positions, target); if (!tr) return false;
  if (caret && tr.selection instanceof BlockSelection) { const start = tr.selection.positions[0]; tr.setSelection(TextSelection.between(tr.doc.resolve(Math.min(start + caret.from, tr.doc.content.size)), tr.doc.resolve(Math.min(start + caret.to, tr.doc.content.size)))); }
  commit(editor, tr); return true;
}
export function duplicateBlocks(editor: Editor) {
  const { state } = editor, positions = targetBlocks(state); if (!positions.length) return false; const last = positions.at(-1)!;
  const tr = moveBlocks(state, positions, { pos: last, side: 'after' }, true); if (!tr) return false; commit(editor, tr); return true;
}
export function deleteBlocks(editor: Editor) {
  const { state } = editor, positions = targetBlocks(state); if (!positions.length) return false; const { tr } = state;
  removeBlocks(tr, positions); if (!tr.doc.childCount) tr.insert(0, state.schema.nodes.paragraph.create()); tr.setSelection(Selection.near(tr.doc.resolve(Math.min(positions[0], tr.doc.content.size)), -1)); commit(editor, tr); editor.view.focus(); return true;
}
export function setBlockAttribute(editor: Editor, name: string, value: unknown) {
  const { tr, doc } = editor.state; for (const pos of targetBlocks(editor.state)) { const node = doc.nodeAt(pos)!; if (name in (node.type.spec.attrs || {})) tr.setNodeAttribute(pos, name, value); }
  if (tr.docChanged) editor.view.dispatch(closeHistory(tr)); return tr.docChanged;
}

type Parts = { inline: Fragment; children: ProseNode[] };
function partsOf(node: ProseNode): Parts | null {
  const rest = (from: ProseNode, skip: number) => { const list: ProseNode[] = []; from.forEach((child, _offset, index) => { if (index >= skip) list.push(child); }); return list; };
  switch (node.type.name) {
    case 'paragraph': case 'heading': return { inline: node.content, children: [] };
    case 'codeBlock': return { inline: node.content, children: [] };
    case 'blockMath': return { inline: node.attrs.latex ? Fragment.from(node.type.schema.text(node.attrs.latex)) : Fragment.empty, children: [] };
    case 'details': return { inline: node.child(0).content, children: rest(node.child(1), 0).filter((child, _index, all) => all.length > 1 || child.content.size > 0 || child.isAtom) };
    case 'listItem': case 'taskItem': case 'blockquote': case 'callout': { const first = node.firstChild; return first && ['paragraph', 'heading'].includes(first.type.name) ? { inline: first.content, children: rest(node, 1) } : { inline: Fragment.empty, children: rest(node, 0) }; }
    default: return null;
  }
}
const plainText = (fragment: Fragment, children: ProseNode[]) => [fragment.textBetween(0, fragment.size, '\n', leaf => leaf.type.name === 'hardBreak' ? '\n' : leaf.attrs.latex || ''), ...children.map(child => child.textBetween(0, child.content.size, '\n', '\n'))].filter((line, index) => index === 0 || line).join('\n');

/** Turns every target block into `kind`: paragraph, h1–h6, bulletList, orderedList, taskList, details, toggle1–4, blockquote, callout, codeBlock, blockMath or columns2–5. */
export function turnBlocks(editor: Editor, kind: string): boolean {
  const { state } = editor, { schema, doc } = state, positions = targetBlocks(state), { nodes } = schema; if (!positions.length) return false;
  const text = state.selection instanceof TextSelection ? state.selection : null; let taken = positions;
  if (/^columns\d$/.test(kind)) {
    const count = Number(kind.slice(7)), $first = doc.resolve(positions[0]);
    if ($first.nodeAfter?.type.name === 'columns' && positions.length === 1) return false;
    const entries = wrapItems(positions.map(pos => entryAt(doc, pos))), groups: ProseNode[][] = Array.from({ length: count }, () => []); entries.forEach((node, index) => groups[entries.length === 1 ? 0 : Math.min(count - 1, Math.floor(index * count / Math.max(count, entries.length)))].push(node));
    const { tr } = state, columns = nodes.columns.create(null, groups.map(group => nodes.column.create(null, group.length ? group : nodes.paragraph.create()))), [start] = insertEntries(tr, positions[0], [{ node: columns }], true); removeBlocks(tr, positions.map(pos => tr.mapping.map(pos, 1)));
    tr.setSelection(Selection.near(tr.doc.resolve(start + 2))); commit(editor, tr); return true;
  }
  const level = /^(?:h|toggle)([1-6])$/.exec(kind) ? Number(kind.at(-1)) : 0, same = (node: ProseNode, list?: ProseNode) => kind === node.type.name && !['details'].includes(kind) || kind === `h${node.attrs.level}` && node.type.name === 'heading' || isItem(node.type.name) && list?.type.name === kind;
  // Asking for what it already is turns it back into text, as the same command twice does everywhere.
  const back = positions.every(pos => { const entry = entryAt(doc, pos); return same(entry.node, entry.list) && kind !== 'paragraph'; }); if (back) return turnBlocks(editor, 'paragraph');
  const build = (node: ProseNode): Entry[] | null => {
    const parts = partsOf(node), kept = { blockId: node.attrs.blockId, comments: node.attrs.comments, tone: node.attrs.tone, textTone: node.attrs.textTone, textAlign: node.attrs.textAlign };
    if (!parts) { if (kind === 'callout' && nodes.callout.validContent(Fragment.from(node))) return [{ node: nodes.callout.create({ icon: '💡' }, node) }]; if (kind === 'blockquote') return [{ node: nodes.blockquote.create(null, node) }]; if (kind === 'details' || kind.startsWith('toggle')) return [{ node: nodes.details.create({ open: true }, [nodes.detailsSummary.create({ level: level || null }), nodes.detailsContent.create(null, node)]) }]; return null; }
    const clean = node.type.name === 'codeBlock' ? codeInline(parts.inline) : parts.inline, children = parts.children, paragraph = (attrs: object | null = null) => nodes.paragraph.create(attrs, clean);
    if (kind === 'paragraph') return [{ node: paragraph(kept) }, ...children.map(node => ({ node }))];
    if (kind[0] === 'h' && level) return [{ node: nodes.heading.create({ ...kept, level }, clean) }, ...children.map(node => ({ node }))];
    if (kind === 'bulletList' || kind === 'orderedList') return [{ node: nodes.listItem.create(kept, [paragraph(), ...children]), list: nodes[kind].create() }];
    if (kind === 'taskList') return [{ node: nodes.taskItem.create(kept, [paragraph(), ...children]), list: nodes.taskList.create() }];
    if (kind === 'blockquote') return [{ node: nodes.blockquote.create(kept, [paragraph(), ...children]) }];
    if (kind === 'callout') return [{ node: nodes.callout.create({ icon: '💡', ...kept }, [paragraph(), ...children]) }];
    if (kind === 'codeBlock') { const code = plainText(parts.inline, children); return [{ node: nodes.codeBlock.create({ blockId: kept.blockId }, code ? schema.text(code) : null) }]; }
    if (kind === 'blockMath') return [{ node: nodes.blockMath.create({ latex: plainText(parts.inline, children), blockId: kept.blockId }) }];
    if (kind === 'details' || kind.startsWith('toggle')) return [{ node: nodes.details.create({ open: true, ...kept }, [nodes.detailsSummary.create({ level: level || null }, clean), nodes.detailsContent.create(null, children.length ? children : nodes.paragraph.create())]) }];
    return null;
  };
  // A heading that becomes a toggle takes its section along, up to the next heading of its size.
  let section: ProseNode[] = [];
  if (level && kind.startsWith('toggle') && positions.length === 1) { const $pos = doc.resolve(positions[0]), node = $pos.nodeAfter!; if (node.type.name === 'heading') { let at = positions[0] + node.nodeSize; for (let index = $pos.index() + 1; index < $pos.parent.childCount; index++) { const next = $pos.parent.child(index); if (next.type.name === 'heading' && next.attrs.level <= node.attrs.level || next.type.name === 'details' && next.child(0).attrs.level && next.child(0).attrs.level <= node.attrs.level) break; section.push(next); taken = [...taken, at]; at += next.nodeSize; } } }
  // The other way round: the section comes out again.
  const made = positions.map(pos => build(doc.nodeAt(pos)!)); if (made.some(entry => !entry)) return false;
  if (section.length) { const toggle = made[0]![0].node; made[0]![0] = { node: toggle.type.create(toggle.attrs, [toggle.child(0), nodes.detailsContent.create(null, section)]) }; }
  const { tr } = state; let caret = -1; const starts: number[] = [];
  // From the end, so earlier positions stay valid; neighbours are replaced together to share one list.
  const runs: { positions: number[]; entries: Entry[] }[] = [];
  positions.forEach((pos, index) => { const run = runs.at(-1), last = run?.positions.at(-1); if (run && last !== undefined && last + doc.nodeAt(last)!.nodeSize === pos) { run.positions.push(pos); run.entries.push(...made[index]!); } else runs.push({ positions: [pos], entries: [...made[index]!] }); });
  for (const run of [...runs].reverse()) { const from = tr.mapping.maps.length, placed = insertEntries(tr, run.positions[0], run.entries, true), mapping = tr.mapping.slice(from), after = tr.mapping.maps.length; const doomed = (runs.length === 1 ? taken : run.positions).map(pos => mapping.map(pos, 1)); if (section.length) { const first = Math.min(...doomed), $first = tr.doc.resolve(first); tr.delete(first, first + $first.nodeAfter!.nodeSize + section.reduce((sum, node) => sum + node.nodeSize, 0)); } else removeBlocks(tr, doomed); const later = tr.mapping.slice(after); starts.unshift(...placed.map(start => later.map(start, 1))); if (run === runs[0]) caret = later.map(placed[0], 1); }
  if (text && positions.length === 1) {
    const offset = Math.min(text.$from.parentOffset, 1e9), node = tr.doc.nodeAt(caret); let inside = -1; if (node?.isTextblock) inside = caret + 1; else node?.descendants((child, at) => { if (inside < 0 && child.isTextblock) inside = caret + 2 + at; return inside < 0; });
    if (inside >= 0) { const size = tr.doc.resolve(inside).parent.content.size, length = text.to - text.from; tr.setSelection(TextSelection.create(tr.doc, inside + Math.min(offset, size), inside + Math.min(offset + length, size))); } else tr.setSelection(Selection.near(tr.doc.resolve(caret)));
  } else { const selection = BlockSelection.create(tr.doc, starts); if (selection) tr.setSelection(selection); }
  commit(editor, tr); editor.view.focus(); return true;
}
/** Lines of code become line breaks in normal text. */
const codeInline = (fragment: Fragment) => { const nodes: ProseNode[] = []; fragment.forEach(node => { (node.text || '').split('\n').forEach((line, index) => { if (index) nodes.push(node.type.schema.nodes.hardBreak.create()); if (line) nodes.push(node.type.schema.text(line)); }); }); return Fragment.from(nodes); };

/** Tab: into the block above when it can hold others. */
export function nestBlocks(editor: Editor) {
  const { state } = editor, positions = targetBlocks(state), $first = positions.length && state.doc.resolve(positions[0]), before = $first && $first.nodeBefore; if (!$first || !before) return false;
  let target = positions[0] - before.nodeSize, host = before; if (isList(before.type.name) && !isList($first.parent.type.name)) { target = positions[0] - 1 - before.lastChild!.nodeSize; host = before.lastChild!; }
  if (!isItem(host.type.name) && host.type.name !== 'details') return false;
  return keepCaret(editor, positions, moveBlocks(state, positions, { pos: target, side: 'inside' }));
}
/** Shift+Tab: out of the list row, toggle or callout around it. */
export function unnestBlocks(editor: Editor) {
  const { state } = editor, positions = targetBlocks(state); if (!positions.length) return false; const $first = state.doc.resolve(positions[0]);
  for (let depth = $first.depth; depth > 0; depth--) { const name = $first.node(depth).type.name; if (['column', 'tab'].includes(name)) return false; if (isItem(name) || ['details', 'callout', 'aiBlock', 'meetingBlock'].includes(name)) return keepCaret(editor, positions, moveBlocks(state, positions, { pos: $first.before(depth), side: 'after' })); }
  // A row of an outer list becomes text.
  return isItem($first.nodeAfter!.type.name) ? turnBlocks(editor, 'paragraph') : false;
}
function keepCaret(editor: Editor, positions: number[], tr: Transaction | null) {
  if (!tr) return false; const { selection } = editor.state;
  if (selection instanceof TextSelection && tr.selection instanceof BlockSelection) { const moved = tr.selection.positions[0], wrap = tr.doc.nodeAt(moved)!.nodeSize - editor.state.doc.nodeAt(positions[0])!.nodeSize, shift = moved - positions[0] + Math.max(0, wrap / 2); tr.setSelection(TextSelection.between(tr.doc.resolve(Math.min(selection.anchor + shift, tr.doc.content.size)), tr.doc.resolve(Math.min(selection.head + shift, tr.doc.content.size)))); }
  commit(editor, tr); return true;
}

const emptyText = (node: ProseNode) => node.type.name === 'paragraph' && !node.content.size;
/** New blocks go in place of an empty line, otherwise below the current block. The caret lands inside them, or below a picture. */
export function insertBlocks(editor: Editor, content: ProseNode[], side: 'after' | 'before' = 'after') {
  const { state } = editor, { tr } = state, [at] = targetBlocks(state).slice(-1), current = at === undefined ? null : state.doc.nodeAt(at)!, entries = content.flatMap((node): Entry[] => { if (!isList(node.type.name)) return [{ node }]; const items: Entry[] = []; node.forEach(item => { items.push({ node: item, list: node }); }); return items; });
  const replace = current && (emptyText(current) || isItem(current.type.name) && current.childCount === 1 && emptyText(current.child(0)) && !entries.some(entry => isItem(entry.node.type.name)));
  const starts = insertEntries(tr, at === undefined ? state.doc.content.size : replace || side === 'before' ? at : at + current!.nodeSize, entries, true), steps = tr.mapping.maps.length;
  if (replace) removeBlocks(tr, [state.selection instanceof BlockSelection ? tr.mapping.map(at!, 1) : tr.mapping.map(at!, 1)]);
  const start = tr.mapping.slice(steps).map(starts[0], 1), node = tr.doc.nodeAt(start); if (!node) return false; let inside = -1;
  if (node.isTextblock) inside = start + 1; else if (!node.isAtom) node.descendants((child, offset) => { if (inside < 0 && child.isTextblock) inside = start + 2 + offset; return inside < 0; });
  if (inside >= 0) tr.setSelection(TextSelection.create(tr.doc, inside));
  else { const end = tr.mapping.slice(steps).map(starts.at(-1)!, 1), after = end + (tr.doc.nodeAt(end)?.nodeSize || 0), $after = tr.doc.resolve(after); if (!$after.nodeAfter?.isTextblock) tr.insert(after, state.schema.nodes.paragraph.create()); tr.setSelection(TextSelection.create(tr.doc, after + 1)); }
  commit(editor, tr); editor.view.focus(); if (content.some(node => node.isAtom && !node.isInline)) settleCaret(editor.view); return true;
}
/** Blocks that take a moment to make, such as a new or linked database: they go where the caret was when they were
 *  asked for, and what is typed meanwhile stays below them, with the caret where it is. */
export async function insertBlocksLater(editor: Editor, make: () => Promise<ProseNode[] | null | undefined>) {
  const { state } = editor, [first] = targetBlocks(state).slice(-1), block = first === undefined ? null : state.doc.nodeAt(first);
  let at = first ?? -1; const empty = Boolean(block && emptyText(block)), follow = ({ transaction }: { transaction: Transaction }) => { if (at >= 0) { const mapped = transaction.mapping.mapResult(at, 1); at = mapped.deleted ? -1 : mapped.pos; } };
  editor.on('transaction', follow);
  try {
    const content = await make(); if (!content?.length || editor.isDestroyed) return false;
    const now = editor.state, current = at >= 0 ? now.doc.nodeAt(at) : null;
    if (!current || (empty && emptyText(current))) { if (current) editor.commands.setTextSelection(at + 1); return insertBlocks(editor, content); }
    const tr = now.tr; insertEntries(tr, empty ? at : at + current.nodeSize, content.map(node => ({ node })), true); commit(editor, tr); return true;
  } finally { editor.off('transaction', follow); }
}
/** An empty line below (or above) a block, with the caret. */
export function insertLine(editor: Editor, pos: number, above = false) {
  const { tr, doc, schema } = editor.state, node = doc.nodeAt(pos); if (!node) return; const item = isItem(node.type.name), line = item ? node.type.create(node.type.name === 'taskItem' ? { checked: false } : null, schema.nodes.paragraph.create()) : schema.nodes.paragraph.create(), at = above ? pos : pos + node.nodeSize;
  tr.insert(at, line); tr.setSelection(TextSelection.create(tr.doc, at + (item ? 2 : 1))); commit(editor, tr); editor.view.focus();
}
