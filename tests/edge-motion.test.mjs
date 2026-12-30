// Runs the real notch page in headless Chromium with a stand-in for the Tauri bridge.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const browser = await chromium.launch();
const errors = [];
async function open(reducedMotion = 'no-preference') {
  const page = await browser.newPage({ viewport: { width: 244, height: 235 }, reducedMotion });
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'platform', { get: () => 'Win32' });
    window.calls = []; window.frames = 0; window.samples = [];
    const request = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => { window.frames++; return request(callback); };
    window.__TAURI__ = {
      core: { invoke: (_, { method, args }) => { window.calls.push({ method, value: args[0], time: performance.now() }); return Promise.resolve(null); } },
      event: { listen: (name, callback) => { if (name === 'meeting-level') { window.level = payload => callback({ payload }); return Promise.resolve(() => {}); } if (name === 'edge-pointer') { window.pointer = payload => callback({ payload }); return Promise.resolve(() => {}); } window.state = value => callback({ payload: { theme: 'dark', selected: 'microphone', ...value } }); return Promise.resolve(() => {}); } },
    };
    window.sample = async milliseconds => {
      const result = [], start = performance.now();
      while (performance.now() - start < milliseconds) {
        await new Promise(resolve => request(resolve));
        const box = document.querySelector('.silhouette path').getBoundingClientRect(), region = window.calls.findLast(call => call.method === 'edge-region');
        const xs = region.value.polygon.map(point => point[0]), ys = region.value.polygon.map(point => point[1]);
        result.push({ time: performance.now() - start, width: innerWidth - box.left, top: box.top, bottom: box.bottom, reach: Math.max(...xs), regionTop: Math.min(...ys), regionBottom: Math.max(...ys),
          pill: document.querySelector('.accent').getBoundingClientRect().top - document.querySelector('[data-action=agent]').getBoundingClientRect().top, controls: Number(document.querySelector('[data-action=agent]').style.opacity), title: Number(document.querySelector('.title').style.opacity), ...window.edgeShape.motion.values() });
      }
      return result;
    };
  });
  await page.goto(new URL('../public/edge.html', import.meta.url).href);
  await page.waitForFunction(() => window.state && window.calls.some(call => call.method === 'edge-ready'));
  return page;
}
const move = (page, value, milliseconds = 700) => page.evaluate(({ value, milliseconds }) => { window.state(value); return window.sample(milliseconds); }, { value, milliseconds });
const near = (actual, expected, tolerance, message) => assert(Math.abs(actual - expected) <= tolerance, `${message}: ${actual}, expected ${expected}`);
function covered(frames, name) {
  for (const frame of frames) {
    assert(frame.reach >= frame.width - 1.5 && frame.regionTop <= frame.top + 1.5 && frame.regionBottom >= frame.bottom - 1.5, `${name}: the region covers the picture ${JSON.stringify(frame)}`);
    assert(frame.width <= 244.6 && frame.top >= 0 && frame.bottom <= 235, `${name}: the picture stays inside the window ${JSON.stringify(frame)}`);
  }
}
try {
  const page = await open();
  const rest = await page.evaluate(() => window.sample(100));
  near(rest.at(-1).width, 3.35, .1, 'Resting handle'); near(rest.at(-1).bottom - rest.at(-1).top, 84.4, .3, 'Resting height');
  assert.equal(await page.evaluate(() => { const before = window.frames; return new Promise(resolve => setTimeout(() => resolve(window.frames - before), 300)); }), 0, 'No frames while idle.');

  const growing = await move(page, { expanded: true }), after = growing.at(-1);
  near(after.width, 34, .05, 'Rail'); near(after.bottom - after.top, 142, .05, 'Full height'); near(after.reach, 34, .5, 'Region at rest');
  assert(growing.some(frame => frame.width > 34.2), 'The surface overshoots a little.'); assert.equal(after.controls, 1);
  covered(growing, 'Grow');

  // The body of a card is close to a square and meets the screen edge with one round curve, the same on every open shape.
  const [body, flare] = await page.evaluate(() => { const { outline, size } = window.edgeShape, points = outline(size.card, size.cardHeight), curve = points[1]; return [size.card / size.cardHeight, { long: points[0][0] - curve[4], high: curve[5] - points[0][1] }]; });
  assert(body < 1.3, `Card ratio ${body}`); assert.deepEqual(flare, { long: 15.5, high: 18.5 });
  // The selection is a standing pill.
  const chosen = await page.locator('.accent').evaluate(accent => [accent.offsetWidth, accent.offsetHeight, accent.style.borderRadius]); assert.deepEqual(chosen, [28, 33, '14px']);
  // Every open state shows all three buttons, always in the same place.
  assert.equal(await page.evaluate(() => document.body.classList.contains('listening')), false, 'No listening ring without listening.');
  const icons = () => page.evaluate(() => [...document.querySelectorAll('.controls > button')].map(button => { const box = button.getBoundingClientRect(), under = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest('button'); return [button.dataset.action, innerWidth - box.x, box.y, box.width, box.height, under === button]; }));
  const fixed = await icons();
  assert.deepEqual(fixed, [['agent', 31, 68, 28, 33, true], ['microphone', 31, 101, 28, 33, true], ['transcribe', 31, 134, 28, 33, true]]);
  // A meeting is the same surface in another shape: the accent, the icon and the words travel, nothing is laid over it.
  const focus = (kind, value = {}) => ({ meeting: { focus: { kind, id: 'a', title: '会議 Dogovor', application: 'Fixture call', elapsedMs: 65_000, ...value } } });
  const offer = { ...focus('offer', { offerKind: 'call' }), meetingExpanded: true }, live = { ...focus('recording'), meetingExpanded: true };
  const opening = await move(page, offer);
  near(opening.at(-1).width, 236, .05, 'Offer'); assert(opening.some(frame => frame.width > 236.8)); assert.equal(opening.at(-1).title, 1);
  assert(opening.every(frame => frame['accent.o'] > .99), 'The accent never disappears while it becomes the main button.');
  assert(opening.some(frame => frame['accent.x'] > 60 && frame['accent.x'] < 210), 'It travels there.');
  covered(opening, 'Offer');
  const under = selector => page.evaluate(selector => { const box = document.querySelector(selector).getBoundingClientRect(); return document.elementFromPoint(box.x + 6, box.y + box.height / 2)?.closest('button')?.dataset.meeting; }, selector);
  assert.equal(await under('[data-meeting=accept]'), 'accept'); assert.equal(await under('[data-meeting=decline]'), 'decline');
  await page.locator('[data-meeting=accept]').click();
  assert.deepEqual(await page.evaluate(() => window.calls.findLast(call => call.method === 'edge-meeting-action').value), { action: 'accept', processId: 0, loopbackMode: 'system' }, 'One click starts even without a known call.');

  await move(page, { ...focus('recording', { elapsedMs: 0, starting: true }), meetingExpanded: true }, 1300);
  assert.deepEqual(await page.evaluate(() => ['.clock', '.eyebrow'].map(name => document.querySelector(name).textContent)), ['0:00', 'Starting…'], 'The clock waits for the recorder.');
  const taken = await move(page, live);
  assert(taken.every(frame => Math.abs(frame.width - 236) < 1 && frame['accent.o'] > .99 && frame.title > .99), 'The title and the main button stay in place when the recording starts.');
  assert.equal(await under('[data-meeting=stop]'), 'stop'); assert.equal(await page.locator('.clock').textContent(), '1:05');
  await page.evaluate(() => { for (let index = 0; index < 3; index++) window.level({ microphone: 1, remote: 0 }); });
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('.meter')].map(meter => meter.children[2].style.transform).join()), 'scaleY(1),scaleY(0.16)', 'Each side has its own level.');

  const folding = await move(page, focus('recording'));
  near(folding.at(-1).width, 31, .05, 'Recording pill'); assert(folding.every(frame => frame['clock.o'] > .99 && frame['meterMic.o'] > .99), 'Clock and levels travel to the pill.');
  covered(folding, 'Recording pill');

  // Closing and opening again halfway: neither the position nor the speed jumps.
  await move(page, live);
  const turned = await page.evaluate(async ({ live, folded }) => {
    const motion = window.edgeShape.motion, read = () => ['depth', 'accent.x'].map(name => motion.channel(name, performance.now()));
    window.state(folded); await window.sample(70);
    const before = read(); window.state(live); const after = read();
    return { before, after, frames: await window.sample(700) };
  }, { live, folded: focus('recording') });
  turned.before.forEach((before, index) => {
    const after = turned.after[index];
    assert(before.velocity < -300, 'Still closing when it is interrupted.');
    near(after.value, before.value, 6, 'Position'); assert(after.velocity < 0 && Math.abs(after.velocity / before.velocity - 1) < .35, `Speed ${before.velocity} then ${after.velocity}`);
  });
  near(turned.frames.at(-1).width, 236, .05, 'Opened again'); covered(turned.frames, 'Reversal');

  await move(page, { ...focus('paused', { muted: true }), meetingExpanded: true });
  assert.equal(await under('[data-meeting=resume]'), 'resume'); assert.equal(await page.locator('[data-meeting=mute]').getAttribute('aria-pressed'), 'true');
  const working = await move(page, focus('processing', { progress: .5, stage: 'transcribing' }));
  near(working.at(-1).width, 5, .05, 'Resting handle while it works'); near(working.at(-1)['accent.h'], 19, .05, 'Its progress'); assert(working.every(frame => frame['accent.o'] > .99));
  covered(working, 'Working');
  await move(page, { ...focus('ready'), meetingExpanded: true });
  assert.equal(await under('[data-meeting=open-note]'), 'open-note');
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('button')].filter(button => getComputedStyle(button).visibility === 'visible').map(button => button.dataset.meeting || button.dataset.action)), ['open-note', 'agent', 'microphone', 'transcribe', 'dismiss'], 'Only the buttons of this state can be reached.');

  for (const kind of ['offer', 'recording', 'paused', 'saving', 'processing', 'ready', 'error']) { await move(page, { ...focus(kind), meetingExpanded: true }, 500); assert.deepEqual(await icons(), fixed, `${kind}: the three buttons stay.`); }
  await move(page, focus('offer'), 500); assert.deepEqual(await icons(), fixed, 'A folded question keeps the three buttons.');
  await move(page, { ...focus('ready'), meetingExpanded: true });

  const closing = await move(page, { expanded: false }), gone = closing.find(frame => frame.title < .01);
  assert(gone.time < 200, `Content leaves quickly: ${gone.time}`); near(closing.at(-1).width, 3.35, .05, 'Folded'); covered(closing, 'Shrink');
  near(closing.at(-1).reach, 3.5, .5, 'Region follows the folded shape');

  // Controls: hover moves the pill with a spring and the click still lands.
  await move(page, { expanded: true });
  await page.locator('[data-action=agent]').hover();
  const pill = await page.evaluate(() => window.sample(400));
  near(pill.at(-1).pill, 0, .05, 'Pill on the hovered button'); assert(pill.some(frame => frame.pill > 1 && frame.pill < 32));
  await page.locator('.controls [data-action=transcribe]').click();
  assert(await page.evaluate(() => window.calls.some(call => call.method === 'edge-meeting-action' && call.value.action === 'offer')), 'Transcribe asks on the notch itself.');
  assert(await page.evaluate(() => window.calls.some(call => call.method === 'edge-hover')));
  // The transparent part of a window that is still folding does not open the notch again.
  await page.evaluate(() => { window.calls = window.calls.filter(call => call.method !== 'edge-hover'); });
  await page.mouse.move(60, 117); await page.waitForTimeout(50);
  assert.equal(await page.evaluate(() => window.calls.filter(call => call.method === 'edge-hover').length), 0);

  // macOS sends the pointer natively, because the notch window is never the active one.
  const native = await page.evaluate(async () => {
    const agent = document.querySelector('[data-action=agent]').getBoundingClientRect(), calls = () => window.calls.filter(call => call.method === 'edge-hover').map(call => call.value);
    window.calls = window.calls.filter(call => call.method !== 'edge-hover'); window.pointer(null); window.pointer([agent.x + 5, agent.y + 5]); const pill = (await window.sample(500)).at(-1).pill; window.pointer(null);
    return { pill, calls: calls() };
  });
  near(native.pill, 0, .05, 'Pill under the native pointer'); assert.equal(typeof native.calls.at(-2), 'number'); assert.equal(native.calls.at(-1), null);

  const recording = await move(page, { expanded: true, recording: true, recordingTarget: 'microphone', elapsedSeconds: 65 }, 400);
  assert.equal(recording.at(-1).levels, 1); assert.equal(recording.at(-1).mic, 0);
  assert.equal(await page.locator('output').textContent(), '1:05');

  const reduced = await open('reduce'), jump = await move(reduced, { expanded: true }, 150);
  assert(jump.slice(2).every(frame => Math.abs(frame.width - 34) < .05), 'Reduced motion has no movement.');
  for (const width of [36, 360, 1240]) {
    await reduced.setViewportSize({ width, height: 235 });
    for (const theme of ['dark', 'light', 'static-black', 'static-white']) {
      for (const [selected] of fixed) {
        await move(reduced, { expanded: true, selected, theme }, 60);
        const control = reduced.locator(`[data-action=${selected}]`);
        const button = await control.boundingBox(), icon = await control.locator('svg').boundingBox();
        assert.deepEqual(await reduced.locator('.accent').boundingBox(), button, `${theme}: the pill covers ${selected} exactly`);
        assert.equal(width - button.x - button.width, 3);
        near(icon.x + icon.width / 2, button.x + button.width / 2, .35, 'Icon centred horizontally');
        near(icon.y + icon.height / 2, button.y + button.height / 2, .35, 'Icon centred vertically');
      }
    }
  }
  assert.deepEqual(errors, []);
  console.log('EDGE_MOTION_OK rest shape, square card, three buttons in every open state, meeting states as one surface, overshoot inside window and region, reversal keeps speed, 90 ms content exit, hover, idle, reduced motion');
} finally { await browser.close(); }
