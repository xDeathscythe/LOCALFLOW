import { Extension, InputRule, type Editor } from '@tiptap/core';
import { NodeSelection, Plugin, PluginKey, Selection, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as ProseNode } from '@tiptap/pm/model';
import { allBlocks, blockAt, BlockSelection, deleteBlocks, duplicateBlocks, extendBlocks, insertBlocks, isItem, nestBlocks, removeBlocks, selectBlocks, shiftBlocks, targetBlocks, turnBlocks, unnestBlocks } from './block-ops';
import { bridgeOf, openPage } from './bridge';
import { applyColor, lastColor } from './colors';
import { emojiNow, loadEmoji, rememberEmoji, searchEmoji, withTone, type Emoji } from './emoji';
import { customEmojiNow, loadCustomEmoji } from './custom-emoji';
import { isMac } from './platform';
import { repairCaret } from './caret-repair';

/** Opens every toggle of the page, or closes all when all are open. */
export function toggleAll(editor: Editor) {
  const { tr, doc } = editor.state, toggles: { pos: number; open: boolean }[] = []; doc.descendants((node, pos) => { if (node.type.name === 'details') toggles.push({ pos, open: Boolean(node.attrs.open) }); return !node.isTextblock; });
  if (!toggles.length) return false; const open = toggles.some(toggle => !toggle.open); for (const { pos } of toggles) tr.setNodeAttribute(pos, 'open', open); editor.view.dispatch(tr.setMeta('addToHistory', false)); return true;
}
/** Cmd/Ctrl+Enter does what a click on the block would. */
function activate(editor: Editor) {
  const { state } = editor, $from = state.selection.$from; let node: ProseNode | null = null, pos = -1;
  if (state.selection instanceof NodeSelection) { node = state.selection.node; pos = state.selection.from; } else [pos] = targetBlocks(state).concat(-1);
  node ||= pos >= 0 ? state.doc.nodeAt(pos) : null; if (!node) return false;
  if (node.type.name === 'taskItem') { editor.view.dispatch(state.tr.setNodeAttribute(pos, 'checked', !node.attrs.checked)); return true; }
  if (node.type.name === 'details') { editor.view.dispatch(state.tr.setNodeAttribute(pos, 'open', !node.attrs.open).setMeta('addToHistory', false)); return true; }
  if (node.type.name === 'pageLink') { openPage(editor, node.attrs.id); return true; }
  if (node.type.name === 'image') { editor.view.dom.dispatchEvent(new CustomEvent('note-view-image', { detail: pos })); return true; }
  if (node.type.name === 'buttonBlock') { (editor.view.nodeDOM(pos) as HTMLElement | null)?.querySelector<HTMLElement>('.noteButton')?.click(); return true; }
  const near = [$from.nodeBefore, $from.nodeAfter].find(value => value?.type.name === 'mention' && value.attrs.kind === 'page'); if (near) { openPage(editor, near.attrs.id); return true; }
  return false;
}
function selectAround(editor: Editor) { const { state } = editor; if (state.selection instanceof BlockSelection) return false; const positions = targetBlocks(state); return positions.length > 0 && selectBlocks(editor, positions); }
function selectAll(editor: Editor) {
  const { state } = editor, { selection, doc } = state; if (bridgeOf(editor).simple) return false;
  const { $from, $to } = selection;
  if (selection instanceof TextSelection && $from.sameParent($to) && $from.parent.content.size && (selection.from > $from.start() || selection.to < $from.end())) { editor.view.dispatch(state.tr.setSelection(TextSelection.create(doc, $from.start(), $from.end()))); return true; }
  // The next steps: the blocks of this place, then the whole page.
  const [first] = targetBlocks(state); if (first !== undefined && !(selection instanceof BlockSelection)) { const $first = doc.resolve(first); if ($first.depth && !['bulletList', 'orderedList', 'taskList'].includes($first.parent.type.name) || $first.depth > 1) { const start = $first.start(), siblings: number[] = []; $first.parent.forEach((_child, offset) => { siblings.push(start + offset); }); if (siblings.length > 1) return selectBlocks(editor, siblings); } }
  const all: number[] = []; doc.forEach((node, offset) => { if (['bulletList', 'orderedList', 'taskList'].includes(node.type.name)) node.forEach((_item, inside) => { all.push(offset + 1 + inside); }); else all.push(offset); }); return selectBlocks(editor, all);
}
const caretInside = (doc: ProseNode, pos: number, end = true) => { const node = doc.nodeAt(pos)!; let found = -1; if (node.isTextblock) found = end ? pos + 1 + node.content.size : pos + 1; else node.descendants((child, offset) => { if (found < 0 && child.isTextblock) found = pos + 2 + offset + (end ? child.content.size : 0); return found < 0; }); return found; };

