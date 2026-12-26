const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

module.exports = async function checkMeetings(page, browser, pid, directory) {
  const call = (method, ...args) => page.evaluate(({ method, args }) => window.__TAURI__.core.invoke('native_call', { method, args }), { method, args });
  const meeting = (method, value) => page.evaluate(({ method, value }) => window.localflow.meetingCall(method, value), { method, value });
  let edge;
  for (let i = 0; i < 80; i++) { edge = browser.contexts().flatMap(context => context.pages()).find(view => view.url().endsWith('/edge.html')); if (edge) break; await page.waitForTimeout(50); }
  assert(edge, 'The native notch must be available.');
  const errors = []; edge.on('pageerror', error => errors.push(error.message));
  const mode = value => edge.waitForFunction(value => document.body.dataset.mode === value, value);
  const shot = name => edge.screenshot({ path: path.join(directory, `${name}.png`) });
  // Records the shape of the notch while something changes it.
  const film = action => Promise.all([edge.evaluate(async () => {
    const frames = [], start = performance.now();
    while (performance.now() - start < 900) { await new Promise(resolve => requestAnimationFrame(resolve)); const { depth, 'accent.o': accent } = window.edgeShape.motion.values(); frames.push({ depth, accent, width: document.querySelector('.silhouette path').getBoundingClientRect().width }); }
    return frames;
  }), action()]).then(([frames]) => frames);

  await call('edge-action', 'transcribe');
  await page.waitForSelector('.meetingsPage');
  const sources = await meeting('sources');
  assert(Array.isArray(sources.devices) && Array.isArray(sources.sessions)); assert.equal(sources.permissions.systemAudio, 'granted');
  assert.equal((await meeting('status')).active, null, 'Inspecting audio devices never starts recording.');

  const opening = await film(() => meeting('offer', { callId: 'native-ui-offer', title: '会議 العربية · local proof' }));
  await mode('offer');
  assert(opening.some(frame => frame.width > 45 && frame.width < 228), 'The notch itself passes through the sizes in between.');
  assert(Math.abs(opening.at(-1).width - 236) < 1);
  const region = spawnSync('powershell.exe', ['-NoProfile', '-File', path.resolve('tests/native-meeting-region.ps1'), '-NativeProcessId', String(pid)], { windowsHide: true, encoding: 'utf8' });
  assert.equal(region.status, 0, region.stderr || region.stdout);
  const order = spawnSync('powershell.exe', ['-NoProfile', '-File', path.resolve('tests/native-overlay-order.ps1'), '-NativeProcessId', String(pid)], { windowsHide: true, encoding: 'utf8' });
  assert.equal(order.status, 0, order.stderr || order.stdout);
  await shot('meeting-notch-offer');
  await page.evaluate(() => window.localflow.setAppearance('light')); await edge.waitForFunction(() => document.body.dataset.theme === 'light'); await shot('meeting-notch-light');
  await page.evaluate(() => window.localflow.setAppearance('dark'));
  const closing = await film(() => edge.locator('[data-meeting=decline]').click());
  assert(closing.at(-1).width < 40, 'Declining folds the same surface back.');
  assert((await edge.evaluate(() => innerWidth)) <= 50);
  await meeting('offer', { callId: 'native-ui-offer' });
  assert.equal((await meeting('status')).offer, null, 'A declined call cannot offer again.');

  // Every state of the notch in the native window, without recording anything.
  const focus = value => call('meeting-state', { active: null, focus: { id: 'states', title: 'Dogovor o lansiranju', application: 'Fixture call', elapsedMs: 65_000, ...value } });
  await focus({ kind: 'recording' }); await mode('recordingCompact'); await edge.waitForTimeout(700); await shot('meeting-notch-recording');
  assert(Math.abs((await edge.evaluate(() => window.edgeShape.motion.values().depth)) - 31) < .1);
  const hover = await film(() => call('edge-hover', 1)); await mode('recording'); await shot('meeting-notch-recording-open');
  assert(hover.every(frame => frame.accent > .99) && hover.at(-1).width > 235, 'The light on the pill grows into the button.');
  await focus({ kind: 'paused' }); await mode('paused'); await edge.waitForTimeout(500); await shot('meeting-notch-paused');
  await call('edge-hover', null); await mode('pausedCompact');
  await focus({ kind: 'processing', progress: .5, stage: 'transcribing' }); await mode('processingCompact'); await edge.waitForTimeout(700); await shot('meeting-notch-working');
  await focus({ kind: 'ready', noteId: 'x' }); await mode('ready'); await edge.waitForTimeout(700); await shot('meeting-notch-ready');
  await call('meeting-state', { active: null, focus: null }); await mode('rest');

  // Windows rejects this nonexistent PID before opening either audio stream.
  await meeting('offer', { callId: 'invalid-source', processId: 4294967295, application: 'Removed test application', title: 'Persisted failed capture' });
  await mode('offer');
  await edge.locator('[data-meeting=accept]').click();
  await page.waitForFunction(async () => { const state = await window.localflow.meetingCall('status'); return !state.active && state.sessions.some(session => session.title === 'Persisted failed capture' && session.endedAt); });
  const saved = (await meeting('status')).sessions.find(session => session.title === 'Persisted failed capture');
  assert(saved.noteId && saved.errors.some(error => error.includes('no longer available')));
  assert.equal((await call('meeting-call', { action: 'status' })).state, 'idle');

  const fixture = JSON.parse(fs.readFileSync(path.join(directory, 'profile/meeting-ui-fixture.json'), 'utf8'));
  await meeting('open-note', { id: fixture.id });
  await page.getByRole('heading', { name: /^Action items/ }).waitFor();
  assert(await page.getByRole('heading', { name: 'Google account and Calendar', exact: true }).isVisible());
  await page.getByRole('checkbox', { name: 'Prepare the recording prototype' }).click();
  await page.waitForFunction(async noteId => (await window.localflow.meetingCall('read-note', { noteId })).actionStatus[0], fixture.noteId);
  assert.equal(await page.locator('.notePageDesign').count(), 1, 'Switching meeting notes must not duplicate the page header.');
  assert(await page.locator('.noteTitleInput').evaluate(input => input.scrollHeight <= input.clientHeight + 1), 'The complete meeting title must remain visible.');
  await page.screenshot({ path: path.join(directory, 'meeting-summary.png') });
  await page.locator('.meetingSummary li').filter({ hasText: 'Complete the final multilingual review.' }).locator('.meetingSource').click();
  await page.waitForSelector('.meetingTranscript article[data-highlighted=true]');
  assert.match(await page.locator('.meetingTranscript article[data-highlighted=true]').textContent(), /日本語 العربية/);
  assert((await page.locator('.meetingTranscript article').count()) <= 100, 'A long transcript renders a bounded page.');
  await page.getByRole('textbox', { name: 'Search transcript' }).fill('日本語');
  assert.equal(await page.locator('.meetingTranscript article').count(), 1);
  await page.screenshot({ path: path.join(directory, 'meeting-transcript.png') });
  await page.locator('.meetingViews').getByRole('button', { name: 'Note', exact: true }).click();
  await page.waitForSelector('.noteProse');
  await page.evaluate(() => { const editor = document.querySelector('.noteProse').editor; editor.commands.setTextSelection(editor.state.doc.content.size - 1); editor.commands.insertContent(' HANDWRITTEN FOLLOWUP'); });
  await page.locator('.meetingViews').getByRole('button', { name: 'Summary', exact: true }).click();
  await page.waitForSelector('.meetingSummary');
  assert.match((await page.evaluate(id => window.localflow.notesRead(id), fixture.noteId)).content, /HANDWRITTEN FOLLOWUP/);

  await page.getByRole('button', { name: 'Open profile menu', exact: true }).click();
  await page.locator('#profile-menu').getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Account', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Account and connections', exact: true });
  await panel.getByText('Connection setup', { exact: true }).click();
  await panel.getByLabel('Account service', { exact: true }).fill('');
  await panel.getByRole('button', { name: 'Save connection settings' }).click();
  await page.waitForFunction(async () => !(await window.localflow.accountCall('status')).configured);
  assert(await page.getByRole('button', { name: 'Continue with Google', exact: true }).isDisabled());
  await call('edge-action', 'transcribe');
  await page.screenshot({ path: path.join(directory, 'meetings-page.png') });
  await page.getByRole('button', { name: 'Meeting settings', exact: true }).click();
  await page.locator('.meetingBrowser').getByRole('button', { name: 'Set up', exact: true }).click();
  assert.match(await page.getByLabel('Connection code').inputValue(), /^localflow:/);
  // Connection codes are credentials; no screenshot or persisted trace includes them.
  await page.getByLabel('Connection code').evaluate(input => { input.style.visibility = 'hidden'; });
  await page.screenshot({ path: path.join(directory, 'meetings-settings.png') });
  assert.deepEqual(errors, []);
  console.log('NATIVE_MEETINGS_OK: no automatic recording, one surface through every state, native hit region, topmost/no focus theft, declined call, failed capture kept, summary and tasks, bounded transcript, evidence, Unicode search, manual edits, account setup, extension pairing');
};
