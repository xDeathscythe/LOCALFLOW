const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const context = vm.createContext({ performance });
vm.runInContext(fs.readFileSync(path.resolve('public/spring.js'), 'utf8'), context);
const { springs, step, settle, Motion, HIDE } = context.LocalFlowSpring;

assert.deepEqual(JSON.parse(JSON.stringify(springs)), { grow: { response: .36, damping: .8 }, shrink: { response: .3, damping: .94 }, select: { response: .22, damping: .86 }, reveal: { response: .28, damping: .92 } });
assert.equal(HIDE, .09);

// The closed form solves x'' = -w0^2 x - 2 z w0 x' (numerical integration, RK4).
for (const spring of Object.values(springs)) {
  const w0 = 2 * Math.PI / spring.response, force = (x, v) => -w0 * w0 * x - 2 * spring.damping * w0 * v;
  for (const [offset, velocity] of [[-1, 0], [.4, 12], [-.2, -9]]) {
    let x = offset, v = velocity; const h = 1e-4;
    for (let i = 0; i < 2000; i++) {
      const k1 = v, l1 = force(x, v), k2 = v + h / 2 * l1, l2 = force(x + h / 2 * k1, v + h / 2 * l1);
      const k3 = v + h / 2 * l2, l3 = force(x + h / 2 * k2, v + h / 2 * l2), k4 = v + h * l3, l4 = force(x + h * k3, v + h * l3);
      x += h / 6 * (k1 + 2 * k2 + 2 * k3 + k4); v += h / 6 * (l1 + 2 * l2 + 2 * l3 + l4);
    }
    const exact = step(spring, offset, velocity, .2);
    assert(Math.abs(exact.offset - x) < 1e-6 && Math.abs(exact.velocity - v) < 1e-4);
    const end = settle(spring, offset, velocity, .001);
    for (let t = end; t < end + .5; t += .004) assert(Math.abs(step(spring, offset, velocity, t).offset) <= .001);
  }
}

function create(values, reduced = false) {
  const clock = { time: 0, frames: [], painted: [] };
  clock.motion = new Motion(values, value => clock.painted.push({ time: clock.time, ...value }), { now: () => clock.time, frame: callback => clock.frames.push(callback), reduced: () => reduced });
  clock.run = (milliseconds, frame = 1000 / 120) => { const end = clock.time + milliseconds; while (clock.time < end) { clock.time = Math.min(end, clock.time + frame); for (const callback of clock.frames.splice(0)) callback(); } };
  return clock;
}
{
  const clock = create({ x: 0 });
  assert.equal(clock.frames.length, 0, 'Nothing runs before a movement.');
  clock.motion.to('x', 100, springs.grow); clock.run(1000);
  assert(Math.max(...clock.painted.map(value => value.x)) > 101, 'Growing overshoots a little.');
  assert.equal(clock.painted.at(-1).x, 100);
  const count = clock.painted.length; clock.run(1000);
  assert.equal(clock.painted.length, count); assert.equal(clock.frames.length, 0, 'No frames while idle.');
  clock.motion.to('x', 100, springs.shrink); assert.equal(clock.frames.length, 0, 'The current target starts nothing.');
  clock.motion.to('x', 0, springs.shrink); clock.run(1000);
  assert(Math.min(...clock.painted.slice(count).map(value => value.x)) > -.1, 'Shrinking settles calmly.');
}
// Reversing at any moment keeps the position and the speed.
for (let at = 10; at < 400; at += 10) for (const [first, second] of [['grow', 'shrink'], ['shrink', 'grow'], ['reveal', null], [null, 'reveal']]) {
  const clock = create({ x: 0 });
  clock.motion.to('x', 100, first && springs[first]); clock.run(at);
  const before = clock.motion.channel('x', clock.time);
  clock.motion.to('x', 0, second && springs[second]);
  const after = clock.motion.channel('x', clock.time);
  assert(Math.abs(before.value - after.value) < 1e-9);
  if (second) assert(Math.abs(before.velocity - after.velocity) < 1e-9);
}
{
  const clock = create({ x: 1 }); clock.motion.show('x', false); clock.run(45, 45);
  assert.equal(clock.painted.at(-1).x, .25); clock.run(45, 45); assert.equal(clock.painted.at(-1).x, 0, 'Content leaves in 90 ms.');
}
{
  const clock = create({ x: 0 }, true); clock.motion.to('x', 100, springs.grow); clock.run(20);
  assert.deepEqual(clock.painted.map(value => value.x), [100], 'Reduced motion goes straight to the end.');
}

// The native window leaves room for the largest overshoot, also after repeated reversals at the worst moment.
const rust = fs.readFileSync(path.resolve('src-tauri/src/edge.rs'), 'utf8');
const window = name => rust.match(new RegExp(`const ${name}: Size = \\(([\\d.]+), ([\\d.]+)\\)`)).slice(1).map(Number);
let beyond = 0, below = 0;
for (let first = 20; first <= 400; first += 20) for (let second = 20; second <= 400; second += 20) for (let third = 20; third <= 400; third += 20) {
  const clock = create({ x: 0 });
  for (const [target, spring, wait] of [[1, 'grow', first], [0, 'shrink', second], [1, 'grow', third]]) {
    clock.motion.to('x', target, springs[spring]);
    for (let t = 0; t <= wait; t += 10) { const { x } = clock.motion.values(t); beyond = Math.max(beyond, x - 1); below = Math.min(below, x); }
    clock.time += wait;
  }
}
const shape = fs.readFileSync(path.resolve('public/edge-shape.js'), 'utf8'), size = Object.fromEntries([...shape.match(/const size = \{(.*?)\}/)[1].matchAll(/(\w+): ([\d.]+)/g)].map(([, name, value]) => [name, Number(value)]));
for (const [name, width, height] of [['CARD', size.card, size.cardHeight], ['RAIL', size.rail, size.railHeight], ['PILL', size.pill, 97]]) {
  const [windowWidth, windowHeight] = window(name);
  assert(width + width * beyond <= windowWidth, `${name} width`);
  assert(height + height * beyond + 2 * size.sweep <= windowHeight, `${name} height`);
}
assert.equal(window('CARD')[1], size.cardHeight + 2 * size.sweep + 2 * size.margin, 'The page and its window have the same middle.');
assert(size.rest + size.card * below > 0, 'The surface never folds past the edge of the screen.');
const fold = Number(rust.match(/FOLD.*from_millis\((\d+)\)/)[1]) / 1000;
assert(settle(springs.shrink, size.card, size.card * 9, .5) < fold, 'The window keeps its size until the surface has folded.');
console.log(`SPRING_OK closed form, velocity across reversals, idle, reduced motion; overshoot up to ${(beyond * 100).toFixed(1)}%`);
