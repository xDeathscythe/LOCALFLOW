// The notch surface: one shape that grows from the resting handle to the buttons and the meeting panel.
(() => {
  const { Motion, springs } = window.LocalFlowSpring;
  // Must match the window sizes in src-tauri/src/edge.rs. The margin leaves room for the springs' overshoot.
  const size = { rest: 3.35, controls: 31, meeting: 320, height: 146, margin: 3 };
  const REST_SCALE = .58, SLOT = 31, CURVE = .5523;
  const surface = document.querySelector('.silhouette path');
  const content = document.querySelector('.content');
  const controls = document.querySelector('.controls');
  const selector = document.querySelector('.selector');
  const handle = document.querySelector('.handle');
  const panel = document.querySelector('.meeting-panel');
  const mic = document.querySelector('.mic'), levels = document.querySelector('.levels');
  const buttons = [...controls.querySelectorAll('button')];
  const right = document.querySelector('.silhouette').width.baseVal.value;
  const mix = (from, to, amount) => from + (to - from) * amount;

  // The outline from the top right corner down to the bottom right one, as points and Bézier segments.
  function outline(depth, scale) {
    const x = inset => right - inset, y = value => size.margin + size.height / 2 + (value - size.height / 2) * scale;
    const shoulder = Math.min(15.5, depth / 2), corner = Math.min(18, depth - shoulder), straight = CURVE * 18.5;
    const top = [
      [x(0), y(0)],
      [x(0), y(straight), x(shoulder * (1 - CURVE)), y(18.5), x(shoulder), y(18.5)],
      [x(depth - corner), y(18.5)],
      [x(depth - corner * (1 - CURVE)), y(18.5), x(depth), y(37 - straight), x(depth), y(37)],
    ];
    // The lower half mirrors the upper half.
    const flip = value => 2 * size.margin + size.height - value;
    const bottom = [
      [x(depth), flip(y(37))],
      [x(depth), flip(y(37 - straight)), x(depth - corner * (1 - CURVE)), flip(y(18.5)), x(depth - corner), flip(y(18.5))],
      [x(shoulder), flip(y(18.5))],
      [x(shoulder * (1 - CURVE)), flip(y(18.5)), x(0), flip(y(straight)), x(0), flip(y(0))],
    ];
    return [...top, ...bottom];
  }
  const path = segments => segments.map((points, index) => (index ? points.length > 2 ? 'C' : 'L' : 'M') + points.map(value => value.toFixed(2)).join(' ')).join('') + 'Z';
  // Horizontal positions are distances from the right screen edge, so they stay valid when the window is resized.
  function polygon(segments) {
    const points = [];
    let last;
    for (const segment of segments) {
      if (segment.length === 2) points.push(segment);
      else for (let index = 1; index <= 12; index++) {
        const t = index / 12, u = 1 - t, [a, b, c, d, e, f] = segment;
        points.push([u * u * u * last[0] + 3 * u * u * t * a + 3 * u * t * t * c + t * t * t * e, u * u * u * last[1] + 3 * u * u * t * b + 3 * u * t * t * d + t * t * t * f]);
      }
      last = points.at(-1);
    }
    return points.map(([x, y]) => [Math.round((right - x) * 2) / 2, Math.round(y * 2) / 2]);
  }

  let lastRegion = '', pendingRegion = null, sending = false;
  async function sendRegion(region) {
    pendingRegion = region;
    if (sending) return;
    sending = true;
    try {
      while (pendingRegion) { const next = pendingRegion; pendingRegion = null; await window.edge.region(next); }
    } catch (error) { lastRegion = ''; console.error(error); }
    finally { sending = false; }
  }
  // Windows also cuts the picture to the region and applies it a little later, so a growing shape gets its region early.
  function region() {
    const course = [0, 25, 50].map(ahead => motion.values(ahead));
    const next = { polygon: polygon(outline(Math.max(...course.map(value => value.depth)), Math.max(...course.map(value => value.scale)))) };
    const encoded = JSON.stringify(next);
    if (encoded !== lastRegion) { lastRegion = encoded; void sendRegion(next); }
  }

  function paint(value) {
    const depth = Math.max(1, value.depth), shape = path(outline(depth, value.scale));
    surface.setAttribute('d', shape);
    content.style.clipPath = `path("${shape}")`;
    controls.style.opacity = value.controls;
    controls.style.transform = `translateX(${mix(16, 0, value.controls)}px) scale(${mix(.76, 1, value.controls)}, ${mix(.84, 1, value.controls)})`;
    selector.style.transform = `translateY(${value.pill}px)`;
    // Each icon takes the selected color as far as the pill covers it.
    buttons.forEach((button, index) => button.style.setProperty('--on', `${100 * Math.max(0, 1 - Math.abs(value.pill / SLOT - index))}%`));
    mic.style.opacity = value.mic;
    levels.style.opacity = value.levels;
    handle.style.opacity = .55 * Math.max(0, 1 - (depth - size.rest) / 5);
    panel.style.opacity = value.meeting;
    panel.style.transform = `translateX(${mix(12, 0, value.meeting)}px)`;
    region();
  }
  const motion = new Motion({ depth: size.rest, scale: REST_SCALE, controls: 0, pill: SLOT, mic: 1, levels: 0, meeting: 0 }, paint);

  window.edgeShape = {
    size, motion, outline, polygon,
    update({ expanded, meeting, recording }) {
      const depth = meeting ? size.meeting : expanded ? size.controls : size.rest;
      const spring = depth > motion.values().depth ? springs.grow : springs.shrink;
      motion.to('depth', depth, spring, .02);
      motion.to('scale', expanded || meeting ? 1 : REST_SCALE, spring);
      motion.show('controls', expanded || meeting);
      motion.show('meeting', meeting);
      motion.show('mic', !recording);
      motion.show('levels', recording);
    },
    select: action => motion.to('pill', SLOT * Math.max(0, buttons.findIndex(button => button.dataset.action === action)), springs.select, .02),
    // Transparent parts of the window do not count as the notch.
    contains: x => innerWidth - x <= motion.values().depth + 2,
  };
  // The first paint also runs before the window is shown, when no frames are delivered.
  paint(motion.values());
})();
