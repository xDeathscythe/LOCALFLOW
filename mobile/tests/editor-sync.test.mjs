// What arrives from outside, what is typed meanwhile, and what is dictated.
import assert from 'node:assert/strict';
import './editor-setup.mjs';

const { Editor } = await import('@tiptap/core');
const { TextSelection } = await import('@tiptap/pm/state');
const { phoneSchema } = await import('@/editor/dom/schema');
const { createKeeper, morph, sameWords } = await import('@/editor/dom/sync');
const { joinWords } = await import('@/editor/dom/spacing');
const { createDictation, dictationPlugin } = await import('@/editor/dom/dictation');
const { move } = await import('@/editor/dom/gestures');
const { pick, picked, runCommand, slashRange } = await import('@/editor/dom/commands');
const open = markdown => new Editor({ element: null, extensions: phoneSchema(), content: markdown, contentType: 'markdown' });
const caret = (editor, word, offset = word.length) => { let at; editor.state.doc.descendants((node, pos) => { if (at === undefined && node.isText && node.text.includes(word)) at = pos + node.text.indexOf(word) + offset; }); editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, at))); return at; };
const at = editor => { const { $head } = editor.state.selection; return [$head.parent.textContent, $head.parentOffset]; };

// morph: only the difference changes, so the caret stays with its word.
{
  const editor = open('One\n\nTwo three\n\n- [ ] four'), next = open('One, changed\n\nTwo three\n\n- [x] four\n\nFive').state.doc;
  caret(editor, 'three', 2); const doc = editor.schema.nodeFromJSON(next.toJSON());
  editor.view.dispatch(morph(editor.state.tr, doc));
  assert(editor.state.doc.eq(doc)); assert.deepEqual(at(editor), ['Two three', 6]);
  const many = Array.from({ length: 60 }, (_, i) => `Line ${i}`), far = open(many.join('\n\n')); caret(far, 'Line 30');
  const moved = [...many]; moved.splice(5, 1); moved.splice(10, 0, 'New'); moved[40] = 'Line 40 changed'; const target = far.schema.nodeFromJSON(open(moved.join('\n\n')).getJSON());
  far.view.dispatch(morph(far.state.tr, target)); assert(far.state.doc.eq(target)); assert.deepEqual(at(far), ['Line 30', 7], 'changes above and below leave the caret alone');
  for (const [a, b] of [['aaa', 'aa'], ['aa', 'aaaa'], ['', 'x'], ['- a\n- b', '1. a\n2. b'], ['> a\n\nb', 'b'], ['# a', '']]) { const from = open(a), to = from.schema.nodeFromJSON(open(b).getJSON()); from.view.dispatch(morph(from.state.tr, to)); assert(from.state.doc.eq(to), `${a} → ${b}`); }
}
// The keeper: our own words come back late, the computer changes the page, or both happen at once.
{
  const doc = text => { const { schema } = shared; return schema.nodeFromJSON(open(text).getJSON()); }, shared = open(''), first = doc('a'), keeper = createKeeper(first, 'T', 'r1');
  const b = doc('ab'), c = doc('abc');
  assert(!keeper.changed(first, 'T')); keeper.report(b, 'T'); keeper.report(c, 'T');
  assert.equal(keeper.receive({ doc: b, label: 'T', revision: 'r1' }, c, 'T'), 'echo', 'an older version of ours does not undo newer words');
  assert.equal(keeper.receive({ doc: c, label: 'T', revision: 'r2' }, c, 'T'), 'echo'); assert.equal(keeper.revision, 'r2');
  assert.equal(keeper.receive({ doc: doc('x'), label: 'T', revision: 'r3' }, doc('abcd'), 'T'), 'keep'); assert.equal(keeper.revision, 'r2', 'unsent words stay based on what the person saw');
  assert.equal(keeper.receive({ doc: doc('x'), label: 'New', revision: 'r3' }, c, 'T'), 'take'); assert.equal(keeper.revision, 'r3');
  assert(sameWords(doc('a'), shared.schema.nodeFromJSON({ type: 'doc', content: [...doc('a').toJSON().content, { type: 'paragraph' }] })), 'an empty last line is not a change');
  assert(!sameWords(doc('a'), doc('')));
}
// Spaces between phrases, in any script.
for (const [before, text, after, result] of [['', 'Hello.', '', 'Hello.'], ['Hello.', 'And you?', '', ' And you?'], ['Hello ', 'you', '', 'you'], ['(', 'maybe', ')', 'maybe'], ['He said "', 'yes', '" and left', 'yes'], ['one', 'two', 'three', ' two '], ['one', 'two', ', three', ' two'],
  ['今日は庭へ行きました。', '静かでした。', '', '静かでした。'], ['Седи.', 'Причај.', '', ' Причај.'], ['مرحبا.', 'كيف حالك؟', '', ' كيف حالك؟'], ['안녕하세요.', '반갑습니다.', '', ' 반갑습니다.'], ['สวัสดี', 'ครับ', '', ' ครับ'], ['line\n', 'next', '', 'next'], ['\ufffc', 'icon', '', ' icon']])
  assert.equal(joinWords(before, text, after), result, `${before}|${text}|${after}`);
