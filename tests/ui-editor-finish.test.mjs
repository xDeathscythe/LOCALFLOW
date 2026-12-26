// The last parts of the page editor in the built interface with the real host: single ~, inline equations under the caret,
// slash entries for import, meetings and templates, short pasted addresses, block links as synced copies, spelling menus,
// turning blocks into pages of a database template, agents, suggestions by AI, styled captions, art covers, wide columns,
// version restore with databases, and the rows no test clicked before (verification, click below, own emoji, reactions,
// block links).   node tests/ui-editor-finish.test.mjs [part …] [--windows] [--light]
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp } from './ui-harness.mjs';

const windows = process.argv.includes('--windows'), theme = process.argv.includes('--light') ? 'light' : 'dark', chosen = process.argv.slice(2).filter(value => !value.startsWith('--'));
const app = await openApp({ platform: windows ? 'windows' : 'mac', theme }), { page } = app;
await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
const mod = windows ? 'Control' : 'Meta', key = async (...names) => { for (const name of names) await page.keyboard.press(name.replace('Mod', mod)); }, type = text => page.keyboard.type(text), wait = ms => page.waitForTimeout(ms);
const p = (...content) => ({ type: 'paragraph', content: content.map(value => typeof value === 'string' ? { type: 'text', text: value } : value) });
let note, count = 0;
const shot = async name => { if (process.env.LOCALFLOW_SHOTS) await page.screenshot({ path: path.join(process.env.LOCALFLOW_SHOTS, `${theme}-finish-${name}.png`) }); };
const open = async (content = [p()], label = `Finish ${++count}`, presentation) => {
  note = await app.call('notes-create', { label, content: '', document: { type: 'doc', content } }); if (presentation) note = await app.call('notes-save', { ...note, presentation });
  await page.locator('.notesPageTreeRow', { hasText: label }).first().click({ timeout: 20000 });
  await page.waitForFunction(id => document.querySelector(`.richNoteEditor[data-note-id="${id}"] .noteProse`)?.editor, note.id); await wait(150); return note;
};
const inEditor = (work, value) => page.evaluate(([source, value]) => { const editor = document.querySelector('.noteDocumentScroll .noteProse').editor; return (0, eval)(`(${source})`)(editor, value); }, [work.toString(), value]);
const json = () => inEditor(editor => editor.getJSON()), text = () => inEditor(editor => editor.state.doc.textBetween(0, editor.state.doc.content.size, '|').replace(/\|+$/, ''));
const caret = (words, end = true) => inEditor((editor, [words, end]) => { let at = -1; editor.state.doc.descendants((node, pos) => { if (at < 0 && node.isText && node.text.includes(words)) at = pos + node.text.indexOf(words) + (end ? words.length : 0); }); editor.view.focus(); editor.commands.setTextSelection(at); return at; }, [words, end]);
const select = words => inEditor((editor, words) => { let at = -1; editor.state.doc.descendants((node, pos) => { if (at < 0 && node.isText && node.text.includes(words)) at = pos + node.text.indexOf(words); }); editor.view.focus(); editor.commands.setTextSelection({ from: at, to: at + words.length }); }, words);
const paste = data => inEditor((editor, data) => { const transfer = new DataTransfer(); for (const [type, value] of Object.entries(data)) transfer.setData(type, value); editor.view.dom.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true })); }, data);
/** Waits until the stored page passes the check; saving happens a moment after a change. */
const stored = async (id, check) => { for (let tries = 0; tries < 60; tries++) { const read = await app.call('notes-read', id); if (check(read)) return read; await wait(200); } throw new Error(`The page was not saved as expected: ${JSON.stringify((await app.call('notes-read', id)).presentation)}`); };
const find = (value, type) => { const list = []; const visit = node => { if (node.type === type) list.push(node); node.content?.forEach(visit); }; visit(value); return list; };
const atEnd = () => inEditor(editor => { editor.chain().insertContentAt(editor.state.doc.content.size, { type: 'paragraph' }).focus('end').run(); });
const slash = async (words, pick) => { await type(`/${words}`); await page.waitForSelector('.noteTriggerMenu'); if (pick) await page.click(`.noteTriggerMenu [role=menuitem] >> text="${pick}"`); else await key('Enter'); };
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAECAIAAAA8r+mnAAAAFklEQVR42mNk+M9QzwAFTAxogOoCANMOA/2TqJDPAAAAAElFTkSuQmCC', 'base64');

