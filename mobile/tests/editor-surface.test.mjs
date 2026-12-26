// The page as a whole: what it reports, what it ignores and what it opens. Layout and touch are checked on a device.
import assert from 'node:assert/strict';
import './editor-setup.mjs';
import { everything } from './editor-fixture.mjs';

const wait = ms => new Promise(done => setTimeout(done, ms));
const caret = { rangeCount: 0, anchorNode: null, anchorOffset: 0, focusNode: null, focusOffset: 0, isCollapsed: true, collapse(node, offset) { Object.assign(this, { rangeCount: 1, anchorNode: node, focusNode: node, anchorOffset: offset, focusOffset: offset, isCollapsed: true }); }, extend(node, offset) { Object.assign(this, { focusNode: node, focusOffset: offset, isCollapsed: false }); }, removeAllRanges() {}, addRange() {}, toString: () => '' };
Object.assign(globalThis, {
  requestAnimationFrame: run => setTimeout(run, 0), cancelAnimationFrame: clearTimeout, getSelection: () => caret, getComputedStyle: () => ({ position: 'static' }), innerHeight: 800, MutationObserver: window.MutationObserver, Event: window.Event, Element: window.Element,
  IntersectionObserver: class { constructor(seen) { this.seen = seen; } observe(target) { this.seen([{ target, isIntersecting: true }]); } unobserve() {} disconnect() {} },
});
document.getSelection = window.getSelection = globalThis.getSelection; document.elementFromPoint = () => null;
const box = { top: 0, left: 0, right: 300, bottom: 20, width: 300, height: 20 }; window.HTMLElement.prototype.getBoundingClientRect = () => box; window.HTMLElement.prototype.getClientRects = () => [box];
document.createRange = () => ({ setStart() {}, setEnd() {}, getClientRects: () => [box], getBoundingClientRect: () => box });
let active = document.body; Object.defineProperty(document, 'activeElement', { get: () => active, configurable: true });
window.HTMLElement.prototype.focus = function () { if (active === this) return; const last = active; active = this; last.dispatchEvent(new window.Event('blur')); this.dispatchEvent(new window.Event('focus')); };
window.HTMLElement.prototype.blur = function () { if (active !== this) return; active = document.body; this.dispatchEvent(new window.Event('blur')); };
const { mountSurface } = await import('@/editor/dom/mount');

function open(page, writable = true) {
  document.body.innerHTML = '<div class="page"><textarea></textarea><div class="body"></div><div class="tail"></div></div>'; active = document.body;
  const [root, title, body, tail] = ['.page', 'textarea', '.body', '.tail'].map(name => document.querySelector(name)), log = [], state = {};
  Object.defineProperty(title, 'value', { value: '', writable: true });
  const surface = mountSurface({ id: 'p', label: 'Page', content: '', revision: 'r1', ...page }, writable, {
    elements: { page: root, title, body, tail, scroller: () => root }, topInset: 0, onChange: value => log.push(['change', value]), onState: next => Object.assign(state, next), onCopy: html => log.push(['copy', html]),
    readPicture: url => log.push(['read', url]), openPage: id => log.push(['page', id]), openLink: url => log.push(['link', url]), loadAsset: async url => { log.push(['asset', url]); return 'https://example.com/x.png'; }, ask: question => log.push(['ask', question]),
  });
  const click = target => target.dispatchEvent(new window.Event('click', { bubbles: true, cancelable: true })), prose = body.querySelector('.prose'), { editor } = prose;
  const changes = () => log.filter(([name]) => name === 'change').map(([, value]) => value), said = name => log.filter(([kind]) => kind === name).map(([, value]) => value);
  const text = () => editor.state.doc.textContent, find = word => { let at; editor.state.doc.descendants((node, pos) => { if (at === undefined && node.isText && node.text.includes(word)) at = pos + node.text.indexOf(word) + word.length; }); return at; };
  return { surface, root, title, body, prose, editor, log, state, click, changes, said, text, find };
}
const copy = value => JSON.parse(JSON.stringify(value));