/** Keys while whole blocks are selected. */
function blockKeys(editor: Editor, event: KeyboardEvent): boolean {
  const { state } = editor, selection = state.selection as BlockSelection, mod = isMac ? event.metaKey : event.ctrlKey, up = event.key === 'ArrowUp';
  if ((up || event.key === 'ArrowDown') && !mod && !event.altKey) {
    const blocks = allBlocks(state.doc, true), at = blocks.indexOf(event.shiftKey ? selection.headBlock : up ? selection.positions[0] : selection.positions.at(-1)!);
    let next = blocks[at + (up ? -1 : 1)];
    if (!event.shiftKey && !up) { const end = selection.positions.at(-1)! + state.doc.nodeAt(selection.positions.at(-1)!)!.nodeSize; void end; }
    if (next === undefined) next = blocks[at]; if (event.shiftKey) extendBlocks(editor, selection.anchorBlock, next); else selectBlocks(editor, [next]);
    editor.view.dispatch(editor.state.tr.scrollIntoView()); return true;
  }
  if (event.key === 'Escape') { const caret = caretInside(state.doc, selection.positions[0]); if (caret >= 0) editor.view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, caret))); else editor.view.dispatch(state.tr.setSelection(Selection.near(state.doc.resolve(selection.to)))); return true; }
  if (event.key === 'Enter' && !mod) { const node = state.doc.nodeAt(selection.positions[0])!; if (node.type.name === 'pageLink') { openPage(editor, node.attrs.id); return true; } const caret = caretInside(state.doc, selection.positions[0]); if (caret >= 0) editor.view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, caret)).scrollIntoView()); return true; }
  if (event.key === 'Backspace' || event.key === 'Delete') return editor.isEditable ? deleteBlocks(editor) : true;
  if (event.key === ' ' && state.doc.nodeAt(selection.positions[0])?.type.name === 'image') { editor.view.dom.dispatchEvent(new CustomEvent('note-view-image', { detail: selection.positions[0] })); return true; }
  // Letters do not replace whole blocks by accident.
  return event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey;
}
const hints: Record<string, string> = { paragraph: 'Write, or press / for blocks', detailsSummary: 'Toggle', codeBlock: '' };
const hint = (node: ProseNode, parent: ProseNode | null) => node.type.name === 'heading' ? `Heading ${node.attrs.level}` : node.type.name === 'detailsSummary' && node.attrs.level ? `Toggle heading ${node.attrs.level}` : parent && isItem(parent.type.name) ? parent.type.name === 'taskItem' ? 'To-do' : 'List' : parent?.type.name === 'blockquote' ? 'Empty quote' : parent?.type.name === 'detailsContent' ? 'Empty toggle' : hints[node.type.name] ?? '';

