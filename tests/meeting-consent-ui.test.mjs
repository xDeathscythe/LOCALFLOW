import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMeetingService } from '../host/meetings/session.mjs';
import { createNotesService } from '../host/notes-service.mjs';
import { openApp, removeFolder } from './ui-harness.mjs';

const platform = process.argv.includes('--windows') ? 'windows' : 'mac';
const directory = mkdtempSync(join(tmpdir(), 'notice-ui-'));
const notes = createNotesService(directory, () => {});
const spoken = [];
let app;
const meetingService = await createMeetingService({
  directory, notes, transcription: {}, familiar: [], pollMs: 1e6,
  notify: value => void app?.emit('meeting-event', value),
  native: async (_, { action }) => action === 'probe' ? { supported: true, sessions: [], devices: [], candidates: [] }
    : { state: action === 'start' ? 'recording' : action === 'stop' ? 'stopped' : 'idle' },
  announce: (text, signal) => new Promise(resolve => { spoken.push({ text, signal }); signal.addEventListener('abort', resolve); }),
});
try {
  app = await openApp({ platform, meetingService });
  const { page } = app;
  page.setDefaultTimeout(8000);
  const button = name => page.getByRole('button', { name, exact: true });
  await app.section('meetings');
  await button('Copy notice').waitFor();
  assert.equal(spoken.length, 0);
  await button('Say it').click();
  await button('Stop notice').click();
  await button('Say it').waitFor();
  for (let i = 0; i < 50 && !spoken[0].signal.aborted; i++) await page.waitForTimeout(40);
  assert.ok(spoken[0].signal.aborted);
  await button('Meeting settings').click();
  const toggle = page.getByRole('switch', { name: 'Say the notice when a recording starts' });
  assert.equal(await toggle.isChecked(), false);
  await toggle.click();
  await page.waitForFunction(async () => (await window.localflow.meetingCall("status")).settings.sayNotice);
  await page.locator(".meetingSwitch:checked[aria-label^=Say]").waitFor();
  const text = 'Bonjour, cet appel est enregistré.';
  await page.getByLabel('Notice for the others', { exact: true }).fill(text);
  await page.getByLabel('Notice for the others', { exact: true }).blur();
  await page.waitForFunction(async text => (await window.localflow.meetingCall('status')).consent === text, text);
  await button('Back to meetings').click();
  assert.equal(spoken.length, 1);
  await button('Start transcription').click();
  await button('Stop notice').click();
  assert.equal(spoken[1].text, text);
  await button('Say it').click();
  await button('Stop notice').waitFor();
  await button('Finish').click();
  await button('Start transcription').waitFor();
  assert.equal(spoken.length, 3);
  assert.ok(spoken.every(job => job.signal.aborted));
  assert.deepEqual(app.errors, []);
  console.log('Silent notice controls passed', platform);
} finally {
  await app?.close();
  await meetingService.close();
  await notes.close();
  await removeFolder(directory);
}