{ // Opening every kind of block is not an edit, and pictures are asked for by their own address.
  const { surface, prose, changes, title, said, click, body } = open({ document: everything });
  assert.equal(prose.getAttribute('contenteditable'), 'false', 'a page opens for reading'); await wait(500);
  assert.equal(changes().length, 0); assert.equal(title.value, 'Page'); assert(said('asset').includes('localflow-asset://photos/%D0%B2%D1%80%D1%82.png'));
  click(body.querySelector('.readPicture')); assert.deepEqual(said('read'), ['localflow-asset://a/b.png']);
  click(body.querySelector('[data-page="tasks-0001"]')); click(body.querySelector('[data-page="home-0002"]')); assert.deepEqual(said('page'), ['tasks-0001', 'home-0002']);
  click(body.querySelector('a[href^="localflow-note:"]')); assert.equal(said('page').at(-1), 'trip-0001');
  click(body.querySelector('a[href^="https:"]')); click(body.querySelector('[data-link="localflow-asset://files/offer.pdf"]'));
  click(body.querySelector('[data-type="bookmark"]'));
  assert.deepEqual(said('link'), ['https://example.com/a?b=c', 'localflow-asset://files/offer.pdf', 'https://example.com']);
  assert.equal(changes().length, 0); surface.close(); assert.equal(changes().length, 0);
}
{ // A checkbox and a toggle work without the keyboard, and everything else about the block stays.
  const { surface, body, editor, changes, prose } = open({ document: everything }), box = body.querySelector('li[data-type=taskItem] input'), before = copy(editor.getJSON());
  box.checked = false; box.dispatchEvent(new window.Event('change')); assert.equal(prose.getAttribute('contenteditable'), 'false'); assert.equal(document.activeElement, document.body);
  const toggle = body.querySelector('[data-type=details]'); toggle.querySelector('button').dispatchEvent(new window.Event('click', { bubbles: true })); assert(!toggle.classList.contains('is-open'));
  await wait(450); assert.equal(changes().length, 1, 'one report for both');
  const after = copy(editor.schema.nodeFromJSON(changes()[0].document).toJSON()), task = after.content.find(node => node.type === 'taskList').content[0], details = after.content.find(node => node.type === 'details');
  assert.equal(task.attrs.checked, false); assert.equal(details.attrs.open, false); assert.equal(details.attrs.tone, 'orange'); task.attrs.checked = details.attrs.open = true; assert.deepEqual(after, before);
  surface.close();
}
{ // Typing is reported once, after a rest, with the revision it was written on; the echo and an older echo change nothing.
  const { surface, editor, changes, text, prose, find, title } = open({ content: 'One\n\nTwo' });
  surface.write(find('One')); assert.equal(prose.getAttribute('contenteditable'), 'true');
  editor.commands.insertContent(' a'); await wait(200); editor.commands.insertContent('b'); await wait(200); assert.equal(changes().length, 0); await wait(250);
  assert.equal(changes().length, 1); const [first] = changes(); assert.deepEqual([first.label, first.content, first.html, first.revision], ['Page', 'One ab\n\nTwo', '', 'r1']);
  editor.commands.insertContent('c'); surface.report(); const [, second] = changes();
  const page = value => ({ id: 'p', label: value.label, content: value.content, document: copy(value.document), revision: 'r1' });
  surface.receive(page(first)); assert.equal(text(), 'One abcTwo'); surface.receive({ ...page(second), revision: 'r2' }); assert.equal(text(), 'One abcTwo');
  editor.commands.insertContent('d'); surface.report(); assert.equal(changes().at(-1).revision, 'r2');
  // From the computer, while nothing is being written: the caret stays with its word.
  surface.receive({ id: 'p', label: 'Renamed', content: 'Zero\n\nOne abcd\n\nTwo!', revision: 'r3' }); assert.equal(text(), 'ZeroOne abcdTwo!'); assert.equal(title.value, 'Renamed');
  assert.equal(editor.state.selection.$head.parent.textContent, 'One abcd'); assert.equal(editor.state.selection.$head.parentOffset, 8); await wait(400); assert.equal(changes().length, 3, 'what came from outside is not sent back');
  // While a word is being composed, and while there are unsent words, the page waits.
  editor.view.input.composing = true; surface.receive({ id: 'p', label: 'Renamed', content: 'Later', revision: 'r4' }); assert.equal(text(), 'ZeroOne abcdTwo!');
  editor.view.input.composing = false; prose.dispatchEvent(new window.Event('compositionend')); await wait(20); assert.equal(text(), 'Later');
  editor.commands.insertContentAt(1, 'mine '); surface.receive({ id: 'p', label: 'Renamed', content: 'theirs', revision: 'r5' }); assert.equal(text(), 'mine Later'); surface.close(); assert.equal(changes().at(-1).revision, 'r4', 'closing sends the last words, based on what was seen');
}
{ // A new title leaves imported text untouched. An empty title has a name, and Enter goes on to the text.
  const { surface, title, changes, state, prose } = open({ html: '<p>Imported <b>text</b></p>', content: 'Imported **text**', label: 'Untitled' });
  assert.equal(title.value, ''); surface.begin(); assert.equal(document.activeElement, title); assert.equal(state.focus, 'title');
  title.value = 'Named'; title.dispatchEvent(new window.Event('input')); await wait(400); assert.deepEqual([changes()[0].label, changes()[0].content, changes()[0].html, changes()[0].document], ['Named', 'Imported **text**', '<p>Imported <b>text</b></p>', undefined]);
  title.dispatchEvent(Object.assign(new window.Event('beforeinput', { cancelable: true }), { inputType: 'insertLineBreak' })); assert.equal(document.activeElement, prose); assert.equal(state.focus, 'page');
  surface.run({ do: 'leave' }); assert.equal(state.focus, null); assert.equal(document.activeElement, document.body); assert.equal(prose.getAttribute('contenteditable'), 'false'); surface.close(); assert.equal(changes().length, 1);
}
{ // The list of blocks opens with "/" or the button, and leaves nothing behind.
  const { surface, editor, state, find, text } = open({ content: 'One' });
  surface.write(find('One')); surface.run({ do: 'blocks' }); assert.equal(state.slash, ''); editor.commands.insertContent('quo'); assert.equal(state.slash, 'quo'); surface.run({ do: 'insert', kind: 'blockquote' });
  assert.equal(state.slash, null); assert.equal(state.style, 'blockquote'); editor.commands.insertContent('Said'); surface.run({ do: 'blocks' }); surface.run({ do: 'leave' }); assert.equal(text(), 'OneSaid', 'a lone "/" goes away'); surface.close();
}
{ // Dictation that starts in the title goes to the first line, and each phrase is one step back.
  const { surface, title, editor, text } = open({ content: 'Old', label: 'Untitled' }), phrase = (id, words) => ({ id, state: 'done', text: words });
  title.focus(); surface.run({ do: 'listen' }); surface.run({ do: 'hear', phrases: [phrase('1', 'First.')] }); surface.run({ do: 'heard', phrases: [phrase('1', 'First.'), phrase('2', 'Second.')] });
  assert.equal(editor.state.doc.firstChild.textContent, 'First. Second.'); assert.equal(title.value, ''); surface.run({ do: 'undo' }); assert.equal(text(), 'First.Old'); surface.close();
}
{ // Locked pages only read; a page with an unknown block is shown from its Markdown and never saved.
  const locked = open({ document: everything }, false), box = locked.body.querySelector('li[data-type=taskItem] input'); box.checked = !box.checked; box.dispatchEvent(new window.Event('change')); assert.equal(box.checked, true);
  locked.body.querySelector('[data-type=details] button').dispatchEvent(new window.Event('click', { bubbles: true })); assert(!locked.body.querySelector('[data-type=details]').classList.contains('is-open'), 'toggles still open and close');
  locked.surface.write('end'); assert.equal(locked.prose.getAttribute('contenteditable'), 'false'); locked.surface.close(); assert.equal(locked.changes().length, 0);
  const future = open({ document: { type: 'doc', content: [{ type: 'hologram' }] }, content: 'As text' }); assert(future.surface.broken()); assert.equal(future.text(), 'As text'); future.surface.write('end'); future.surface.run({ do: 'mark', mark: 'bold' }); future.surface.close(); assert.equal(future.changes().length, 0);
}
{ // Text added by the app lands at the end of a page that is only being read.
  const { surface, editor, changes } = open({ content: 'One' }); surface.insertMarkdown('- two\n- three'); assert.equal(editor.getMarkdown().trim(), 'One\n\n- two\n- three'); assert.equal(changes().length, 1); surface.close();
}
{
  const { surface, body, click, said, changes } = open({ document: everything });
  assert(body.textContent.includes('Synced words')); assert(body.textContent.includes('Website')); assert(body.textContent.includes('Minutes'));
  for (const [selector, answer] of [['aside button', '⭐'], ['[data-kind=date] button', '2026-12-27'], ['[data-kind=person] button', 'Alex']]) {
    click(body.querySelector(selector)); surface.answer(said('ask').filter(Boolean).at(-1), answer);
  }
  const content = changes().at(-1).document.content;
  assert.equal(content.find(block => block.type === 'callout').attrs.icon, '⭐');
  const mentions = content.flatMap(block => block.content ?? []).filter(node => node.type === 'mention');
  assert.equal(mentions[1].attrs.value.start, '2026-12-27T10:00');
  assert.equal(mentions[1].attrs.value.reminder.minutesBefore, 30); assert.equal(mentions[2].attrs.label, 'Alex');
  surface.close();
}
for (const format of ['html', 'content']) {
  const page = open({ [format]: '<div data-type="hologram">Future page</div>' });
  assert(page.surface.broken()); assert(page.title.readOnly);
  page.surface.insertMarkdown('no edit'); page.surface.close(); assert.deepEqual(page.changes(), []);
}
for (const block of [{ type: 'paragraph', attrs: { future: 1 } }, { type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [{ type: 'bold', attrs: { future: 1 } }] }] }]) {
  const future = open({ content: 'Readable', document: { type: 'doc', content: [block] } });
  assert(future.surface.broken()); future.surface.insertMarkdown('lost'); future.surface.close(); assert.deepEqual(future.changes(), []);
}
{
  const { surface, editor, find, changes, title } = open({ document: everything });
  editor.commands.insertContentAt(find('The end.'), ' Edited'); surface.report();
  assert.deepEqual(copy(changes()[0].document.content.slice(0, -1)), everything.content.slice(0, -1));
  title.value = 'Updated'; surface.report();
  assert.deepEqual(changes()[1].document, changes()[0].document);
  assert.equal(changes()[1].content, changes()[0].content);
  surface.close();
}
console.log('EDITOR_SURFACE_OK: reports, echoes, links, checkboxes, title, blocks, dictation, locked and unknown pages');
process.exit(0);
