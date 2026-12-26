import assert from 'node:assert/strict';
import { openApp } from './ui-harness.mjs';

const windows = process.argv.includes('--windows');
const app = await openApp({ platform: windows ? 'windows' : 'mac', theme: process.argv.includes('--static') ? (windows ? 'static-white' : 'static-black') : (windows ? 'light' : 'dark') });
const { page } = app;
try {
  await page.locator('.profileTrigger').waitFor();
  const notice = page.locator('.inputNotice');
  await app.emit('input-access', { listen: 'refused', post: 'ready', mouse: 'ready' });
  await notice.waitFor();
  assert.match(await notice.innerText(), windows ? /Keyboard shortcuts/ : /switch LocalFlow off and on/);
  if (!windows) {
    await notice.getByRole('button', { name: 'Open Input Monitoring' }).click();
    assert.deepEqual(app.natives.filter(([method]) => method === 'input-settings').at(-1), ['input-settings', 'listen']);
  }
  await notice.getByLabel('Dismiss message').click();
  await app.section('settings');
  await page.locator('[data-tab="dictation"]').click();
  const panel = page.getByRole('tabpanel', { name: 'Dictation' });
  await panel.getByText('Automatic paste', { exact: false }).first().waitFor();
  assert.match(await panel.innerText(), windows ? /Last paste succeeded/ : /Accessibility\s+Ready/);
  await app.emit('input-access', { listen: 'ready', post: 'refused', mouse: 'ready' });
  if (!windows) await panel.getByRole('button', { name: 'Open Accessibility' }).waitFor();

  // Exercise the dictation path without a microphone, model, native clipboard or real keystrokes.
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => new MediaStream();
    window.MediaRecorder = class {
      static isTypeSupported() { return false; }
      start() { window.testRecording = true; }
      stop() { this.ondataavailable({ data: new Blob(['audio']) }); this.onstop(); }
    };
    window.localflow.saveAudioBuffer = async () => 'fixture.webm';
    window.localflow.transcribeFile = async () => ({ rawText: 'before cleanup', polishedText: 'Živeli 日本語' });
    const overlay = window.localflow.setRecordingOverlayState;
    window.localflow.setRecordingOverlayState = state => { if (!state.starting) overlay(state); };
  });
  app.answers['prepare-paste'] = [42];
  await app.emit('edge-action', 'microphone');
  await page.waitForFunction(() => window.testRecording);
  await app.emit('edge-action', 'microphone');
  await notice.getByText(/transcript is on the clipboard/).waitFor();
  assert.deepEqual(app.natives.filter(([name]) => name.endsWith('-paste')), [
    ['prepare-paste', 'Živeli 日本語'], ['finish-paste', 42, false],
  ]);
  if (!windows) {
    await notice.getByRole('button', { name: 'Open Accessibility' }).click();
    assert.deepEqual(app.natives.filter(([method]) => method === 'input-settings').at(-1), ['input-settings', 'post']);
  }
  await notice.getByLabel('Dismiss message').click();
  await app.emit('input-access', { listen: 'ready', post: 'ready', mouse: 'ready' });
  await notice.waitFor({ state: 'hidden' });
  assert.deepEqual(app.errors, []);
  console.log('INPUT_ACCESS_UI_OK', windows ? 'Windows' : 'macOS');
} finally { await app.close(); }
