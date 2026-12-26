// Headless built interface, real desktop service and notes store. No account, recording or summary request.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMeetingStore } from '../host/meetings/store.mjs';
import { createNotesService } from '../host/notes-service.mjs';
import { openApp, removeFolder } from './ui-harness.mjs';

const platform = process.argv.includes('--windows') ? 'windows' : 'mac';
for (const theme of ['light', 'dark', 'static-white', 'static-black']) {
  const profile = mkdtempSync(join(tmpdir(), 'meeting-speakers-ui-')), id = randomUUID();
  const notes = createNotesService(profile, () => {});
  const note = await notes.create({ kind: 'note', label: 'Test voices', content: '' });
  await notes.close();
  const store = createMeetingStore(profile), chunk = { id: 'remote-0', source: 'remote', startMs: 0, endMs: 8000 };
  const session = { id, noteId: note.id, title: note.label, state: 'completed', summaryState: 'ready', startedAt: Date.now(), elapsedMs: 8000, errors: [], chunks: [chunk], audioRetained: false,
    readable: true, speakerState: 'ready', speakerTurns: [[0, 2000, 1], [2000, 4000, 2], [4000, 6000, 1], [6000, 8000, null]], calendarEvent: { attendees: ['Ana', 'Lee'] } };
  store.completeChunk(session, chunk, { segments: ['Hello', 'Good morning', 'Welcome', 'Yes'].map((text, i) => ({ text, start: i * 2, end: i * 2 + 2 })) });
  store.saveSummary(id, { title: note.label, labels: {}, actions: [], overview: [], topics: [], keyPoints: [], decisions: [{ text: 'Welcome', evidence: ['remote-0-2'] }], openQuestions: [], nextSteps: [] });
  const app = await openApp({ profile, platform, theme, viewport: { width: 880, height: 800 } });
  try {
    const { page } = app, button = name => page.getByRole('button', { name, exact: true });
    await page.locator('.navList').waitFor({ state: 'attached' });
    await app.emit('meeting-event', { type: 'meeting-open-note', noteId: note.id });
    await button('Transcript').click();
    await button('Edit Speaker 1').first().click();
    await page.getByLabel('Choose attendee').selectOption({ label: 'Ana' });
    await button('Save name').click();
    await button('Edit Ana').nth(1).waitFor();
    await button('Edit Speaker 2').click();
    await page.getByLabel('Merge into').selectOption({ label: 'Ana' });
    await button('Merge').click();
    await button('Edit Speaker 2').waitFor({ state: 'detached' });
    assert.deepEqual(await page.locator('.meetingTranscript header').allTextContents().then(items => items.map(item => item.trim())), ['Ana', 'Speaker unclear']);
    await button('Summary').click();
    await page.locator('.meetingSource bdi').filter({ hasText: 'Ana' }).first().waitFor();
    assert.deepEqual(app.errors, []);
  } catch (error) { console.error(await app.page.locator('body').innerText(), app.errors, app.logs().slice(-500)); throw error; }
  finally { await app.close(); await removeFolder(profile); }
  console.log('SPEAKER_UI_OK', platform, theme);
}
