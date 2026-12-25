// Runs the real notch page in headless Chromium with a stand-in for the Tauri bridge.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((request, response) => {
  const file = path.resolve('public', '.' + new URL(request.url, 'http://x').pathname);
  if (!fs.existsSync(file)) { response.writeHead(404).end(); return; }
  response.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }).end(fs.readFileSync(file));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch();
const errors = [];
async function open(reducedMotion = 'no-preference') {
  const page = await browser.newPage({ viewport: { width: 332, height: 152 }, reducedMotion });
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'platform', { get: () => 'Win32' });
    window.calls = []; window.frames = 0; window.samples = [];
    const request = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => { window.frames++; return request(callback); };
    window.__TAURI__ = {
      core: { invoke: (_, { method, args }) => { window.calls.push({ method, value: args[0], time: performance.now() }); return Promise.resolve(null); } },
      event: { listen: (name, callback) => { if (name === 'edge-pointer') { window.pointer = payload => callback({ payload }); return Promise.resolve(() => {}); } window.state = value => callback({ payload: { theme: 'dark', selected: 'microphone', ...value } }); return Promise.resolve(() => {}); } },
    };
    window.sample = async milliseconds => {
      const result = [], start = performance.now();
      while (performance.now() - start < milliseconds) {
        await new Promise(resolve => request(resolve));
        const box = document.querySelector('.silhouette path').getBoundingClientRect(), region = window.calls.findLast(call => call.method === 'edge-region');
        const xs = region.value.polygon.map(point => point[0]), ys = region.value.polygon.map(point => point[1]);
        result.push({ time: performance.now() - start, width: innerWidth - box.left, top: box.top, bottom: box.bottom, reach: Math.max(...xs), regionTop: Math.min(...ys), regionBottom: Math.max(...ys),
          pill: new DOMMatrix(document.querySelector('.selector').style.transform).m42, controls: Number(document.querySelector('.controls').style.opacity), panel: Number(document.querySelector('.meeting-panel').style.opacity), ...window.edgeShape.motion.values() });
      }
      return result;
    };
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/edge.html`);
  await page.waitForFunction(() => window.state && window.calls.some(call => call.method === 'edge-ready'));
  return page;
}
const move = (page, value, milliseconds = 700) => page.evaluate(({ value, milliseconds }) => { window.state(value); return window.sample(milliseconds); }, { value, milliseconds });
const near = (actual, expected, tolerance, message) => assert(Math.abs(actual - expected) <= tolerance, `${message}: ${actual}, expected ${expected}`);
function covered(frames, name) {
  for (const frame of frames) {
    assert(frame.reach >= frame.width - 1 && frame.regionTop <= frame.top + 1 && frame.regionBottom >= frame.bottom - 1, `${name}: the region covers the picture ${JSON.stringify(frame)}`);
    assert(frame.width <= 332 && frame.top >= 0 && frame.bottom <= 152, `${name}: the picture stays inside the window`);
  }
}
try {
  const page = await open();
  const rest = await page.evaluate(() => window.sample(100));
  near(rest.at(-1).width, 3.35, .1, 'Resting handle'); near(rest.at(-1).bottom - rest.at(-1).top, 146 * .58, .2, 'Resting height');
  assert.equal(await page.evaluate(() => { const before = window.frames; return new Promise(resolve => setTimeout(() => resolve(window.frames - before), 300)); }), 0, 'No frames while idle.');

  const growing = await move(page, { expanded: true }), after = growing.at(-1);
  near(after.width, 31, .05, 'Controls'); near(after.bottom - after.top, 146, .05, 'Full height'); near(after.reach, 31, .5, 'Region at rest');
  assert(growing.some(frame => frame.width > 31.2), 'The surface overshoots a little.'); assert.equal(after.controls, 1);
  covered(growing, 'Grow');

  // The shape at rest is the same drawing as before the springs.
  assert.equal(await page.evaluate(() => window.edgeShape.outline(31, 1).flat().map(value => +value.toFixed(1)).join(' ')),
    '340 3 340 13.2 333.1 21.5 324.5 21.5 324.5 21.5 315.9 21.5 309 29.8 309 40 309 112 309 122.2 315.9 130.5 324.5 130.5 324.5 130.5 333.1 130.5 340 138.8 340 149');

  const meeting = await move(page, { expanded: true, meetingExpanded: true, meeting: { offer: { title: '会議' } } });
  near(meeting.at(-1).width, 320, .05, 'Meeting panel'); assert(meeting.some(frame => frame.width > 321)); assert.equal(meeting.at(-1).panel, 1);
  covered(meeting, 'Meeting');
  assert.equal(await page.evaluate(() => { const box = document.querySelector('[data-meeting=decline]').getBoundingClientRect(); return document.elementFromPoint(box.x + 4, box.y + 4)?.closest('button')?.dataset.meeting; }), 'decline', 'Panel buttons can be clicked.');

  // Closing and opening again halfway: neither the position nor the speed jumps.
  const turned = await page.evaluate(async () => {
    const motion = window.edgeShape.motion, read = () => motion.channel('depth', performance.now());
    window.state({ expanded: true }); await window.sample(70);
    const before = read(); window.state({ expanded: true, meetingExpanded: true, meeting: { offer: {} } }); const after = read();
    return { before, after, frames: await window.sample(700) };
  });
  assert(turned.before.velocity < -300, 'Still closing when it is interrupted.');
  near(turned.after.value, turned.before.value, 6, 'Position'); assert(turned.after.velocity < 0 && Math.abs(turned.after.velocity / turned.before.velocity - 1) < .35, `Speed ${turned.before.velocity} then ${turned.after.velocity}`);
  near(turned.frames.at(-1).width, 320, .05, 'Opened again'); covered(turned.frames, 'Reversal');

  const closing = await move(page, { expanded: false }), gone = closing.find(frame => frame.panel < .01);
  assert(gone.time < 130, `Content leaves quickly: ${gone.time}`); near(closing.at(-1).width, 3.35, .05, 'Folded'); covered(closing, 'Shrink');
  near(closing.at(-1).reach, 3.5, .5, 'Region follows the folded shape');

  // Controls: hover moves the pill with a spring and the click still lands.
  await move(page, { expanded: true });
  await page.locator('[data-action=agent]').hover();
  const pill = await page.evaluate(() => window.sample(400));
  near(pill.at(-1).pill, 0, .05, 'Pill on the hovered button'); assert(pill.some(frame => frame.pill > 1 && frame.pill < 30));
  await page.locator('.controls [data-action=transcribe]').click();
  assert(await page.evaluate(() => window.calls.some(call => call.method === 'edge-action' && call.value === 'transcribe')));
  assert(await page.evaluate(() => window.calls.some(call => call.method === 'edge-hover')));
  // The transparent part of a window that is still folding does not open the notch again.
  await page.evaluate(() => { window.calls = window.calls.filter(call => call.method !== 'edge-hover'); });
  await page.mouse.move(100, 76); await page.waitForTimeout(50);
  assert.equal(await page.evaluate(() => window.calls.filter(call => call.method === 'edge-hover').length), 0);

  // macOS sends the pointer natively, because the notch window is never the active one.
  const native = await page.evaluate(async () => {
    const agent = document.querySelector('[data-action=agent]').getBoundingClientRect(), calls = () => window.calls.filter(call => call.method === 'edge-hover').map(call => call.value);
    window.calls = window.calls.filter(call => call.method !== 'edge-hover'); window.pointer(null); window.pointer([agent.x + 5, agent.y + 5]); await window.sample(500); const pill = window.edgeShape.motion.values().pill; window.pointer(null);
    return { pill, calls: calls() };
  });
  near(native.pill, 0, .05, 'Pill under the native pointer'); assert.equal(typeof native.calls.at(-2), 'number'); assert.equal(native.calls.at(-1), null);

  const recording = await move(page, { expanded: true, recording: true, recordingTarget: 'microphone', elapsedSeconds: 65 }, 400);
  assert.equal(recording.at(-1).levels, 1); assert.equal(recording.at(-1).mic, 0);
  assert.equal(await page.locator('output').textContent(), '1:05');

  const reduced = await open('reduce'), jump = await move(reduced, { expanded: true }, 150);
  assert(jump.slice(2).every(frame => Math.abs(frame.width - 31) < .05), 'Reduced motion has no movement.');
  assert.deepEqual(errors, []);
  console.log('EDGE_MOTION_OK rest shape, overshoot inside window and region, reversal keeps speed, 90 ms content exit, hover, idle, reduced motion');
} finally { await browser.close(); server.close(); }
