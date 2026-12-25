// Everything outside Notes: history, files, settings, shortcuts, about, messages. Sizes, themes and labels of both systems.
//   node tests/ui-audit.test.mjs [screenshot folder]
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHistoryStore } from '../host/history-store.mjs';
import { openApp } from './ui-harness.mjs';

const [shots] = process.argv.slice(2);
if (shots) mkdirSync(shots, { recursive: true });
const seed = profile => {
  const temporary = join(profile, 'runtime/temp'); mkdirSync(temporary, { recursive: true });
  const store = createHistoryStore(profile, { temporary }), audio = join(temporary, 'recording-1-1.wav'); writeFileSync(audio, Buffer.alloc(2000)); writeFileSync(join(temporary, 'recording-9-9.wav'), Buffer.alloc(5000));
  store.add({ id: 'first', name: 'Recording 10:22', kind: 'dictation', path: audio, result: { rawText: 'Remember to call the printer about the poster', polishedText: '', language: 'en', duration: 12, segments: [] } });
  store.add({ id: 'second', name: 'interview.mp3', kind: 'import', path: join(profile, 'gone.mp3'), result: { rawText: 'A long talk about gardens', polishedText: 'A long talk about gardens.', duration: 95, segments: [] } }); store.close();
};
async function round({ theme, platform, viewport }) {
  const profile = mkdtempSync(join(tmpdir(), 'localflow-ui-audit-')); seed(profile);
  const app = await openApp({ profile, theme, platform, viewport }), { page } = app, tag = `${theme}-${viewport.width}-${platform}`;
  const main = page.locator('.workspace'), look = async name => {
    await page.waitForTimeout(300); if (shots) await page.screenshot({ path: join(shots, `${name}-${tag}.png`) });
    const found = await page.evaluate(() => {
      const seen = element => { const box = element.getBoundingClientRect(), style = getComputedStyle(element); return box.width > 0 && box.height > 0 && style.visibility !== 'hidden'; };
      const nameless = [...document.querySelectorAll('button,input,select,textarea')].filter(seen).filter(element => !(element.getAttribute('aria-label') || element.textContent.trim() || element.title || element.labels?.length || element.closest('[aria-hidden="true"]'))).map(element => element.outerHTML.slice(0, 120));
      const outside = [...document.querySelectorAll('.workspace button,.workspace input,.workspace select')].filter(seen).filter(element => { const box = element.getBoundingClientRect(); return box.right > innerWidth + 1; }).map(element => element.outerHTML.slice(0, 120));
      return { nameless, outside, foreign: document.body.innerText.match(/[čćžšđČĆŽŠĐ]\S*/g) || [], wide: document.documentElement.scrollWidth > innerWidth };
    });
    assert.deepEqual(found, { nameless: [], outside: [], foreign: [], wide: false }, `${name} ${tag}`);
  };
  try {
    // A host message is shown on every page and can be dismissed.
    await app.emit('host-error', 'A made-up host error.');
    await page.locator('.appNotice').waitFor(); await page.getByRole('button', { name: 'Dismiss message' }).click(); await page.locator('.appNotice').waitFor({ state: 'detached' });
    await app.section('history'); await main.getByText('Remember to call the printer').waitFor(); await look('history');
    await main.getByRole('searchbox', { name: 'Search transcripts' }).fill('GARDENS'); await main.getByText('Remember to call').waitFor({ state: 'detached' }); await main.getByRole('searchbox').fill('');
    await main.getByRole('button', { name: 'Copy Recording 10:22' }).click(); await page.waitForTimeout(150); assert(app.natives.some(([name, text]) => name === 'copy-text' && /printer/.test(text)));
    await main.getByRole('button', { name: 'Rename Recording 10:22' }).click(); await main.getByLabel('Transcript name').fill('Poster'); await page.keyboard.press('Enter'); await main.getByRole('article', { name: 'Poster' }).waitFor();
    await main.getByText('Remember to call the printer').click(); await page.getByLabel('Original transcript').waitFor(); assert.match(await page.getByLabel('Original transcript').inputValue(), /poster/); await look('transcribe'); await main.getByText('Recent recordings').waitFor();
    await app.section('history'); await main.getByRole('button', { name: 'Send Poster to a note' }).click(); await page.locator('.noteProse').getByText('Remember to call the printer').waitFor({ timeout: 15000 });
    await app.section('files'); await main.getByRole('article', { name: 'Poster' }).waitFor(); await main.getByText(/moved or deleted/).waitFor(); await look('files');
    await main.getByRole('button', { name: /^Show Poster in/ }).click(); await page.waitForTimeout(150); assert(app.natives.some(([name]) => name === 'reveal-path')); await main.getByRole('button', { name: 'Delete…' }).click(); await main.getByRole('button', { name: 'Delete them' }).click(); await main.getByText(/temporary recording/).waitFor({ state: 'detached' });
    await app.section('history'); await main.getByLabel('Save transcripts').click(); await main.getByText('New transcripts are not saved.').waitFor(); await main.getByRole('button', { name: 'Clear all' }).click(); await main.getByRole('button', { name: 'Delete all 2' }).click(); await main.getByText('No transcripts yet.').waitFor();
    await app.section('settings'); for (const tab of ['Dictation', 'Niwa & AI', 'Notes', 'Connections', 'General']) { await page.getByRole('tab', { name: tab }).click(); await page.waitForTimeout(400); await look(`settings-${tab.replace(/\W+/g, '-').toLowerCase()}`); }
    await page.keyboard.press('ArrowRight'); assert.equal(await page.getByRole('tab', { name: 'Dictation' }).getAttribute('aria-selected'), 'true'); assert.equal(await main.getByRole('button', { name: /^Hold to speak/ }).getAttribute('aria-pressed'), 'true');
    await page.getByRole('tab', { name: 'Niwa & AI' }).click(); await page.waitForFunction(() => !document.body.innerText.includes('Checking cleanup access'), null, { timeout: 20000 });
    await app.section('shortcuts'); await look('shortcuts'); await page.getByRole('button', { name: 'Edit Quick dictation' }).click(); await page.keyboard.down(platform === 'mac' ? 'Meta' : 'Alt'); assert.equal(await main.locator('.shortcutCapture kbd').innerText(), platform === 'mac' ? 'Cmd' : 'Alt'); await page.keyboard.up(platform === 'mac' ? 'Meta' : 'Alt'); await page.keyboard.press('Escape'); await main.locator('.shortcutCapture').waitFor({ state: 'detached' });
    await app.section('about'); await main.getByText(profile).waitFor(); await look('about'); await main.getByRole('button', { name: 'Releases' }).click(); await page.waitForTimeout(150); assert(app.natives.some(([name, url]) => name === 'open-url' && /releases$/.test(url)));
    await app.section('account'); await look('account'); await page.getByRole('button', { name: 'Scrub board' }).click(); await look('scrub'); assert.equal(await page.getByRole('button', { name: 'Scrub board' }).getAttribute('aria-current'), 'page');
    await app.section('niwa'); await page.locator('.brainHeader').getByRole('button', { name: 'Chat', exact: true }).click(); await page.getByLabel('Agent settings', { exact: true }).click(); await page.getByText(/^MCP connectors/).click(); const form = page.locator('.connectorSettings'); await form.getByLabel('Name').fill('tools'); await form.getByLabel('Address or command').fill('npx -y "my server"'); await form.getByRole('button', { name: 'Add connector' }).click(); await form.getByText('tools added').waitFor(); await look('chat'); await form.getByRole('checkbox', { name: /tools/ }).click(); await form.getByRole('button', { name: 'Remove tools' }).click(); await form.getByRole('button', { name: 'Remove tools' }).waitFor({ state: 'detached' });
    // Windows: the drag strip of the title bar must not cover the header's buttons.
    await app.section('notes'); await page.getByRole('button', { name: 'Ask AI' }).click(); await page.locator('.askPanel').waitFor(); await look('ask');
    assert.deepEqual(app.errors.filter(error => !/A made-up host error/.test(error)), []);
  } catch (error) { if (shots) await page.screenshot({ path: join(shots, `failed-${tag}.png`) }); error.message = `${tag}: ${error.message}`; throw error; }
  finally { await app.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); }
}
// Two at a time: enough to be quick without loading the computer.
await Promise.all([round({ theme: 'dark', platform: 'mac', viewport: { width: 1280, height: 820 } }), round({ theme: 'light', platform: 'win', viewport: { width: 900, height: 600 } })]);
await Promise.all([round({ theme: 'static-black', platform: 'win', viewport: { width: 1280, height: 820 } }), round({ theme: 'static-white', platform: 'mac', viewport: { width: 900, height: 600 } })]);
console.log('UI_AUDIT_OK: history, files, settings, shortcuts, about, account, scrub board, connectors, messages in four themes and two sizes');
