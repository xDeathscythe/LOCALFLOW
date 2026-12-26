// Code tidying in more languages, own grammars, embeds of any page that allows frames, spelling corrections in the
// own menu and the place search, in the built interface with the real host and the content security policy of the shell.
//   node tests/ui-blocks-more.test.mjs [part …] [--windows] [--light]
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { openApp } from './ui-harness.mjs';

const windows = process.argv.includes('--windows'), theme = process.argv.includes('--light') ? 'light' : 'dark', chosen = process.argv.slice(2).filter(value => !value.startsWith('--'));
// Pages of this computer stand in for web sites: one that allows frames, one that forbids them, GitHub's gist API.
const site = http.createServer((request, response) => {
  if (request.url === '/deny') response.setHeader('X-Frame-Options', 'DENY');
  if (request.url.startsWith('/gists/')) return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ description: 'Shared snippet', html_url: 'https://gist.github.com/ana/0123456789abcdef0123', files: { 'hello.py': { filename: 'hello.py', language: 'Python', content: 'print("hello")\n' } } }));
  response.writeHead(200, { 'Content-Type': 'text/html' }).end('<html><body style="background:#2a6;color:#fff;font:20px sans-serif">Framed page</body></html>');
});
await new Promise(resolve => site.listen(0, '127.0.0.1', resolve)); const base = `http://127.0.0.1:${site.address().port}`;
const app = await openApp({ platform: windows ? 'windows' : 'mac', theme, csp: true, frameHosts: [base], env: { LOCALFLOW_LINK_PREVIEW_TEST: '1', LOCALFLOW_GIST_API: base } }), { page } = app;
const mod = windows ? 'Control' : 'Meta', wait = ms => page.waitForTimeout(ms);
const shot = async name => { if (process.env.LOCALFLOW_SHOTS) await page.screenshot({ path: path.join(process.env.LOCALFLOW_SHOTS, `${theme}-${windows ? 'windows' : 'mac'}-${name}.png`) }); };
let count = 0;
const open = async content => {
  const label = `Page ${++count}`, note = await app.call('notes-create', { label, content: '', document: { type: 'doc', content } }); await page.locator('.notesPageTreeRow', { hasText: label }).first().click();
  await page.waitForFunction(id => document.querySelector(`.richNoteEditor[data-note-id="${id}"] .noteProse`)?.editor, note.id); await wait(150); return note;
};
const inEditor = (work, value) => page.evaluate(([source, value]) => { const editor = document.querySelector('.noteDocumentScroll .noteProse').editor; return (0, eval)(`(${source})`)(editor, value); }, [work.toString(), value]);
const code = (language, text) => ({ type: 'codeBlock', attrs: { language }, content: [{ type: 'text', text }] });

