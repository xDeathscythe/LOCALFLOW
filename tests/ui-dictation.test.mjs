// Hold to dictate with a fake microphone. Release must stop capture in the event itself.
import assert from 'node:assert/strict';
import { openApp } from './ui-harness.mjs';

const platform = process.argv.includes('--windows') ? 'windows' : 'mac';
const app = await openApp({ platform });
const { page } = app;
try {
  await app.section('settings');
  await page.getByRole('tab', { name: 'Dictation' }).click();
  const device = platform === 'windows' ? 'cuda' : 'mps';
  await app.emit('worker-progress', { speechRuntime: { model: 'large-v3', device, computeType: 'float16' } });
  await page.getByText((device === 'cuda' ? 'NVIDIA' : 'Apple') + ' GPU · large-v3').waitFor();
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => new MediaStream();
    window.MediaRecorder = class {
      static isTypeSupported() { return false; }
      start() { window.capturing = true; }
      stop() {
        window.capturing = false;
        this.ondataavailable({ data: new Blob(['synthetic']) });
        this.onstop();
      }
    };
    Object.assign(window.localflow, {
      saveAudioBuffer: async () => 'synthetic.wav',
      transcribeFile: async () => {
        window.transcriptions = (window.transcriptions || 0) + 1;
        return { rawText: 'Blue notebook', polishedText: '' };
      },
      pasteAudio: async path => { window.audioPasted = path; },
      pasteText: async text => { window.pasted = text; },
    });
  });
  await app.emit('dictation-hotkey', { event: 'pressed' });
  await page.waitForFunction(() => window.capturing);
  assert.equal(await page.evaluate(() => {
    window.__harnessSend('dictation-hotkey', { event: 'released' });
    return window.capturing;
  }), false);
  await page.waitForFunction(() => window.pasted === 'Blue notebook');
  // A paste-audio shortcut during the recorder's final flush still overrides dictation.
  await app.emit('dictation-hotkey', { event: 'pressed' });
  await page.waitForFunction(() => window.capturing);
  await page.evaluate(() => {
    window.__harnessSend('dictation-hotkey', { event: 'released' });
    window.__harnessSend('dictation-hotkey', { action: 'paste-audio', event: 'pressed' });
  });
  await page.waitForFunction(() => window.audioPasted === 'synthetic.wav');
  assert.equal(await page.evaluate(() => window.transcriptions), 1);
  assert.deepEqual(app.errors, []);
  console.log('DICTATION_RELEASE_AND_PASTE_OK', platform);
} finally {
  await app.close();
}
