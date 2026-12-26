const assert = require('node:assert/strict');
const path = require('node:path');

module.exports = async function checkDictation(page) {
  assert(process.argv.includes('--inference'), 'Use --inference for the recorded speech fixture.');
  await page.locator('.profileTrigger').click();
  await page.locator('[data-section="transcribe"]').click();
  const language = page.getByLabel('Transcription language');
  const raw = page.getByLabel('Original transcript', {exact:true});
  const record = page.getByRole('button',{name:'Record',exact:true});
  const stop = page.getByRole('button',{name:'Stop and transcribe'});
  const waitForText = async () => {
    await page.waitForFunction(() => document.querySelector('.transcribeView textarea')?.value || document.querySelector('.transcribeView [role=alert]'), null, {timeout:60000});
    const text = await raw.inputValue();
    assert.match(text, /orange bicycle.*library/i, text);
    await page.locator('.transcribeView [data-action=new-session]').click();
  };
  // Replace only the OS file dialog and paste destination. Keep real WebView capture and ASR.
  await page.evaluate(file => {
    window.localflow.selectAudioFile = async () => file;
    window.localflow.pasteText = async text => { window.dictatedText = text; return true; };
  }, path.resolve('tests/fixtures/dictation.wav'));
  assert.equal(await language.inputValue(), 'auto');
  await record.click();
  await stop.waitFor();
  await page.waitForTimeout(2550);
  await stop.click();
  await waitForText();
  const hotkey = event => page.evaluate(event => window.__TAURI__.event.emitTo('main','dictation-hotkey',{type:'hotkey',action:'dictation',event}), event);
  await hotkey('pressed');
  await stop.waitFor();
  await page.waitForTimeout(2550);
  await hotkey('released');
  await page.waitForFunction(() => Boolean(window.dictatedText));
  assert.match(await page.evaluate(() => window.dictatedText), /orange bicycle.*library/i);
  await waitForText();
  await language.selectOption('sr-en');
  await page.waitForFunction(async () => (await window.localflow.getTranscriptionConfig()).language === 'sr-en');
  await page.locator('.transcribeView [data-action=import]').click();
  await waitForText();
  await language.selectOption('en');
  await page.waitForFunction(() => document.querySelector('[aria-label="Transcription language"]').value === 'en');
  await page.locator('.transcribeView [data-action=import]').click();
  await waitForText();
  await language.selectOption('sr');
  await page.waitForFunction(async () => (await window.localflow.getTranscriptionConfig()).language === 'sr');
  assert.equal(await language.inputValue(), 'sr');
  console.log('NATIVE_DICTATION_OK: recorded speech, shortcut paste text and imported file');
};