const parts = {
  async code() {
    const cases = [
      ['sql', 'select a,b from t where a=1', 'SELECT\n  a,\n  b\nFROM\n  t\nWHERE\n  a = 1'],
      ['xml', '<a><b x="1">t</b><c/></a>', '<a>\n  <b x="1">t</b>\n  <c/>\n</a>'],
      ['php', '<?php function f($a){return $a+1;}', '<?php function f($a)\n{\n    return $a + 1;\n}'],
      ['python', 'def f( a,b ):\n  return a+b', 'def f(a, b):\n    return a + b'],
      ['rust', 'fn main(){let x=1;println!("{}",x);}', 'fn main() {\n    let x = 1;\n    println!("{}", x);\n}'],
      ['go', 'package main\nfunc main(){x:=1\n_=x}', 'package main\n\nfunc main() {\n\tx := 1\n\t_ = x\n}'],
      ['toml', 'a=1\n[b]\nc=[1,2]', 'a = 1\n\n[b]\nc = [1, 2]'],
      ['bash', 'if [ -f a ];then\necho hi;fi', 'if [ -f a ]; then\n  echo hi\nfi'],
      ['zig', 'const x=1;pub fn main() void{_=x;}', 'const x = 1;\npub fn main() void {\n    _ = x;\n}'],
      ['c', 'int main(){int x=1;return x;}', 'int main() {\n  int x = 1;\n  return x;\n}'],
      ['java', 'class A{void f(){int x=1;}}', 'class A {\n    void f() {\n        int x = 1;\n    }\n}'],
      ['c#', 'class A{void F(){var x=1;}}', 'class A\n{\n    void F()\n    {\n        var x = 1;\n    }\n}'],
    ];
    await open(cases.map(([language, text]) => code(language, text)));
    for (const [index, [language, , expected]] of cases.entries()) {
      const block = page.locator('.noteCode').nth(index); await block.scrollIntoViewIfNeeded(); await block.hover(); await block.locator('[aria-label="Code options"]').click(); await page.click('[role=menuitem] >> text=Tidy code');
      await page.waitForFunction(([index, expected]) => document.querySelectorAll('.noteCode pre')[index].textContent === expected, [index, expected], { timeout: 15000 }).catch(async () => { throw new Error(`${language}: ${JSON.stringify(await block.locator('pre').textContent())} ${await block.locator('[role=alert]').textContent().catch(() => '')} ${app.errors.join('\n')}`); });
    }
    // A mistake is named, the code stays.
    await open([code('python', 'def (:')]); await page.hover('.noteCode'); await page.click('[aria-label="Code options"]'); await page.click('[role=menuitem] >> text=Tidy code'); await page.waitForSelector('.noteCode [role=alert]:has-text("Python could not be tidied")'); assert.equal(await page.locator('.noteCode pre').textContent(), 'def (:');
    // Own grammars colour the languages highlight.js does not have.
    await open([code('solidity', 'contract Token { function transfer(address to) public {} }'), code('zig', 'const std = @import("std");'), code('hcl', 'resource "x" "y" {\n  count = 2 # two\n}'), code('racket', '#lang racket\n(define x #t)'), code('abap', 'DATA x TYPE i. " note')]);
    await page.waitForSelector('.noteCode >> nth=0 >> .hljs-keyword:text("contract")'); await page.waitForSelector('.noteCode >> nth=1 >> .hljs-built_in:text("@import")'); await page.waitForSelector('.noteCode >> nth=2 >> .hljs-comment'); await page.waitForSelector('.noteCode >> nth=3 >> .hljs-meta'); await page.waitForSelector('.noteCode >> nth=4 >> .hljs-comment');
    await shot('code-grammars');
  },
  async embed() {
    await open([{ type: 'embed', attrs: { url: base + '/open' } }, { type: 'embed', attrs: { url: base + '/deny' } }, { type: 'embed', attrs: { url: 'https://gist.github.com/ana/0123456789abcdef0123' } }, { type: 'embed', attrs: { url: 'https://projects.invisionapp.com/share/ABC' } }]);
    // A page that allows frames is shown; its content loads under the policy of the shell.
    await page.waitForSelector(`.noteEmbed iframe[src="${base}/open"]`); assert.equal(await page.frameLocator('.noteEmbed iframe').first().locator('body').textContent(), 'Framed page');
    await page.waitForSelector('.noteFileCard:has-text("This site cannot be shown inside a page.") .noteEmbedReason:text("The site forbids showing its pages inside other apps.")');
    await page.locator('.noteEmbed').nth(3).scrollIntoViewIfNeeded(); await page.waitForSelector('.noteEmbedCode figcaption:has-text("hello.py")'); assert.equal(await page.locator('.noteEmbedCode pre').textContent(), 'print("hello")\n');
    await page.waitForSelector('.noteEmbedReason:text("InVision closed its service at the end of 2024; its links no longer open.")');
    await wait(300); await shot('embeds');
    // The refused page becomes a bookmark with one click.
    await page.click('.noteFileCard:has-text("127.0.0.1") >> text=Use a bookmark'); await page.waitForFunction(() => document.querySelector('.noteDocumentScroll .noteProse').editor.getJSON().content.some(node => node.type === 'bookmark'));
    // Any https link that is pasted can be embedded.
    await open([{ type: 'paragraph' }]); await page.click('.noteProse');
    await inEditor(editor => { const transfer = new DataTransfer(); transfer.setData('text/plain', 'https://pages.example.org/report'); editor.view.dom.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true })); });
    await page.waitForSelector('[role=menu][aria-label="Pasted link"] >> text=Embed page'); await page.keyboard.press('Escape');
  },
};

try {
  await app.section('notes'); await page.waitForSelector('.notesPageTree'); await wait(200);
  for (const [name, run] of Object.entries(parts)) if (!chosen.length || chosen.includes(name)) { await run(); console.log(`ok ${name}`); }
  assert.deepEqual(app.errors.filter(error => !/Failed to load resource|net::ERR/.test(error)), [], 'No errors in the page.');
  console.log(`UI_BLOCKS_MORE_OK ${windows ? 'windows' : 'mac'} ${theme}`);
} finally { await app.close(); site.close(); }
