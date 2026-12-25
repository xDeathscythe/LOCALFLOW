// Settings → Connections → Services in the built interface with the real host, against local stand-ins with made-up
// data: set up GitHub with a key, a synced database, a calendar subscription in the Notes calendar, a live bookmark.
//   node tests/ui-connect.test.mjs [--light] [--windows]   (LOCALFLOW_SHOTS=folder for screenshots)
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openApp } from './ui-harness.mjs';
import { webStandIn } from './connect-standins.mjs';

const platform = process.argv.includes('--windows') ? 'win' : 'mac', theme = process.argv.includes('--light') ? 'light' : 'dark', shots = process.env.LOCALFLOW_SHOTS;
const work = mkdtempSync(join(tmpdir(), 'localflow-ui-connect-')), mac = process.platform === 'darwin', keychain = join(work, 'test.keychain-db');
// macOS: a keychain of its own for the test, never the login keychain. Windows: DPAPI of the test user.
if (mac) execFileSync('security', ['create-keychain', '-p', 'test', keychain]);
const day = new Date(), stamp = (offset, hour) => { const date = new Date(day.getFullYear(), day.getMonth(), day.getDate() + offset, hour); return date.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z'); };
const issue = (number, title, extra = {}) => ({ number, title, state: 'open', user: { login: 'robin' }, assignees: [], labels: [{ name: 'made-up' }], created_at: '2026-11-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z', html_url: `https://github.example.test/acme/rocket/issues/${number}`, ...extra });
const web = await webStandIn({
  'GET /api/v3/user': request => request.headers.authorization === 'Bearer ghp_madeup' ? { json: { login: 'robin' } } : { status: 401, json: { message: 'Bad credentials' } },
  'GET /api/v3/repos/acme/rocket/issues': () => ({ json: [issue(1, 'Engine stalls'), issue(2, 'Fix thrust', { pull_request: { merged_at: '2026-12-03T00:00:00Z' }, state: 'closed' })] }),
  'GET /api/v3/repos/acme/rocket/pulls/2': () => ({ json: { ...issue(2, 'Fix thrust'), merged_at: '2026-12-03T00:00:00Z', state: 'closed', changed_files: 3 } }),
  'GET /calendar.ics': () => ({ type: 'text/calendar', text: ['BEGIN:VCALENDAR', 'X-WR-CALNAME:Made-up club', 'BEGIN:VEVENT', 'UID:club', `DTSTART:${stamp(0, 15)}`, `DTEND:${stamp(0, 16)}`, 'RRULE:FREQ=DAILY;COUNT=5', 'SUMMARY:Club practice', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n') }),
});
const app = await openApp({ platform, theme, env: mac ? { LOCALFLOW_KEYCHAIN: keychain } : {} }), { page } = app;
const shot = async name => { if (shots) await page.screenshot({ path: join(shots, `connect-${platform}-${theme}-${name}.png`) }); };
const card = () => page.locator('.connectServices');
try {
  await app.section('settings'); await page.getByRole('tab', { name: 'Connections' }).click(); await card().waitFor();
  for (const name of ['GitHub', 'GitLab', 'Jira', 'Linear', 'Slack', 'Mail']) assert.equal(await card().locator('article', { hasText: name }).first().locator('small').innerText(), name === 'GitHub' ? 'Off' : 'Off');
  await shot('off');
  // GitHub with a key and the address of a (stand-in) GitHub Enterprise.
  await card().locator('article[data-service="github"]').getByRole('button', { name: 'Set up' }).click();
  const form = page.getByRole('form', { name: 'GitHub connection' });
  await form.getByLabel('Personal access token (optional)').fill('ghp_madeup'); await form.getByLabel('GitHub Enterprise address (optional)').fill(web.url); await shot('github-form');
  await form.getByRole('button', { name: 'Save and test' }).click(); await card().getByText('Signed in as robin').first().waitFor();
  assert.ok(!(await page.content()).includes('ghp_madeup'), 'the key is not shown again');
  // A synced database of the repository.
  await card().getByRole('button', { name: 'New synced database' }).click(); const sync = page.getByRole('form', { name: 'New synced database' });
  await sync.getByRole('textbox').first().fill('acme/rocket'); await sync.getByLabel('Name in Notes (optional)').fill('Rocket'); await sync.getByRole('button', { name: 'Create and sync' }).click();
  await card().getByText('Synced 2 rows into Notes.').waitFor(); await card().getByText(/2 rows · refreshed/).waitFor();
  // A calendar by address.
  await card().getByRole('button', { name: 'Subscribe to a calendar' }).click(); const calendar = page.getByRole('form', { name: 'New calendar subscription' });
  await calendar.getByLabel('Calendar address').fill(`${web.url}/calendar.ics`); await calendar.getByRole('button', { name: 'Subscribe' }).click(); await card().getByText('Made-up club: 5 events').waitFor();
  await card().scrollIntoViewIfNeeded(); await shot('connected');

  // The synced database in Notes, the subscription in the calendar, a live bookmark.
  const tree = await app.call('notes-list'), rocket = tree.items.find(item => item.label === 'Rocket'); assert.ok(rocket, 'the synced database is in Notes');
  const host = new URL(web.url).host, pageWithLink = await app.call('notes-create', { label: 'Launch notes', document: { type: 'doc', content: [{ type: 'bookmark', attrs: { url: `http://${host}/acme/rocket/pull/2`, title: 'Fix thrust' } }] }, content: 'Fix thrust' });
  await app.section('notes'); await page.evaluate(detail => window.dispatchEvent(new CustomEvent('localflow-open-page', { detail })), { id: pageWithLink.id });
  await page.locator('.noteLiveState', { hasText: 'Merged' }).waitFor(); assert.match(await page.locator('.noteLiveLink').innerText(), /#2[\s\S]*3 files changed/); await shot('live-bookmark');
  await page.evaluate(detail => window.dispatchEvent(new CustomEvent('localflow-open-page', { detail })), { id: rocket.id }); await page.getByText('Engine stalls').first().waitFor(); await shot('synced-database');
  const pane = page.locator('.notesTreePane'); if (!(await pane.isVisible())) await page.keyboard.press(`${platform === 'mac' ? 'Meta' : 'Control'}+\\`);
  await pane.getByRole('button', { name: 'Calendar', exact: true }).click(); await page.locator('.wsEvent', { hasText: 'Club practice' }).first().waitFor(); await shot('calendar');
  assert.deepEqual(app.errors.filter(error => !/favicon|ERR_|Failed to load resource/.test(error)), []);
  console.log(`ok - connections in the interface (${platform}, ${theme})`);
} finally {
  await app.close(); await web.close(); if (mac) try { execFileSync('security', ['delete-keychain', keychain]); } catch { /* gone with the folder */ }
  rmSync(work, { recursive: true, force: true });
}
