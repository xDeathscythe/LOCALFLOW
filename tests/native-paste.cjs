const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

module.exports = async function checkPaste(page, pid, directory) {
  await page.evaluate(() => window.__TAURI__.core.invoke('native_call', { method: 'edge-action', args: ['transcribe'] }));
  await page.locator('.meetingsPage').waitFor({ timeout: 5000 });
  const go = async name => {
    await page.locator('.profileTrigger').click();
    await page.locator('[data-section="' + name + '"]').click();
  };
  await go('settings');
  await page.locator('[data-tab="shortcuts"]').click();
  for (const [label, keys] of [['Voice prompt', 'Ctrl + F8'], ['Paste audio', 'Ctrl + F9']]) {
    const row = page.locator('.shortcutList article').filter({ hasText: label });
    await row.locator('kbd').filter({ hasText: keys }).waitFor({ timeout: 5000 });
  }
  await page.screenshot({ path: path.join(directory, 'shortcuts.png') });
  await page.locator('[data-tab="general"]').click();
  const prompt = page.getByRole('article', { name: 'Voice prompt', exact: true });
  const repeat = page.getByRole('article', { name: 'Paste audio', exact: true });
  await prompt.getByText('Ctrl + F8').waitFor({ timeout: 5000 });
  await repeat.getByText('Ctrl + F9').waitFor({ timeout: 5000 });
  await page.screenshot({ path: path.join(directory, 'voice-settings.png') });
  await prompt.getByRole('button', { name: 'Edit' }).click();
  await page.keyboard.press('Control+F9');
  await prompt.getByRole('button', { name: 'Save' }).click();
  await page.locator('.settingsGroup [role="alert"]').filter({ hasText: 'Paste audio' }).waitFor({ timeout: 3000 });
  await page.keyboard.press('Control+F7');
  await prompt.getByRole('button', { name: 'Save' }).click();
  await prompt.locator('.shortcutBinding').filter({ hasText: 'Ctrl + F7' }).waitFor({ timeout: 3000 });
  assert.deepEqual(await page.evaluate(async () => (await window.localflow.getShortcuts())['voice-prompt'].keys), [17, 118]);
  await page.locator('[data-tab="shortcuts"]').click();
  assert.equal(await prompt.locator('kbd').textContent(), 'Ctrl + F7');
  assert.equal(await repeat.locator('kbd').textContent(), 'Ctrl + F9');
  console.log('VOICE_SHORTCUT_SETTINGS_OK', directory);
  if (process.argv.includes('--voice-shortcuts')) return;
  await go('transcribe');
  const oldClipboard=spawnSync('powershell.exe',['-NoProfile','-Command','[Console]::Write([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string](Get-Clipboard -Raw))))'],{windowsHide:true,encoding:'utf8'});
  await page.evaluate(()=>{const input=document.createElement('textarea');input.id='native-paste-proof';input.style.cssText='position:fixed;top:40px;left:350px;z-index:99999;width:500px;height:60px';document.body.append(input);});
  await page.locator('#native-paste-proof').click();
  const foreground=spawnSync('powershell.exe',['-NoProfile','-Command',`Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public class LocalFlowForeground{[DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();[DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);}'; [uint32]$owner=0;[void][LocalFlowForeground]::GetWindowThreadProcessId([LocalFlowForeground]::GetForegroundWindow(),[ref]$owner);[Console]::Write($owner)`],{windowsHide:true,encoding:'utf8'});
  assert.equal(foreground.status,0,foreground.stderr);
  assert.equal(Number(foreground.stdout),pid,'Only paste into the owned test application.');
  try{
    await page.evaluate(()=>window.localflow.copyText('Previous clipboard'));
    assert.equal(await page.evaluate(()=>window.localflow.pasteText('日本語 مرحبا Živeli')),true);
    const restored=spawnSync('powershell.exe',['-NoProfile','-Command','[Console]::Write([string](Get-Clipboard -Raw))'],{windowsHide:true,encoding:'utf8'});
    assert.equal(restored.stdout,'Previous clipboard');
    await page.waitForFunction(()=>document.querySelector('#native-paste-proof').value==='日本語 مرحبا Živeli');
    return await checkAudio(page, go, directory);
  }finally{
    if(oldClipboard.status===0)await page.evaluate(text=>window.localflow.copyText(text),Buffer.from(oldClipboard.stdout.trim(),'base64').toString('utf8'));
    await page.evaluate(()=>document.querySelector('#native-paste-proof').remove());
  }
};