export const BlockKeys = Extension.create({
  name: 'blockKeys', priority: 1000,
  // The emoji list loads with the first page, so that :smile: turns into the emoji as it is typed.
  onCreate() { emojiNow(); },
  addKeyboardShortcuts() {
    const { editor } = this, bridge = () => bridgeOf(editor), command = (name: Parameters<NonNullable<ReturnType<typeof bridgeOf>['command']>>[0]) => () => { const { command: run } = bridge(); if (!run) return false; run(name); return true; };
    const kinds = ['paragraph', 'h1', 'h2', 'h3', 'taskList', 'bulletList', 'orderedList', 'details', 'codeBlock'], turn = isMac ? 'Mod-Alt-' : 'Mod-Shift-';
    const inTable = () => editor.isActive('table'), indent = (run: (editor: Editor) => boolean) => () => { if (inTable() || editor.isActive('codeBlock')) return false; const [at] = targetBlocks(editor.state), node = at === undefined ? null : editor.state.doc.nodeAt(at); if (node && isItem(node.type.name) && !(editor.state.selection instanceof BlockSelection)) return run === nestBlocks ? editor.commands.sinkListItem(node.type.name) || true : editor.commands.liftListItem(node.type.name) || run(editor) || true; run(editor); return true; };
    return {
      ...Object.fromEntries(kinds.map((kind, number) => [`${turn}${number}`, () => turnBlocks(editor, kind)])), [`${turn}9`]: command('page'),
      'Mod-Shift-m': command('comment'), 'Mod-/': command('menu'), 'Mod-k': () => editor.state.selection.empty ? false : command('link')(), 'Mod-Shift-e': command('math'), 'Mod-j': command('ai'), 'Mod-f': command('find'), 'Alt-Shift-l': command('copy-link'),
      'Mod-Shift-p': () => editor.state.selection instanceof BlockSelection ? command('move')() : false,
      'Mod-Shift-s': () => editor.commands.toggleStrike(), 'Mod-Shift-x': () => editor.commands.toggleStrike(), 'Mod-Shift-h': () => applyColor(editor, lastColor()),
      'Mod-d': () => duplicateBlocks(editor), 'Mod-Shift-ArrowUp': () => { shiftBlocks(editor, -1); return true; }, 'Mod-Shift-ArrowDown': () => { shiftBlocks(editor, 1); return true; }, 'Mod-Alt-t': () => toggleAll(editor), 'Mod-Enter': () => activate(editor),
      'Mod-a': () => selectAll(editor), Escape: () => selectAround(editor), Tab: indent(nestBlocks), 'Shift-Tab': indent(unnestBlocks),
      Space: () => { const { selection, doc } = editor.state; if (selection instanceof NodeSelection && selection.node.type.name === 'image') { editor.view.dom.dispatchEvent(new CustomEvent('note-view-image', { detail: selection.from })); return true; } void doc; const { $from, empty } = selection; if (!empty || $from.parent.type.name !== 'paragraph' || $from.parent.content.size || bridge().simple || $from.depth > 1 && !['column', 'detailsContent', 'callout', 'tab'].includes($from.node(-1).type.name)) return false; return command('ai')(); },
      // An empty special line becomes text before it is removed.
      Backspace: () => {
        const { selection, doc } = editor.state, { $from } = selection; if (!selection.empty || $from.parentOffset || inTable()) return false; const at = blockAt(doc, $from.pos); if (at === null) return false; const node = doc.nodeAt(at)!;
        if (['heading', 'blockquote', 'callout'].includes(node.type.name) && (node.isTextblock || $from.index(-1) === 0 && $from.before() === at + 1)) return turnBlocks(editor, 'paragraph');
        if (isItem(node.type.name) && $from.before() === at + 1) return turnBlocks(editor, 'paragraph');
        const $at = doc.resolve(at), before = $at.nodeBefore;
        // Pictures and other blocks without text are selected first, not deleted.
        if (node.type.name === 'paragraph' && before && (before.isAtom || ['columns', 'tabs', 'table', 'codeBlock'].includes(before.type.name))) { const { tr } = editor.state; if (!node.content.size && $at.parent.childCount > 1 && $at.index() < $at.parent.childCount - 1) { removeBlocks(tr, [at]); } const selected = BlockSelection.create(tr.doc, [at - before.nodeSize]); if (selected) tr.setSelection(selected); editor.view.dispatch(tr); return true; }
        return false;
      },
    };
  },
  addInputRules() {
    const { editor } = this, line = (find: RegExp, kind: string | ((match: RegExpMatchArray) => string)) => new InputRule({ find, handler: ({ state, range, match, chain }) => {
      const { $from } = state.selection; if ($from.parent.type.name === 'detailsSummary') { const name = typeof kind === 'string' ? kind : kind(match); if (!/^h[1-4]$/.test(name)) return null; chain().deleteRange(range).updateAttributes('detailsSummary', { level: Number(name[1]) }).run(); return; }
      if (!['paragraph', 'heading'].includes($from.parent.type.name)) return null; const name = typeof kind === 'string' ? kind : kind(match), heading = $from.parent.type.name === 'heading' ? $from.parent.attrs.level : 0;
      if (heading && name !== 'details') return null;
      chain().deleteRange(range).command(({ tr, dispatch }) => { if (dispatch) queueMicrotask(() => { void tr; turnBlocks(editor, heading ? `toggle${Math.min(4, heading)}` : name); }); return true; }).run();
    } });
    const replace = (find: RegExp, text: string) => new InputRule({ find, handler: ({ state, range }) => { if (state.selection.$from.parent.type.spec.code) return null; state.tr.insertText(text, range.from, range.to); } });
    return [
      line(/^>\s$/, 'details'), line(/^(#{1,4})\s$/, match => `h${match[1].length}`), line(/^\[\s?\]\s$/, 'taskList'), line(/^[ai]\.\s$/, 'orderedList'),
      // [x] makes a finished to-do.
      new InputRule({ find: /^\[[xX]\]\s$/, handler: ({ range, chain }) => { chain().deleteRange(range).command(({ dispatch }) => { if (dispatch) queueMicrotask(() => { turnBlocks(editor, 'taskList'); const [at] = targetBlocks(editor.state); if (at !== undefined && editor.state.doc.nodeAt(at)?.type.name === 'taskItem') editor.view.dispatch(editor.state.tr.setNodeAttribute(at, 'checked', true)); }); return true; }).run(); } }),
      // :smile: becomes the emoji; before the list is loaded, a moment later.
      new InputRule({ find: /(?:^|[^\p{L}\p{N}:/]):([\w+-]{2,40}):$/u, handler: ({ state, range, match }) => {
        const name = match[1], from = range.to - name.length - 1, custom = customEmojiNow(), known = emojiNow();
        const own = custom?.find(emoji => emoji.name === name.toLowerCase());
        if (own && state.schema.nodes.pageIcon) { state.tr.replaceWith(from, range.to, state.schema.nodes.pageIcon.create({ src: own.icon, alt: `:${own.name}:` })); return; }
        const pick = (emojis: Emoji[]) => { const [found] = searchEmoji(emojis, name, 1); return found && withTone(found); };
        if (custom && known) { const char = pick(known); if (!char) return null; state.tr.insertText(char, from, range.to); rememberEmoji(char); return; }
        // The first shortcut can finish before either library has loaded. The
        // typed text must still be present when its replacement is ready.
        void Promise.all([custom || loadCustomEmoji(), known || loadEmoji()]).then(([mine, emojis]) => {
          const text = `:${name}:`, to = from + text.length;
          if (editor.isDestroyed || to > editor.state.doc.content.size || editor.state.doc.textBetween(from, to) !== text) return;
          const match = mine.find(emoji => emoji.name === name.toLowerCase()), icon = editor.state.schema.nodes.pageIcon;
          if (match && icon) editor.view.dispatch(editor.state.tr.replaceWith(from, to, icon.create({ src: match.icon, alt: text })));
          else { const char = pick(emojis); if (char) editor.view.dispatch(editor.state.tr.insertText(char, from, to)); }
        });
        return null;
      } }),
      // ~text~ strikes through like ~~text~~; a lone ~ (about, approx.) stays.
      new InputRule({ find: /(?:^|[^~\p{L}\p{N}])~([^~\s](?:[^~\n]*[^~\s])?)~$/u, handler: ({ state, range, match }) => { const { $from } = state.selection; if ($from.parent.type.spec.code || !state.schema.marks.strike) return null; const text = match[1], from = range.to - text.length - 1; state.tr.delete(from, from + 1).addMark(from, from + text.length, state.schema.marks.strike.create()).removeStoredMark(state.schema.marks.strike); } }),
      replace(/<->$/, '↔'), replace(/(?<![-<])->$/, '→'), replace(/<-(?!>)$/, '←'), replace(/=>$/, '⇒'), replace(/\.\.\.$/, '…'),
    ];
  },
  addProseMirrorPlugins() {
    const { editor } = this;
    return [new Plugin({
      key: new PluginKey('blockKeys'),
      props: {
        handleKeyDown: (view, event) => { if (event.isComposing) return false; repairCaret(view, event); if (bridgeOf(editor).menuKey?.(event)) { event.preventDefault(); return true; } return editor.state.selection instanceof BlockSelection && blockKeys(editor, event); },
        decorations: state => {
          const { selection, doc } = state, list: Decoration[] = [];
          if (selection instanceof BlockSelection) for (const pos of selection.positions) list.push(Decoration.node(pos, pos + doc.nodeAt(pos)!.nodeSize, { class: 'noteBlockSelected' }));
          else if (editor.isEditable && selection.empty) { const { $from } = selection; if ($from.parent.isTextblock && !$from.parent.content.size) { const text = hint($from.parent, $from.depth > 0 ? $from.node(-1) : null), only = doc.childCount === 1; if (text && !(bridgeOf(editor).simple && !only && $from.parent.type.name === 'paragraph')) list.push(Decoration.node($from.before(), $from.after(), { 'data-placeholder': text })); } }
          return list.length ? DecorationSet.create(doc, list) : null;
        },
        handleDOMEvents: {
          mousedown: (view, event) => {
            if (event.button !== 0 || !event.shiftKey) return false; const found = view.posAtCoords({ left: event.clientX, top: event.clientY }), at = found && blockAt(view.state.doc, found.pos); if (at === null || at === undefined) return false; const { selection } = view.state;
            // Cmd+Shift+click (Mac) or Alt+Shift+click adds or removes one block, Shift+click selects everything between.
            if (isMac ? event.metaKey : event.altKey) { event.preventDefault(); const now = targetBlocks(view.state), next = now.includes(at) ? now.filter(pos => pos !== at) : [...now, at]; if (next.length) selectBlocks(editor, next, at, at); view.focus(); return true; }
            if (selection instanceof BlockSelection) { event.preventDefault(); extendBlocks(editor, selection.anchorBlock, at); view.focus(); return true; } return false;
          },
        },
        // A click below the last block starts a new line. It is saved with the first letter, not with the click.
        handleClick: (view, _pos, event) => {
          if (!editor.isEditable || bridgeOf(editor).simple || !(event.target instanceof HTMLElement) || event.target !== view.dom) return false; const last = view.state.doc.lastChild, dom = last && view.nodeDOM(view.state.doc.content.size - last.nodeSize);
          if (!last || !(dom instanceof HTMLElement) || event.clientY < dom.getBoundingClientRect().bottom + 2) return false; if (last.type.name === 'paragraph' && !last.content.size) return false;
          const { tr } = view.state; tr.insert(tr.doc.content.size, view.state.schema.nodes.paragraph.create()); tr.setSelection(Selection.atEnd(tr.doc)); view.dispatch(tr.setMeta('preventUpdate', true)); view.focus(); return true;
        },
      },
    })];
  },
});
export { insertBlocks };
