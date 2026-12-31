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
  // Releasing during a slow microphone open must survive a second key-down.
  await page.evaluate(() => {
    window.pasted = '';
    const open = navigator.mediaDevices.getUserMedia;
    navigator.mediaDevices.getUserMedia = () => new Promise(resolve => {
      window.allowMic = () => { navigator.mediaDevices.getUserMedia = open; resolve(new MediaStream()); };
    });
    for (const event of ['pressed', 'released', 'pressed']) window.__harnessSend('dictation-hotkey', { event });
    window.allowMic();
  });
  await page.waitForFunction(() => window.pasted === 'Blue notebook' && !window.capturing);
  await app.emit('dictation-hotkey', { event: 'released' });
  assert.equal(await page.evaluate(() => window.transcriptions), 2);
  if (platform === 'mac') {
    // A hidden WKWebView can wait indefinitely for visibility before opening the microphone.
    await page.evaluate(() => {
      window.pasted = '';
      window.backgroundCalls = [];
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      window.localflow.backgroundDictation = async (id, discard) => {
        window.backgroundCalls.push([id ?? null, discard ?? false]);
        if (id == null) return 42;
        return discard ? null : 'background.m4a';
      };
      window.__harnessSend('dictation-hotkey', { event: 'pressed' });
      window.__harnessSend('dictation-hotkey', { event: 'released' });
    });
    await page.waitForFunction(() => window.pasted === 'Blue notebook');
    assert.deepEqual(await page.evaluate(() => window.backgroundCalls), [[null, false], [42, false]]);
    await page.evaluate(() => {
      window.__harnessSend('dictation-hotkey', { event: 'pressed' });
      window.__harnessSend('dictation-hotkey', { action: 'reset-session', event: 'pressed' });
    });
    await page.waitForFunction(() => window.backgroundCalls.length === 4);
    assert.deepEqual(await page.evaluate(() => window.backgroundCalls[3]), [42, true]);
    await page.evaluate(() => { delete document.hidden; delete window.localflow.backgroundDictation; });
  }
  // Press to talk: the next dictation can begin while the last text is still being pasted.
  await page.getByRole('button', { name: /^Press to speak/ }).click();
  await page.evaluate(() => { window.pasted = ''; window.localflow.pasteText = text => new Promise(resolve => { window.pasted = text; window.finishPaste = resolve; }); });
  await app.emit('dictation-hotkey', { event: 'pressed' }); await page.waitForFunction(() => window.capturing);
  await app.emit('dictation-hotkey', { event: 'released' });
  assert.equal(await page.evaluate(() => window.capturing), true, 'Press to speak waits for the next press');
  await app.emit('dictation-hotkey', { event: 'pressed' }); await page.waitForFunction(() => window.pasted === 'Blue notebook' && !window.capturing);
  await app.emit('dictation-hotkey', { event: 'pressed' }); await page.waitForFunction(() => window.capturing);
  await page.evaluate(() => { window.pasted = ''; window.finishPaste(true); });
  await app.emit('dictation-hotkey', { event: 'pressed' }); await page.waitForFunction(() => window.pasted === 'Blue notebook' && !window.capturing);
  assert.deepEqual(app.errors, []);
  console.log('DICTATION_RELEASE_AND_PASTE_OK', platform);
} finally {
  await app.close();
}