const parts = {
  async marks() {
    // ~word~ strikes through; a lone ~ stays.
    await open(); await page.click('.noteProse'); await type('about ~5 and ~gone~ here'); const content = (await json()).content[0].content;
    assert.deepEqual(content.map(node => [node.text, (node.marks || []).map(mark => mark.type).join()]), [['about ~5 and ', ''], ['gone', 'strike'], [' here', '']]);
  },
  async equation() {
    // The caret that passes an inline equation opens its editor; at its end the arrow key goes on in the text.
    await open([p('a ', { type: 'inlineMath', attrs: { latex: 'x^2' } }, ' b')]); await caret('a '); await key('ArrowRight'); await page.waitForSelector('.noteMathEditor textarea:focus'); await shot('equation');
    await key('End', 'ArrowRight'); await page.waitForSelector('.noteMathEditor', { state: 'detached' }); await type('!'); assert.equal(await text(), 'a x^2! b'.replace('x^2', await inEditor(editor => editor.state.doc.firstChild.child(1).textContent)));
  },
  async slash() {
    // Import opens the dialog of Notes for this page.
    await open(); await page.click('.noteProse'); await slash('csv', 'Import…'); await page.waitForSelector('[role=dialog][aria-label=Import]'); await shot('slash-import'); await page.waitForFunction(() => document.querySelector('[role=dialog][aria-label=Import]')?.contains(document.activeElement)); await page.keyboard.press('Escape'); await page.waitForSelector('[role=dialog][aria-label=Import]', { state: 'detached' });
    // A template becomes a page inside this one.
    await atEnd(); await slash('meeting', 'Meeting'); await page.waitForFunction(() => document.querySelector('.noteProse').editor.getJSON().content.some(node => node.type === 'pageLink'));
    const link = find(await json(), 'pageLink')[0], made = await app.call('notes-read', link.attrs.id); assert.equal(made.label, 'Meeting'); assert.match(made.content, /Next steps/);
    // A database template becomes an inline database.
    await atEnd(); await slash('reading list', 'Reading list'); await page.waitForFunction(() => document.querySelector('.noteProse').editor.getJSON().content.some(node => node.type === 'databaseEmbed'));
    // Meeting notes make a meeting block in the page; Open Meetings opens the Meetings section.
    await atEnd(); await slash('meeting notes', 'Meeting notes'); await page.waitForSelector('.meetingBlock'); assert.equal(find(await json(), 'meetingBlock').length, 1);
    await atEnd(); await slash('open meetings', 'Open Meetings'); await page.waitForSelector('.workspace[data-page="meetings"]'); await app.section('notes'); await page.waitForSelector('.notesPageTree');
  },
  async menuFollows() {
    // A block above loads and moves the page while / is typed: the menu stays at its line; scrolled out of view it closes.
    await open(Array.from({ length: 60 }, (_, index) => p(`Line ${index}`))); const scroll = by => page.evaluate(by => { document.querySelector('.noteProse').closest('.noteDocumentScroll').scrollTop -= by; }, by), box = async () => (await page.locator('.noteTriggerMenu').boundingBox()).y;
    const line = await inEditor(editor => { let at = 0; editor.state.doc.descendants((node, pos) => { if (node.isText && node.text === 'Line 40') at = pos + node.nodeSize; }); editor.chain().focus().insertContentAt(at, { type: 'paragraph' }).setTextSelection(at + 2).run(); return at; }); assert(line > 0); await wait(150); await scroll(-350); await wait(100);
    await type('/he'); await page.waitForSelector('.noteTriggerMenu'); const before = await box(); await scroll(60); await wait(100);
    assert.equal(await page.locator('.noteTriggerMenu').count(), 1, 'the menu stays'); assert(Math.abs(await box() - before - 60) < 3, `and goes along with the line: ${await box() - before}`); await type('ading 2'); await key('Enter'); assert.equal((await json()).content[41].attrs.level, 2);
    await key('Enter'); await type('/he'); await page.waitForSelector('.noteTriggerMenu'); await scroll(1500); await page.waitForSelector('.noteTriggerMenu', { state: 'detached' });
  },
  async addresses() {
    // A long pasted address is shown short; the first undo brings back the whole address, the menu still offers its choices.
    const url = 'https://www.example.com/docs/guides/2026/a-really-long-article-name-about-notes.html?ref=share';
    await open(); await page.click('.noteProse'); await paste({ 'text/plain': url }); await page.waitForSelector('[aria-label="Pasted link"]'); await key('Escape');
    let content = (await json()).content[0].content; assert.equal(content[0].text, 'example.com/…/a-really-long-article-name-ab…'); assert.equal(content[0].marks[0].attrs.href, url);
    await key('Mod+z'); content = (await json()).content[0].content; assert.equal(content[0].text, url, 'Undo shows the whole address.');
    await open(); await page.click('.noteProse'); await paste({ 'text/plain': 'https://example.com/short' }); await key('Escape'); assert.equal((await json()).content[0].content[0].text, 'https://example.com/short');
  },
  async blockLink() {
    // A pasted block link offers a synced copy: the block moves into its own page, both places show it.
    const source = await open([p('Before'), { type: 'paragraph', attrs: { blockId: 'b-shared' }, content: [{ type: 'text', text: 'Shared words' }] }, p('After')], 'Block source'); void source;
    await open([p()], 'Block target'); await page.click('.noteProse'); await paste({ 'text/plain': `localflow-note://${source.id}#block-b-shared` }); await page.waitForSelector('[aria-label="Pasted link"]'); await shot('block-link');
    await page.click('[aria-label="Pasted link"] >> text=Synced copy of the block'); await page.waitForSelector('.noteSyncedBlock >> text=Shared words');
    const synced = find(await json(), 'syncedBlock')[0], back = await app.call('notes-read', source.id); assert(synced?.attrs.sourceId); assert.deepEqual(find(back.document, 'syncedBlock').map(node => node.attrs.sourceId), [synced.attrs.sourceId], 'The original place shows the same synced block.');
    assert.match(JSON.stringify(back.document), /Before[\s\S]*syncedBlock[\s\S]*After/);
  },
  async spelling() {
    // A right click on a word keeps the menu of the system (with spelling suggestions); beside the text the block menu opens.
    await open([p('Somme wrds here')]); const word = await page.locator('.noteProse p').first().boundingBox();
    const prevented = await page.evaluate(([x, y]) => { const target = document.elementFromPoint(x, y), event = new MouseEvent('contextmenu', { clientX: x, clientY: y, bubbles: true, cancelable: true }); target.dispatchEvent(event); return event.defaultPrevented; }, [word.x + 8, word.y + word.height / 2]);
    assert.equal(prevented, false, 'The system menu stays on a word.'); assert.equal(await page.locator('[aria-label="Block actions menu"]').count(), 0);
    await page.mouse.click(word.x + word.width - 20, word.y + word.height / 2, { button: 'right' }); await page.waitForSelector('[aria-label="Block actions menu"]'); await key('Escape');
  },
  async turnInto() {
    // Turn into › Page in… a database that has templates asks which one; the new row has the template's content and the block below it.
    const database = await app.call('notes-create', { kind: 'database', label: 'Projects' }), made = await app.call('notes-call', 'databaseTemplateCreate', { id: database.id, name: 'Project brief' });
    const template = await app.call('notes-read', made.pageId); await app.call('notes-save', { ...template, content: 'Goal', document: { type: 'doc', content: [p('Goal')] } });
    await open([{ type: 'bulletList', content: [{ type: 'listItem', content: [p('Launch'), { type: 'bulletList', content: [{ type: 'listItem', content: [p('Detail')] }] }] }] }]); await caret('Launch'); await type(' '); await slash('page in', 'Page in…');
    await page.waitForSelector('[aria-label="Turn into page in"] input:focus'); await type('Projects'); await page.click('[aria-label="Turn into page in"] [role=option] >> text=Projects').catch(() => page.keyboard.press('Enter'));
    await page.waitForSelector('[aria-label="New page in Projects"] >> text=Project brief'); await shot('turn-template'); await page.click('[aria-label="New page in Projects"] >> text=Project brief');
    await page.waitForFunction(() => document.querySelector('.noteProse').editor.getJSON().content.some(node => node.type === 'pageLink'));
    const row = find(await json(), 'pageLink')[0], body = await app.call('notes-read', row.attrs.id); assert.equal(body.label, 'Launch'); assert.match(body.content, /Goal[\s\S]*Detail/);
    const rows = await app.call('notes-databaseRead', database.id); assert(rows.rows.some(entry => entry.pageId === row.attrs.id));
  },
  async agents() {
    // @ lists the agents; choosing one mentions it and gives it the work written there. The agents of the AI area are replaced here.
    await page.evaluate(() => { window.agentRuns = []; const call = window.localflow.notesCall; window.localflow.notesCall = (name, value) => name === 'agentList' ? Promise.resolve([{ id: 'a1', name: 'Helper', icon: '🦉' }]) : name === 'agentRun' ? (window.agentRuns.push(value), Promise.resolve(true)) : name === 'aiSettings' ? Promise.resolve({ enabled: true, name: 'Owl' }) : call(name, value); });
    await open([p('Please sort the list ')]); await caret('list '); await type('@Hel'); await page.waitForSelector('.noteTriggerMenu >> text=Helper'); await shot('agent-menu'); await page.click('.noteTriggerMenu >> text=Helper');
    await page.waitForSelector('[aria-label="Work for Helper"] textarea:focus'); assert.equal(await page.inputValue('[aria-label="Work for Helper"] textarea'), 'Please sort the list'); await shot('agent-work'); await key('Mod+Enter');
    await page.waitForFunction(() => window.agentRuns.length > 0); const [run] = await page.evaluate(() => window.agentRuns); assert.equal(run.id, 'a1'); assert.deepEqual(run.pageIds, [note.id]); assert.match(run.text, /Please sort the list/);
    const mention = find(await json(), 'mention')[0]; assert.equal(mention.attrs.kind, 'agent'); assert.equal(mention.attrs.label, 'Helper'); assert.match(await inEditor(editor => editor.getMarkdown()), /\[@Helper\]\(localflow-agent:a1\)/);
  },
  async aiSuggests() {
    // The answer of AI can come as suggestions: each change is accepted or rejected alone.
    await page.evaluate(() => { const call = window.localflow.notesCall; window.localflow.notesCall = (name, value) => name === 'aiRun' ? Promise.resolve('The quick red fox leaps') : name === 'aiSettings' ? Promise.resolve({ enabled: true, name: 'Owl' }) : call(name, value); });
    await open([p('The quick brown fox jumps')]); await select('The quick brown fox jumps'); await key('Shift'); await page.waitForSelector('.noteToolbar[style*=left]'); await page.click('.noteToolbar [aria-label="Ask AI"]'); await page.click('text=Improve writing');
    await page.waitForSelector('.noteAiResult >> text=red fox'); await page.click('.noteAiChoices >> text=Suggest edits'); await page.waitForSelector('.noteSuggestBar'); await shot('ai-suggests');
    const marks = (await json()).content[0].content.map(node => [node.text, node.marks?.[0]?.type || '', node.marks?.[0]?.attrs?.by || '']); assert.deepEqual(marks.filter(([, mark]) => mark).map(([words, mark, by]) => [words, mark, by]), [['brown', 'deletion', 'Owl'], ['red', 'insertion', 'Owl'], ['jumps', 'deletion', 'Owl'], ['leaps', 'insertion', 'Owl']]);
    assert.equal(await page.locator('.noteSuggestBar').textContent().then(value => /· 2/.test(value)), true, 'Two suggestions, one per change.');
    await page.locator('.noteSuggestBar >> text=Accept all').dispatchEvent('click'); assert.equal(await text(), 'The quick red fox leaps');
  },
  async captions() {
    // Captions keep styles: bold through the key, Markdown in the stored page.
    await open([{ type: 'image', attrs: { src: `data:image/png;base64,${png.toString('base64')}`, alt: 'Dot', caption: 'Plain **old** text' } }, p()]);
    await page.waitForSelector('.noteCaptionField strong >> text=old'); await page.click('.noteCaptionField .noteCaptionText'); await page.waitForSelector('.noteCaptionText.ProseMirror-focused'); await key('End'); await type(' new'); await page.waitForFunction(() => document.querySelector('.noteDocumentScroll .noteProse').editor.getJSON().content[0].attrs.caption === 'Plain **old** text new'); await page.evaluate(() => { const field = document.querySelector('.noteCaptionText').editor, end = field.state.doc.content.size - 1; field.commands.setTextSelection({ from: end - 3, to: end }); }); await key('Mod+b', 'Enter'); await page.waitForSelector('.noteCaptionText.ProseMirror-focused', { state: 'detached' });
    await page.waitForFunction(() => document.querySelector('.noteDocumentScroll .noteProse').editor.getJSON().content[0].attrs.caption === 'Plain **old** text **new**').catch(() => {}); await shot('caption');
    assert.equal((await json()).content[0].attrs.caption, 'Plain **old** text **new**');
  },
  async covers() {
    await open([p('Art')]); await page.hover('.noteEditorHeader'); await page.click('text=Add cover'); await page.click('[aria-label="art harbor"]'); await page.waitForSelector('.notePageCover, [data-cover=true]'); await shot('cover-art');
    await stored(note.id, value => value.presentation?.cover === 'art:harbor');
  },
  async columns() {
    // The outer edge of columns at the top of a page drags them into the margin.
    await open([{ type: 'columns', content: [{ type: 'column', content: [p('Left side')] }, { type: 'column', content: [p('Right side')] }] }, p()]);
    const group = page.locator('.noteProse > [data-type=columns]'), before = await group.boundingBox(); await page.mouse.move(before.x + before.width - 2, before.y + 10); await page.waitForSelector('[aria-label="Widen columns to the right"]');
    const edge = await page.locator('[aria-label="Widen columns to the right"]').boundingBox(); await page.mouse.move(edge.x + 6, edge.y + 10); await page.mouse.down(); await page.mouse.move(edge.x + 60, edge.y + 10, { steps: 5 }); await page.mouse.move(edge.x + 2000, edge.y + 10, { steps: 3 }); await page.mouse.up();
    const after = await group.boundingBox(), spread = (await json()).content[0].attrs.spreadRight; assert(spread > 0.9, `Wide to the margin: ${spread}`); assert(after.width > before.width + 40, `${after.width} > ${before.width}`); await shot('columns-wide');
    assert(after.x + after.width <= await page.locator('.noteDocumentScroll').evaluate(element => element.getBoundingClientRect().right), 'Not past the page.');
    assert.match(await inEditor(editor => editor.getMarkdown()), /"spreadRight":1/);
  },
  async versions() {
    // Restore: the inline database of that time comes back too when chosen.
    const made = await open([p('Version zero')], 'With database'), database = await app.call('notes-create', { kind: 'database', label: 'Inline tasks', parentId: made.id }), embed = { type: 'databaseEmbed', attrs: { id: database.id, label: 'Inline tasks' } };
    await app.call('notes-databaseAddRow', { id: database.id, label: 'Early' }); await wait(30);
    let saved = await app.call('notes-read', made.id); saved = await app.call('notes-save', { ...saved, content: 'x', document: { type: 'doc', content: [p('Version one'), embed] } }); await page.waitForSelector('.noteProse >> text=Version one'); await wait(30);
    await app.call('notes-databaseAddRow', { id: database.id, label: 'Late' }); await wait(30); saved = await app.call('notes-save', { ...saved, content: 'x', document: { type: 'doc', content: [p('Version two'), embed] } }); await page.waitForSelector('.noteProse >> text=Version two');
    await page.click('[aria-label="Page actions"]'); await page.click('[role=menuitem] >> text=Version history'); await page.waitForSelector('.noteVersions'); await page.click('.noteVersions [role=option] >> nth=1');
    await page.waitForSelector('.noteVersionDatabases >> text=Also restore the inline database'); await shot('versions-databases'); await page.click('.noteVersions footer button.primary'); await page.waitForSelector('.noteVersions', { state: 'detached' }).catch(async error => { throw new Error(`${error.message}: ${await page.locator('.noteVersions [role=alert]').textContent().catch(() => '')}`); });
    await page.waitForSelector('.noteProse >> text=Version one'); const read = await app.call('notes-databaseRead', database.id), title = read.properties.find(property => property.type === 'title').id; assert.deepEqual(read.rows.map(row => row.values[title]), ['Early']);
  },
  async verify() {
    // Verification of a wiki page: a period, the owner, then removing it.
    await open([p('Handbook')], 'Wiki page', { wiki: true }); await page.click('[aria-label=Verification]'); await page.click('text=For 30 days'); await page.waitForSelector('[aria-label=Verification][data-verified=true]'); await shot('verified');
    let read = await stored(note.id, value => value.presentation?.verification?.state === 'verified'); assert.match(read.presentation.verification.until || JSON.stringify(read.presentation), /^\d{4}-\d{2}-\d{2}$/); assert(read.presentation.owner);
    await page.fill('[aria-label="Page owner"]', 'Ana'); await key('Enter'); await page.click('[aria-label=Verification]'); await page.click('text=Remove verification'); await page.waitForSelector('[aria-label=Verification] >> text=Not verified');
    read = await stored(note.id, value => value.presentation?.verification?.state === 'unverified'); assert.equal(read.presentation.owner, 'Ana'); assert.equal(read.presentation.verification.state, 'unverified');
  },
  async clickBelow() {
    // A click below the last block starts a new line there; nothing is saved by the click alone.
    const made = await open([p('Only line'), { type: 'horizontalRule' }]); const revision = (await app.call('notes-read', made.id)).revision; const box = await page.locator('.noteProse').boundingBox(), rule = await page.locator('.noteProse hr').boundingBox();
    await page.mouse.click(box.x + box.width / 2, Math.min(box.y + box.height - 10, rule.y + rule.height + 60)); await wait(100); assert.equal((await json()).content.at(-1).type, 'paragraph'); assert.equal((await app.call('notes-read', made.id)).revision, revision, 'The click alone saves nothing.');
    await type('New line'); assert.deepEqual((await json()).content.map(node => node.type === 'paragraph' ? node.content?.[0]?.text : node.type), ['Only line', 'horizontalRule', 'New line']);
  },
  async ownEmoji() {
    // /emoji › Upload: an own picture becomes an emoji in the text.
    await open(); await page.click('.noteProse'); await type('/emoji'); await key('Enter'); await page.waitForSelector('[aria-label="Icon picker"]'); await page.click('[aria-label="Icon picker"] [role=tab] >> text=Upload');
    await page.evaluate(base64 => { const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0)), transfer = new DataTransfer(); transfer.items.add(new File([bytes], 'owl.png', { type: 'image/png' })); document.querySelector('[aria-label="Icon picker"]').dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true })); }, png.toString('base64'));
    await page.waitForFunction(() => JSON.stringify(document.querySelector('.noteProse').editor.getJSON()).includes('pageIcon')); const icon = find(await json(), 'pageIcon')[0]; assert.match(icon.attrs.src, /^localflow-asset:/); await shot('own-emoji');
  },
  async reaction() {
    // React in the toolbar: the emoji is kept as a discussion on the words.
    await open([p('Nice idea here')]); await select('idea'); await key('Shift'); await page.waitForSelector('.noteToolbar[style*=left]'); await page.click('.noteToolbar [aria-label=React]'); await page.waitForSelector('[aria-label=Reaction] input:focus'); await type('thumbs up'); await page.waitForSelector('[aria-label=Reaction] .noteIconGrid button', { timeout: 30000 });
    await page.locator('[aria-label=Reaction] .noteIconGrid button').first().click(); await page.waitForFunction(() => JSON.stringify(document.querySelector('.noteProse').editor.getJSON()).includes('"comment"'));
    const threads = (await app.call('notes-call', 'commentsList', { pageId: note.id })).threads; assert.equal(threads.length, 1); assert(Object.keys(threads[0].comments[0].reactions || {}).length || threads[0].comments[0].text, 'The reaction is stored.'); assert.equal(threads[0].quote, 'idea');
  },
  async anchor() {
    // A link to a block opens the page there and scrolls the block into view.
    const target = await open([...Array.from({ length: 60 }, (_, index) => p(`Filler ${index}`)), { type: 'paragraph', attrs: { blockId: 'far-away' }, content: [{ type: 'text', text: 'The far block' }] }], 'Long target');
    await open([p('Go ', { type: 'mention', attrs: { kind: 'page', id: `${target.id}#block-far-away`, label: 'there' } })], 'Anchor source'); await page.click('.noteMention'); await page.waitForSelector(`.richNoteEditor[data-note-id="${target.id}"] .noteProse >> text=The far block`); await wait(400);
    const visible = await page.locator('.noteProse p >> text=The far block').evaluate(element => { const box = element.getBoundingClientRect(); return box.top >= 0 && box.bottom <= innerHeight; }); assert(visible, 'The block is in view.'); await shot('anchor');
  },
};

const failures = [];
await app.section('notes'); await page.waitForSelector('.notesPageTree'); await wait(200);
// The tree shows the first page made from outside only after the next change; one page warms it up.
await app.call('notes-create', { label: 'Warm up', content: 'x' }); await app.call('notes-create', { label: 'Warm up 2', content: 'x' }); await page.waitForSelector('.notesPageTreeRow >> text=Warm up 2', { timeout: 20000 }).catch(() => {});
for (const [name, run] of Object.entries(parts)) { if (chosen.length && !chosen.includes(name)) continue; const errors = app.errors.length; try { await run(); const found = app.errors.slice(errors).filter(error => !/recorder state|Failed to load resource|ERR_|net::/.test(error)); assert.deepEqual(found, [], `Errors in ${name}`); console.log(`ok ${name}`); } catch (error) { failures.push(name); console.log(`FAILED ${name}: ${error.stack || error.message}`); await page.keyboard.press('Escape').catch(() => {}); } }
await app.close(); if (failures.length) { console.log('Failed:', failures.join(', ')); process.exit(1); }
console.log('UI_EDITOR_FINISH_OK');