async function checkAudio(page, go, directory) {
  const hotkey = (action, event = 'pressed') => page.evaluate(payload =>
    window.__TAURI__.event.emitTo('main', 'dictation-hotkey', payload), { type: 'hotkey', action, event });
  const waitForFiles = async count => {
    await page.waitForFunction(n => window.audioTest.files.length >= n || document.querySelector('.transcribeView [role="alert"]'), count, { timeout: 5000 });
    assert.equal(await page.locator('.transcribeView [role="alert"]').count(), 0, await page.locator('.transcribeView [role="alert"]').allTextContents().then(errors => errors.join(' ')));
  };
  await page.evaluate(() => {
    const api = window.localflow;
    const target = document.querySelector('#native-paste-proof');
    const test = window.audioTest = { files: [], attempts: [], transcriptions: [], text: [], api: { ...api } };
    api.transcribeFile = async ({ path }) => { test.transcriptions.push(path); return { rawText: 'test' }; };
    api.pasteText = async text => { test.text.push(text); return true; };
    api.pasteAudio = path => {
      if (!document.hasFocus() || document.activeElement !== target) throw Error('Lost test focus');
      test.attempts.push(path);
      return test.api.pasteAudio(path);
    };
    target.addEventListener('paste', async event => {
      event.preventDefault();
      const data = event.clipboardData;
      const file = data.files[0];
      const result = { count: data.files.length, text: data.getData('text/plain'), type: file?.type, name: file?.name };
      if (file) {
        const bytes = await file.arrayBuffer();
        result.bytes = Array.from(new Uint8Array(bytes));
        const context = new AudioContext();
        const decoded = await context.decodeAudioData(bytes);
        result.duration = decoded.duration;
        result.signal = decoded.getChannelData(0).some(sample => Math.abs(sample) > 0.001);
        await context.close();
      }
      test.files.push(result);
    });
  });
  try {
    await hotkey('paste-audio');
    await page.locator('.transcribeView [role="alert"]').waitFor({ timeout: 3000 });
    await hotkey('voice-prompt');
    await page.locator('[aria-label="Stop and paste audio"]').waitFor({ timeout: 5000 });
    await page.waitForTimeout(process.argv.includes('--inference') ? 2550 : 1100);
    await hotkey('voice-prompt', 'released');
    await waitForFiles(1);
    await page.locator('[aria-label="Transcribe audio"]').waitFor({ timeout: 3000 });
    const imported = await page.evaluate(() => window.localflow.saveAudioBuffer({ buffer: new Uint8Array([3]).buffer, extension: '.wav' }));
    await assert.rejects(page.evaluate(file => window.localflow.pasteAudio(file), imported), /unavailable/);
    await hotkey('paste-audio');
    await hotkey('paste-audio', 'released');
    await waitForFiles(2);
    const { files, attempts, transcriptions } = await page.evaluate(() => {
      const { files, attempts, transcriptions } = window.audioTest;
      return { files, attempts, transcriptions };
    });
    assert.deepEqual(transcriptions, []);
    assert.equal(files.length, 2);
    assert.deepEqual(files[0], files[1]);
    assert.equal(files[0].count, 1);
    assert.equal(files[0].text, '');
    assert.match(files[0].type, /^audio\//);
    assert(files[0].signal, 'Recording must contain the synthetic microphone signal');
    assert(files[0].duration > 0);
    assert.equal(files[0].name, path.basename(attempts[0]));
    assert.deepEqual(Buffer.from(files[0].bytes), fs.readFileSync(attempts[0]));
    assert.deepEqual(attempts, [attempts[0], imported, attempts[0]]);
    await hotkey('reset-session');
    await hotkey('paste-audio');
    await page.locator('.transcribeView [role="alert"]').waitFor({ timeout: 3000 });
    assert.equal(await page.evaluate(() => window.audioTest.attempts.length), 3);

    const dictate = async () => {
      await hotkey('dictation');
      await page.locator('[aria-label="Stop and transcribe"]').waitFor({ timeout: 3000 });
      await page.waitForTimeout(250);
      await hotkey('dictation', 'released');
    };
    await dictate();
    await hotkey('paste-audio'); // During the end-of-phrase buffer.
    await waitForFiles(3);
    assert.deepEqual(await page.evaluate(() => window.audioTest.transcriptions), []);
    await dictate();
    await page.waitForFunction(() => window.audioTest.text.length === 1, null, { timeout: 5000 });
    await hotkey('paste-audio');
    await waitForFiles(4);
    const dictation = await page.evaluate(() => window.audioTest.transcriptions[0]);
    assert.equal(await page.evaluate(() => window.audioTest.attempts.at(-1)), dictation);
    assert.notEqual(dictation, attempts[0]);
    await assert.rejects(page.evaluate(file => window.localflow.pasteAudio(file), attempts[0]), /unavailable/);

    await go('settings');
    await page.locator('[data-tab="general"]').click();
    await page.getByRole('button', { name: /Press to speak/ }).click();
    await go('transcribe');
    await page.locator('#native-paste-proof').click();
    await hotkey('voice-prompt');
    await hotkey('voice-prompt', 'released');
    const stop = page.locator('[aria-label="Stop and paste audio"]');
    await stop.waitFor({ timeout: 5000 });
    await page.waitForTimeout(700);
    assert(await stop.isVisible(), 'Press mode keeps recording after key-up');
    await hotkey('voice-prompt');
    await hotkey('voice-prompt', 'released');
    await waitForFiles(5);
    assert.deepEqual(await page.evaluate(() => window.audioTest.text), ['test']);
    assert.deepEqual(await page.evaluate(() => window.audioTest.transcriptions), [dictation]);
    const last = await page.evaluate(() => window.audioTest.attempts.at(-1));
    assert.notEqual(last, dictation);
    assert.equal(path.dirname(path.resolve(last)), path.join(directory, 'profile', 'runtime', 'temp'));
    fs.unlinkSync(last);
    await hotkey('paste-audio');
    await page.locator('.transcribeView [role="alert"]').waitFor({ timeout: 3000 });
    assert.equal(await page.evaluate(() => window.audioTest.files.length), 5);
    console.log('NATIVE_PASTE_OK', files[0].type, files[0].bytes.length, 'bytes', files[0].duration, 'seconds');
    return attempts[0];
  } finally {
    await page.evaluate(() => { Object.assign(window.localflow, window.audioTest.api); delete window.audioTest; });
  }
}