// Phrases land in spoken order at their own place, one step back each, and never touch the person's selection.
{
  const editor = open('Before after'); editor.view.updateState(editor.state.reconfigure({ plugins: [...editor.extensionManager.plugins, dictationPlugin()] })); caret(editor, 'Before');
  const voice = createDictation(editor), text = () => editor.state.doc.textContent, done = (id, words) => ({ id, state: 'done', text: words }), sending = id => ({ id, state: 'sending' });
  voice.start(); voice.hear([sending('1'), done('2', 'two')]); assert.equal(text(), 'Before after', 'the first phrase holds back the second');
  voice.hear([done('1', 'one'), done('2', 'two'), sending('3')]); assert.equal(text(), 'Before one two after'); assert.deepEqual(at(editor), ['Before one two after', 14]);
  const from = caret(editor, 'after', 0); editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, from, from + 5)));
  voice.hear([done('1', 'one'), done('2', 'two'), done('3', 'three')]); assert.equal(text(), 'Before one two three after');
  const { from: a, to: b } = editor.state.selection; assert.equal(editor.state.doc.textBetween(a, b), 'after');
  voice.stop([done('1', 'one'), done('2', 'two'), done('3', 'three'), { id: '4', state: 'waiting' }, done('5', 'five')]); assert.equal(text(), 'Before one two three five after');
  for (const left of ['Before one two three after', 'Before one two after', 'Before one after', 'Before after']) { editor.commands.undo(); assert.equal(text(), left); }
}
// Turning, adding and moving blocks.
{
  const host = { askLink() {}, askMath() {}, leave() {}, copy() {} }, md = editor => editor.getMarkdown().trim();
  const list = open('- one\n- two\n- three'); caret(list, 'two', 1);
  runCommand(list, { do: 'turn', kind: 'taskList' }, host); assert.deepEqual(at(list), ['two', 1]); assert.match(md(list), /- one\n\n- \[ \] two\n\n- three/);
  runCommand(list, { do: 'turn', kind: 'taskList' }, host); assert.match(md(list), /^- one\n\ntwo\n\n- three/, 'the same button takes it off again'); assert.deepEqual(at(list), ['two', 1]);
  runCommand(list, { do: 'turn', kind: 'h2' }, host); assert.match(md(list), /\n## two\n/); assert.deepEqual(at(list), ['two', 1]); assert(list.state.selection.empty);

  const slash = open('Some text /he'); caret(slash, '/he'); assert.equal(slashRange(slash).query, 'he');
  runCommand(slash, { do: 'insert', kind: 'h1' }, host); assert.equal(slash.state.doc.childCount, 2); assert.equal(slash.state.selection.$from.parent.type.name, 'heading'); assert.equal(slash.state.doc.firstChild.textContent, 'Some text ');
  for (const plain of ['and/or', '1 / 2', 'http://x']) { const editor = open(plain); editor.commands.setTextSelection(editor.state.doc.content.size - 1); assert.equal(slashRange(editor), null, plain); }

  const blocks = open('# A\n\nB\n\n- c\n- d'); pick(blocks, 1); assert.equal(picked(blocks).node.type.name, 'heading');
  move(blocks, picked(blocks), blocks.state.doc.content.size); assert.match(md(blocks), /^B\n\n- c\n- d\n\n# A/); assert.equal(picked(blocks).node.textContent, 'A');
  let row; blocks.state.doc.descendants((node, pos) => { if (node.type.name === 'listItem' && row === undefined) row = pos; }); pick(blocks, row + 2); assert.equal(picked(blocks).node.type.name, 'listItem');
  move(blocks, picked(blocks), 0); assert.match(md(blocks), /^- c\n\nB\n\n- d/, 'a row outside its list keeps its bullet');
  runCommand(blocks, { do: 'tone', tone: 'blue' }, host); assert.equal(picked(blocks).node.attrs.tone, 'blue');
  runCommand(blocks, { do: 'delete' }, host); assert.match(md(blocks), /^B/);
  blocks.state.doc.check(); list.state.doc.check(); slash.state.doc.check();
}
console.log('EDITOR_SYNC_OK: merging, echoes, spacing, dictation, blocks');
process.exit(0);
