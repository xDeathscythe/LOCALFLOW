// Desktop and phone share the resting handle and springs. The phone keeps larger touch targets.
import assert from 'node:assert/strict';
import { MARGIN, outline, RAIL, REST, SWEEP } from '../mobile/src/ui/notch-shape.ts';
import { advance, aim, rests, springs, track } from '../mobile/src/ui/spring.ts';

const near = (actual, expected, tolerance, message) => assert(Math.abs(actual - expected) <= tolerance, `${message}: ${actual}, expected ${expected}`);
await import('../public/spring.js');
const { LocalFlowSpring } = globalThis;
assert.deepEqual(springs, { ...LocalFlowSpring.springs });

// The same movement, turned around halfway, with uneven frames on the phone.
let now = 0, phone = track(3.35);
const computer = new LocalFlowSpring.Motion({ depth: 3.35 }, () => {}, { now: () => now, frame: () => {}, reduced: () => false });
const to = (goal, spring) => { computer.to('depth', goal, spring); phone = aim(phone, goal, spring); };
const run = (frames, name) => { let furthest = 0; for (const frame of frames) { now += frame; phone = advance(phone, frame / 1000); near(phone.value, computer.values().depth, .002, name); furthest = Math.max(furthest, phone.value); } return furthest; };
to(31, springs.grow); assert(run([0, 16, 9, 41, 16], 'Opening') < 31);
const speed = phone.velocity; assert(speed > 50, 'Still opening when it is turned around.');
to(3.35, springs.shrink); assert.equal(phone.velocity, speed); run([8, 8, 16, 33, 16, 120], 'Turned around');
to(31, springs.grow); assert(run(Array(80).fill(16), 'Opened') > 31.2, 'It goes a little too far.'); assert(rests(phone)); assert.equal(phone.value, 31);
let sign = aim(advance(track(1), 0), 0, null); sign = advance(sign, .045); near(sign.value, .25, 1e-9, 'Leaving'); assert(rests(advance(sign, .05)), 'Gone after 90 ms.');

// public/edge-shape.js draws into a page; here it only has to give its line. Points are compared by their distance from the
// edge of the screen and from the middle of the notch.
const element = () => new Proxy({ style: { setProperty() {} }, dataset: {}, children: [], width: { baseVal: { value: 260 } }, setAttribute() {}, querySelectorAll: () => [] }, { get: (target, key) => target[key], set: () => true });
Object.assign(globalThis, { window: globalThis, document: { querySelector: element, body: element() }, edge: { region() {} }, requestAnimationFrame() {} });
await import('../public/edge-shape.js');
const centred = (right, numbers) => Array.from({ length: numbers.length / 2 }, (_, i) => [right - numbers[2 * i], numbers[2 * i + 1] - (numbers[1] + numbers.at(-1)) / 2]);
const mobile = (depth, height) => centred(RAIL.depth + MARGIN, outline(depth, height).match(/-?[\d.]+/g).map(Number));
const desktop = (depth, height) => centred(260, edgeShape.outline(depth, height).flat());
const { rest, restHeight, rail, railHeight, flare } = edgeShape.size;
assert.deepEqual(REST, { depth: rest, height: restHeight });
assert.deepEqual(RAIL, { depth: 48, height: 148 });
assert.deepEqual([rail, railHeight], [34, 105]);
const handle = desktop(rest, restHeight);
mobile(rest, restHeight).forEach(([x, y], i) => {
  near(x, handle[i][0], .011, `Handle x ${i}`); near(y, handle[i][1], .011, `Handle y ${i}`);
});
// Both outlines must meet the screen edge, stay centred, and reach the requested depth
// even between layouts and during the spring's overshoot.
for (const [draw, width, tall, sweep] of [[mobile, RAIL.depth, RAIL.height, SWEEP], [desktop, rail, railHeight, flare]]) {
  for (const [depth, height] of [[rest, restHeight], [16, 100], [width, tall], [width + .6, tall + 1.5]]) {
    const points = draw(depth, height);
    assert.equal(points.length, 16);
    near(points[0][0], 0, .011, 'Screen edge');
    near(points[3][1], -height / 2, .011, 'Top of body');
    near(points[7][0], depth, .011, 'Depth');
    if (depth === width) near(points[0][1], -height / 2 - sweep, .011, 'Open curve');
    points.slice(0, 8).forEach(([x, y], i) => {
      const [otherX, otherY] = points.at(-1 - i);
      near(x, otherX, .011, `Depth ${depth}, x ${i}`); near(y, -otherY, .011, `Depth ${depth}, y ${i}`);
    });
  }
}
console.log('NOTCH_MOTION_OK the phone and the computer: springs, uneven frames, turning around, shape');
