// A key pressed right after a click, before the browser has told the editor where the caret is now, writes at the new
// place and leaves alone what was selected before. On a busy computer that order is real; here it is made on purpose.
import assert from 'node:assert/strict';
import { openApp } from './ui-harness.mjs';

const platform = process.argv.includes('--windows') ? 'windows' : 'mac', app = await openApp({ platform }), { page } = app;
try {
  await app.section('notes'); await page.locator('.notesTreePane').waitFor();
  const made = await app.call('notes-create', { label: 'Journal', content: 'First paragraph.\n\n## Day 2\n\nSecond paragraph.' });
  await page.evaluate(id => window.dispatchEvent(new CustomEvent('localflow-open-page', { detail: { id } })), made.id);
  await page.locator('.noteProse h2').waitFor(); await page.locator('.noteProse').click(); await page.waitForTimeout(300);
  for (const key of ['keydown', 'beforeinput', 'paste']) {
    const { stale, now, text } = await page.evaluate(async key => {
      const body = document.querySelector('.noteProse'), { editor } = body, second = [...body.querySelectorAll('p')].find(item => item.textContent.startsWith('Second'));
      // The end of the first paragraph up to the heading is selected, as a double click there does.
      const end = 1 + 'First paragraph.'.length; editor.commands.setTextSelection({ from: end, to: end + 2 }); await new Promise(resolve => setTimeout(resolve, 80));
      getSelection().collapse(second.firstChild, 6); const stale = editor.state.selection.$head.parent.textContent;
      const data = new DataTransfer(); data.setData('text/plain', ' pasted'); if (key === 'paste') { second.dispatchEvent(new ClipboardEvent(key, { clipboardData: data, bubbles: true, cancelable: true })); return { stale, text: editor.getText({ blockSeparator: '|' }) }; }
      const event = key === 'keydown' ? new KeyboardEvent(key, { key: 'Shift', bubbles: true, cancelable: true }) : new InputEvent(key, { inputType: 'insertText', data: 'x', bubbles: true, cancelable: true });
      second.dispatchEvent(event); const { $head, empty } = editor.state.selection; return { stale, now: { text: $head.parent.textContent, at: $head.parentOffset, empty } };
    }, key);
    assert.equal(stale, 'Day 2', 'the test is made before the browser reports the caret'); if (key === 'paste') { assert.equal(text.replace(/\|$/, ''), 'First paragraph.|Day 2|Second pasted paragraph.'); continue; }
    assert.deepEqual(now, { text: 'Second paragraph.', at: 6, empty: true }, key);
  }
  await page.keyboard.type(' new'); await page.waitForTimeout(1200);
  assert.match((await app.call('notes-read', made.id)).content, /^First paragraph\.\n+## Day 2\n+Second pasted new paragraph\.\s*$/);
  assert.deepEqual(app.errors, []); console.log(`UI_FRESH_CARET_OK (${platform})`);
} finally { await app.close(); }
