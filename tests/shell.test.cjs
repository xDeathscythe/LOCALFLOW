// The host side of the native shell: the events in the menu of the tray or menu bar icon, and the command search
// window being part of the build and of the window rights. The Rust side has its own tests (cargo test).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { trayEvents } = require('../host/tray-events.cjs');
const now = Date.parse('2026-12-24T10:00:00Z'), at = minutes => new Date(now + minutes * 60_000).toISOString();
const events = trayEvents([
  { summary: 'Later', start: { dateTime: at(120) }, end: { dateTime: at(150) }, htmlLink: 'https://calendar.example/later' },
  { summary: '  Weekly\n review ', start: { dateTime: at(-10) }, end: { dateTime: at(20) }, hangoutLink: 'https://meet.example/abc', htmlLink: 'https://calendar.example/x' },
  { summary: 'Over', start: { dateTime: at(-60) }, end: { dateTime: at(-30) } },
  { summary: 'Cancelled', status: 'cancelled', start: { dateTime: at(5) }, end: { dateTime: at(30) } },
  { start: { dateTime: at(30) }, end: { dateTime: at(60) }, htmlLink: 'javascript:alert(1)' },
  { summary: 'All day', start: { date: '2026-12-24' }, end: { date: '2026-12-25' } },
], now, 'en-GB');
assert.deepEqual(events.map(event => event.label.replace(/^\S+ \d\d:\d\d/, 'TIME')), ['Now · Weekly review', 'TIME · Scheduled meeting', 'TIME · Later']);
assert.equal(events[0].url, 'https://meet.example/abc', 'The video link comes first.');
assert.equal(events[1].url, '', 'Only https links are kept.');
assert.equal(events[2].endMs, now + 150 * 60_000);
assert.deepEqual(trayEvents(null), []);
assert.equal(trayEvents(Array.from({ length: 9 }, (_, index) => ({ summary: `${index}`, start: { dateTime: at(index + 1) }, end: { dateTime: at(index + 30) } })), now).length, 6);
const config = JSON.parse(fs.readFileSync('src-tauri/tauri.conf.json', 'utf8'));
assert(config.app.security.capabilities[0].windows.includes('command-search'), 'The search window may listen to events.');
assert.match(fs.readFileSync('vite.config.ts', 'utf8'), /'command\.html'/, 'The search window is built.');
console.log('NATIVE_SHELL_OK tray events, search window build and rights');
