// Calendar settings, free times, declined events, notices per kind, and the website export with own links, addresses,
// share picture, sitemap and 404 page. Made-up data in a temporary profile only.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createNotesService } from '../host/notes-service.mjs';
import { documentOf } from '../host/notes/import/html.mjs';
import { webSlug, siteLinks, siteAddress } from '../host/notes/export/site-extras.mjs';
import { freeText, freeTimes } from '../src/components/notes/workspace/calendar-free.ts';

process.env.LOCALFLOW_TEST_NO_WARMUP = '1';
const require = createRequire(import.meta.url), { createExportHost } = require('../host/notes/export/export-host.cjs'), { createWorkspaceHost } = require('../host/notes/workspace/workspace-host.cjs');
const directory = mkdtempSync(join(tmpdir(), 'localflow-calendar-site-')), profile = join(directory, 'profile'); mkdirSync(profile); const notes = createNotesService(profile, () => {});
try {
  // Free times: busy entries, all-day entries and declined events; working hours; weekends.
  const days = freeTimes([{ start: '2026-12-28T10:00', end: '2026-12-28T11:30' }, { start: '2026-12-28T13:00', end: '2026-12-28T13:15' }, { start: '2026-12-28', end: null, allDay: true }, { start: '2026-12-29T09:00', end: '2026-12-29T17:00', declined: true }, { start: '2026-12-30T08:00', end: '2026-12-30T18:00' }], { from: '2026-12-26', to: '2026-12-30', hours: [9, 17], minutes: 30, now: new Date(2026, 11, 20).getTime() });
  assert.deepEqual(days, [{ day: '2026-12-28', slots: [[540, 600], [690, 780], [795, 1020]] }, { day: '2026-12-29', slots: [[540, 1020]] }], 'weekend, the 15 minutes before 13:15 and a full day are left out');
  assert.equal(freeTimes([], { from: '2026-12-26', to: '2026-12-27', weekends: true, now: 0 }).length, 2); assert.deepEqual(freeTimes([], { from: '2026-12-28', to: '2026-12-28', now: new Date(2026, 11, 28, 16, 40).getTime() }), [], 'what has passed today is not free');
  const text = freeText(days, { hour12: false, zone: 'Europe/Berlin' }); assert.equal(text.split('\n').length, 3); assert.match(text, /0?9:00.10:00, 11:30.13:00, 13:15.17:00/); assert.match(text, /\(Europe\/Berlin\)$/);

  // Calendar settings are kept, wrong values are dropped; old settings open unchanged.
  const saved = (await notes.call('workspaceSave', { calendar: { sources: [], reminders: true, google: true, view: 'days', days: 4, zone2: 'Asia/Tokyo', declined: true, colors: { 'team@example': 'green', reminders: 'red' }, workHours: [8, 18], hour12: false } })).calendar;
  assert.deepEqual([saved.view, saved.days, saved.zone2, saved.declined, saved.colors.reminders, saved.workHours, saved.hour12], ['days', 4, 'Asia/Tokyo', true, 'red', [8, 18], false]);
  const wrong = (await notes.call('workspaceSave', { calendar: { sources: [], view: 'year', days: 40, workHours: [18, 8] } })).calendar; assert.deepEqual([wrong.view, wrong.days, wrong.workHours, wrong.reminders], [undefined, undefined, undefined, true]);
  const quiet = (await notes.call('workspaceSave', { settings: { quietKinds: ['backup', 'backup', 'automation'] } })).settings; assert.deepEqual(quiet.quietKinds, ['backup', 'automation']);

  // System notifications skip the quiet kinds but the inbox keeps them; declined Google events are marked.
  const shown = [], page = await notes.create({ label: 'Plan' }), host = createWorkspaceHost({ directory: profile, native: async (method, value) => { if (method === 'notes-notify') shown.push(value.title); }, notify: () => {}, getNotes: async () => notes, report: () => {} });
  await host.inboxAdd({ kind: 'automation', title: 'Quiet one', pageId: page.id }); await host.inboxAdd({ kind: 'reminder', title: 'Loud one', pageId: page.id });
  assert.deepEqual(shown, ['Loud one']); assert.deepEqual((await notes.call('inboxList', {})).items.map(item => item.title), ['Loud one', 'Quiet one']);
  mkdirSync(join(profile, 'account')); writeFileSync(join(profile, 'account', 'calendar.json'), JSON.stringify({ ownerId: 'x', enabled: true, selected: ['team'], calendars: [{ id: 'team', summary: 'Team', backgroundColor: '#336699' }], entries: { team: { items: [{ id: 'a', summary: 'Standup', start: { dateTime: '2026-12-28T09:00:00Z' }, end: { dateTime: '2026-12-28T09:15:00Z' } }, { id: 'b', summary: 'Offsite', start: { dateTime: '2026-12-28T12:00:00Z' }, end: { dateTime: '2026-12-28T13:00:00Z' }, attendees: [{ email: 'me@example.com', self: true, responseStatus: 'declined' }, { email: 'other@example.com', responseStatus: 'accepted' }] }] } } }));
  const google = await host.calendarGoogle({ from: '2026-12-27', to: '2026-12-29' }); assert.deepEqual(google.entries.map(entry => [entry.title, Boolean(entry.declined)]), [['Standup', false], ['Offsite', true]]);

  // Comment threads answered from the inbox keep their earlier comments.
  const thread = await notes.call('commentsSave', { pageId: page.id, thread: { id: 't1', kind: 'page', resolved: false, comments: [{ id: 'c1', text: 'Is the plan ready?', by: 'Mira Sample' }] } });
  const all = (await notes.call('commentsAll', {})).threads; assert.equal(all[0].page, 'Plan'); const { page: _label, updatedAt: _updated, pageId: _page, ...rest } = all[0];
  await notes.call('commentsSave', { pageId: page.id, thread: { ...rest, comments: [...thread.comments, { id: 'c2', text: 'Yes, tomorrow.', by: 'Me' }] } }); assert.deepEqual((await notes.call('commentsList', { pageId: page.id })).threads[0].comments.map(comment => comment.text), ['Is the plan ready?', 'Yes, tomorrow.']);

  // Addresses and links.
  assert.deepEqual([webSlug('Über uns & Team'), webSlug('日本語 ページ'), webSlug('NUL'), webSlug('???')], ['uber-uns-team', '日本語-ページ', 'nul-page', 'page']);
  assert.throws(() => siteLinks([{ label: 'Bad', url: 'javascript:alert(1)' }]), /needs an address/); assert.equal(siteAddress('https://example.com/notes'), 'https://example.com/notes/'); assert.throws(() => siteAddress('ftp://x'), /https/);

  // The website: own links, short and own addresses, link previews, sitemap, robots, 404.
  const root = await notes.create({ label: 'Garden Club', content: '# Welcome\n\nWe meet on **Fridays**.' }), about = await notes.create({ label: 'Über uns', parentId: root.id, content: 'All about us.' }), events = await notes.create({ label: 'Events', parentId: root.id, content: 'Spring fair.' }), twin = await notes.create({ label: 'Events!', parentId: root.id, content: 'Same address.' });
  const picture = join(directory, 'share.png'); writeFileSync(picture, Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex'));
  let answers = [], wake; const native = async (method, value) => value?.directory || method === 'open-dialog' ? [answers.shift()] : answers.shift();
  const exports = createExportHost({ directory: profile, native, notify: (_, event) => { if (['done', 'failed', 'cancelled'].includes(event.job.status)) wake(event.job); }, getNotes: async () => notes, runtime: { resourcesRoot: () => fileURLToPath(new URL('..', import.meta.url)) } });
  await assert.rejects(exports.exportStart({ format: 'site', title: 'x', image: picture }), /picture for link previews again/, 'only a picked picture is copied');
  answers = [picture]; assert.equal((await exports.exportPickPicture()).name, 'share.png');
  const folder = join(directory, 'site'); mkdirSync(folder); answers = [folder]; let ended = new Promise(resolve => { wake = resolve; });
  await exports.exportStart({ format: 'site', title: 'Garden Club', ids: [root.id], description: 'Plants and people', siteUrl: 'https://example.com/garden', image: picture, links: [{ label: 'Contact', url: 'mailto:club@example.com' }, { label: 'About', url: `localflow-note://${about.id}` }, { label: 'Blog', url: 'https://example.com/blog' }], addresses: { [events.id]: 'Our Events' } });
  const job = await ended; assert.equal(job.status, 'done', job.error);
  const pages = readdirSync(join(folder, 'pages'), { recursive: true }).map(String).sort(); assert.deepEqual(pages, ['garden-club', 'garden-club/events.html', 'garden-club/our-events.html', 'garden-club/uber-uns.html'].map(name => name.replace(/\//g, process.platform === 'win32' ? '\\' : '/')));
  for (const name of ['index.html', '404.html', 'sitemap.xml', 'robots.txt', 'share.png']) assert(existsSync(join(folder, name)), name);
  const index = readFileSync(join(folder, 'index.html'), 'utf8'), about$ = readFileSync(join(folder, 'pages', 'garden-club', 'uber-uns.html'), 'utf8');
  assert(index.includes('<meta property="og:image" content="https://example.com/garden/share.png">') && index.includes('<link rel="canonical" href="https://example.com/garden/">') && index.includes('content="Plants and people"'));
  assert(index.includes('<nav class="links"') && index.includes('href="mailto:club@example.com"') && index.includes('href="pages/garden-club/uber-uns.html"') && index.includes('rel="noopener"'));
  assert(about$.includes('href="../../index.html"') && about$.includes('og:url" content="https://example.com/garden/pages/garden-club/uber-uns.html"'));
  assert.match(readFileSync(join(folder, 'sitemap.xml'), 'utf8'), /<loc>https:\/\/example\.com\/garden\/pages\/garden-club\/our-events\.html<\/loc>/); assert.match(readFileSync(join(folder, 'robots.txt'), 'utf8'), /Sitemap: https:\/\/example\.com\/garden\/sitemap\.xml/);
  const missing = readFileSync(join(folder, '404.html'), 'utf8'); assert(missing.includes('<base href="https://example.com/garden/">') && missing.includes('Page not found') && missing.includes('href="index.html"') && missing.includes('noindex'));
  // Every local link of every page leads to a file of the site.
  const files = readdirSync(folder, { recursive: true }).map(String).map(name => name.replace(/\\/g, '/'));
  for (const name of files.filter(name => name.endsWith('.html') && name !== '404.html')) for (const element of documentOf(readFileSync(join(folder, name), 'utf8')).querySelectorAll('[href],[src]')) { const value = element.getAttribute('href') || element.getAttribute('src'); if (/^(https?:|mailto:|#|data:)/.test(value)) continue; const path = new URL(value.split('#')[0], `http://x/${name.split('/').map(encodeURIComponent).join('/')}`).pathname.slice(1).split('/').map(decodeURIComponent).join('/'); assert(files.includes(path), `${name}: ${value}`); }
  // Readable titles stay possible; a second export into the folder clears the old one, also the share picture; "do not list" closes robots.
  answers = [folder]; ended = new Promise(resolve => { wake = resolve; }); await exports.exportStart({ format: 'site', title: 'Garden Club', ids: [root.id], slugs: 'title', index: false }); assert.equal((await ended).status, 'done');
  assert(existsSync(join(folder, 'pages', 'Garden Club', 'Über uns.html')) || existsSync(join(folder, 'pages', 'Garden Club', 'Über uns.html'.normalize('NFD')))); assert(!existsSync(join(folder, 'share.png')) && !existsSync(join(folder, 'sitemap.xml'))); assert.match(readFileSync(join(folder, 'robots.txt'), 'utf8'), /Disallow: \//);
  void twin;
  console.log('NOTES_CALENDAR_SITE_OK: free times, calendar settings, quiet notice kinds, declined events, inbox replies, website links, addresses, share picture, sitemap, 404');
} finally { await notes.close(); rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
