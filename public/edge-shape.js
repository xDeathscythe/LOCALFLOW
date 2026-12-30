// The notch: one surface and one set of parts. Each state is a layout, and springs carry the surface and its parts from
// one layout to the next, so the resting handle, the buttons and every meeting state are the same object in another shape.
(() => {
  const { Motion, springs } = window.LocalFlowSpring;
  // Heights are those of the body. It meets the screen edge with a round curve above and below.
  // The window sizes in src-tauri/src/edge.rs are the same plus those curves and a margin for the springs' overshoot.
  const size = { rest: 3.35, restHeight: 63, restFlare: 10.7, pill: 31, rail: 34, railHeight: 105, card: 236, cardHeight: 192, flare: 18.5, foot: 15.5, margin: 3 };
  const PAD = 18, WIDE = 172, middle = size.margin + size.flare + size.cardHeight / 2;
  const $ = selector => document.querySelector(selector);
  const surface = $('.silhouette path'), content = $('.content'), handle = $('.handle'), mic = $('.mic'), levels = $('.levels');
  const right = $('.silhouette').width.baseVal.value;

  // Parts are placed by the distance of their left side from the screen edge, and by their top.
  const parts = {
    accent: $('.accent'), track: $('.track'),
    agent: $('[data-action=agent]'), microphone: $('[data-action=microphone]'), transcribe: $('[data-action=transcribe]'),
    eyebrow: $('.eyebrow'), title: $('.title'), clock: $('.clock'),
    meterMic: $('.meter[data-source=microphone]'), meterCall: $('.meter[data-source=remote]'), micLabel: $('.micLabel'), callLabel: $('.callLabel'),
    decline: $('[data-meeting=decline]'), finishPaused: $('.finishPaused'), pause: $('[data-meeting=pause]'), mute: $('[data-meeting=mute]'), options: $('.options'), dismiss: $('[data-meeting=dismiss]'),
  };
  // The accent marks the selected button, the main button of a card, the recording light or the progress.
  const accents = Object.fromEntries([...parts.accent.children].map(button => [button.dataset.meeting, button]));
  const columns = ['agent', 'microphone', 'transcribe'];
  // The pill and each button share a box, with the same inset at the sides and both ends of the rail.
  const INSET = 3, SLOT = size.rail - 2 * INSET, STEP = (size.railHeight - 2 * INSET) / columns.length;
  content.style.setProperty('--slot-width', `${SLOT}px`);
  content.style.setProperty('--slot-height', `${STEP}px`);

  // The outline from the top right corner down to the bottom right one, as points and Bézier segments: a round curve from
  // the screen edge, a straight side and a round corner. Both curves are smaller on the resting handle.
  const CURVE = .5523;
  function outline(depth, height) {
    const mix = (from, to, amount) => from + (to - from) * amount, part = (from, to) => Math.min(1, Math.max(0, (depth - from) / (to - from)));
    const open = part(size.rest, size.pill), wide = part(40, size.card);
    const flare = mix(size.restFlare, size.flare, open), foot = Math.min(size.foot, depth / 2);
    const cornerX = Math.min(18 + 4 * wide, depth - foot), cornerY = Math.min(mix(size.restFlare, 18.5 + 3.5 * wide, open), height / 2);
    const top = middle - height / 2, x = inset => right - inset;
    const upper = [
      [x(0), top - flare],
      [x(0), top - flare * (1 - CURVE), x(foot * (1 - CURVE)), top, x(foot), top],
      [x(depth - cornerX), top],
      [x(depth - cornerX * (1 - CURVE)), top, x(depth), top + cornerY * (1 - CURVE), x(depth), top + cornerY],
    ];
    // The lower half mirrors the upper half.
    const flip = value => 2 * middle - value;
    const lower = [
      [x(depth), flip(top + cornerY)],
      [x(depth), flip(top + cornerY * (1 - CURVE)), x(depth - cornerX * (1 - CURVE)), flip(top), x(depth - cornerX), flip(top)],
      [x(foot), flip(top)],
      [x(foot * (1 - CURVE)), flip(top), x(0), flip(top - flare * (1 - CURVE)), x(0), flip(top - flare)],
    ];
    return [...upper, ...lower];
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

  // A layout: the size of the surface, the place of the accent [left, top, width, height] and the visible parts [left, top].
  // Tops are counted from the middle of the notch.
  const left = size.card - PAD, SMALL = .335;
  const BUTTON = 30, row = size.cardHeight / 2 - PAD - BUTTON, upperRow = row - BUTTON - 6;
  const rail = Object.fromEntries(columns.map((name, index) => [name, [size.rail - INSET, INSET + index * STEP - size.railHeight / 2]]));
  // Compact parts are centred on the 31 pixels of the pill.
  const centred = width => size.pill / 2 + width / 2;
  const controls = ({ selected }) => ({ depth: size.rail, height: size.railHeight, accent: [...rail[columns.includes(selected) ? selected : 'microphone'], SLOT, STEP], parts: rail });
  // Every card has the three buttons on the rail.
  const card = (accent, parts, rest) => ({ depth: size.card, height: size.cardHeight, accent, parts: { ...rail, ...parts }, ...rest });
  const question = button => card([left, upperRow, WIDE, BUTTON], { eyebrow: [left, -80], title: [left, -60], [button === 'accept' ? 'decline' : 'dismiss']: [left, row] }, { button });
  const layouts = {
    rest: () => ({ depth: size.rest, height: size.restHeight, accent: rail.microphone.concat(SLOT, STEP), hideAccent: true, parts: {} }),
    controls,
    offer: () => { const layout = question('accept'); layout.parts.options = [size.rail + 34, -84]; return layout; },
    offerCompact: () => controls({ selected: 'transcribe' }),
    recording: ({ remark }) => card([left, row, 102, BUTTON], { title: [left, -80], clock: [left, -61],
      ...(remark ? { eyebrow: [left, -14] } : { meterMic: [left, -17], micLabel: [left - 24, -18], meterCall: [left, 6], callLabel: [left - 24, 5] }),
      pause: [left - 108, row], mute: [left - 142, row] }, { button: 'stop' }),
    recordingCompact: ({ busyPart }) => ({ depth: size.pill, height: 97, accent: [centred(6), -31, 6, 6],
      parts: { meterMic: [centred(16), -18], meterCall: [centred(16), -1], ...(busyPart ? { [busyPart]: [centred(SLOT), 12] } : { clock: [centred(clockWidth * SMALL), 19] }) } }),
    paused: () => card([left, row, 102, BUTTON], { title: [left, -80], clock: [left, -61], eyebrow: [left, -14], finishPaused: [left - 108, row] }, { button: 'resume' }),
    pausedCompact: ({ busyPart }) => ({ ...layouts.recordingCompact({ busyPart }), dim: true }),
    saving: () => card([left, -9, 6, 6], { title: [left, -80], clock: [left, -61], eyebrow: [left - 14, -14] }, { dim: true }),
    savingCompact: () => ({ depth: size.pill, height: 67, dim: true, accent: [centred(6), -16, 6, 6], parts: { clock: [centred(clockWidth * SMALL), 4] } }),
    // The progress moves to the resting handle, and the notch leaves the screen free while it works.
    processingCompact: ({ progress }) => ({ depth: 5, height: size.restHeight, accent: [3, -19 + 38 * (1 - Math.max(.08, progress)), 3, 38 * Math.max(.08, progress)], parts: {} }),
    processing: ({ progress }) => card([left, 26, Math.max(6, WIDE * progress), 4], { title: [left, -80], eyebrow: [left, 2], track: [left, 26], dismiss: [left, row] }),
    ready: () => question('open-note'),
    error: () => question('page'),
  };
  let clockWidth = 72;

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
  function region(depth, height) {
    // Keep the painted frame covered even if the spring has advanced during layout.
    const now = motion.now();
    for (const ahead of [25, 50]) {
      depth = Math.max(depth, motion.channel('depth', now + ahead).value);
      height = Math.max(height, motion.channel('height', now + ahead).value);
    }
    const next = { polygon: polygon(outline(depth, height)) };
    const encoded = JSON.stringify(next);
    if (encoded !== lastRegion) { lastRegion = encoded; void sendRegion(next); }
  }

  const visible = (element, opacity) => { element.style.opacity = opacity; element.style.visibility = opacity < .01 ? 'hidden' : 'visible'; };
  function paint(value) {
    const depth = Math.max(1, value.depth), shape = path(outline(depth, value.height));
    surface.setAttribute('d', shape);
    content.style.clipPath = `path("${shape}")`;
    for (const [name, element] of Object.entries(parts)) {
      if (name === 'accent') continue;
      const scale = name === 'clock' ? ` scale(${value.clockScale})` : '';
      element.style.transform = `translate(${right - value[`${name}.x`]}px, ${middle + value[`${name}.y`]}px)${scale}`;
      visible(element, value[`${name}.o`]);
    }
    const width = Math.max(0, value['accent.w']), height = Math.max(0, value['accent.h']);
    Object.assign(parts.accent.style, { transform: `translate(${right - value['accent.x']}px, ${middle + value['accent.y']}px)`, width: `${width}px`, height: `${height}px`, borderRadius: `${Math.min(width, height) / 2}px` });
    parts.accent.style.setProperty('--live', `${100 * value.live}%`);
    visible(parts.accent, value['accent.o']);
    for (const [name, button] of Object.entries(accents)) visible(button, value[`label.${name}`]);
    // Each icon takes the selected color as far as the accent covers it.
    for (const name of columns) {
      const x = value['accent.x'] - value[`${name}.x`], y = value['accent.y'] - value[`${name}.y`], reach = Math.abs(x) < 2 && Math.abs(width - SLOT) < 2 && Math.abs(height - STEP) < 2 ? 1 - Math.abs(y) / STEP : 0;
      parts[name].style.setProperty('--on', `${100 * Math.max(0, Math.min(1, reach)) * value['accent.o']}%`);
    }
    mic.style.opacity = value.mic;
    levels.style.opacity = value.levels;
    handle.style.opacity = .55 * Math.max(0, 1 - (depth - size.rest) / 7);
    region(depth, value.height);
  }
  const start = { depth: size.rest, height: size.restHeight, live: 1, mic: 1, levels: 0, clockScale: 1 };
  layouts.rest().accent.concat(0).forEach((value, index) => { start[`accent.${'xywho'[index]}`] = value; });
  for (const name of Object.keys(parts)) if (name !== 'accent') { const [x, y] = rail[name] || rail.microphone; Object.assign(start, { [`${name}.x`]: x, [`${name}.y`]: y, [`${name}.o`]: 0 }); }
  for (const name of Object.keys(accents)) start[`label.${name}`] = 0;
  const motion = new Motion(start, paint);

  let mode = 'rest';
  function place(layout, spring) {
    const seen = motion.values(), motionDepth = motion.target('depth');
    motion.to('depth', layout.depth, spring, .02);
    motion.to('height', layout.height, spring, .02);
    // The accent never disappears inside the notch, it only takes another place and size.
    if (seen['accent.o'] < .01 && !layout.hideAccent) ['x', 'y', 'w', 'h'].forEach((key, index) => motion.set(`accent.${key}`, layout.accent[index]));
    else ['x', 'y', 'w', 'h'].forEach((key, index) => motion.to(`accent.${key}`, layout.accent[index], spring, .02));
    motion.show('accent.o', !layout.hideAccent);
    motion.to('live', layout.dim ? 0 : 1, springs.reveal);
    for (const name of Object.keys(accents)) motion.show(`label.${name}`, layout.button === name);
    for (const name of Object.keys(parts)) {
      if (name === 'accent') continue;
      const target = layout.parts[name], hidden = seen[`${name}.o`] < .01 && motion.target(`${name}.o`) === 0;
      // Parts on the left of a card ride on the moving edge of the surface, also when they arrive or leave.
      if (target) {
        // A part that is already visible travels to its new place.
        if (hidden) { motion.set(`${name}.x`, target[0] > size.rail ? target[0] + seen.depth - layout.depth : target[0]); motion.set(`${name}.y`, target[1]); }
        motion.to(`${name}.x`, target[0], spring, .02);
        motion.to(`${name}.y`, target[1], spring, .02);
        if (name === 'clock') { const scale = layout.depth === size.card ? 1 : SMALL; if (hidden) motion.set('clockScale', scale); else motion.to('clockScale', scale, spring); }
      } else if (motion.target(`${name}.o`) && seen[`${name}.x`] > size.rail) motion.to(`${name}.x`, motion.target(`${name}.x`) + layout.depth - motionDepth, spring, .02);
      motion.show(`${name}.o`, Boolean(target));
    }
  }

  window.edgeShape = {
    size, motion, outline, polygon, layouts,
    get mode() { return mode; },
    // State: mode, selected, recording (dictation), and the values of the meeting layouts.
    update(state) {
      const layout = layouts[state.mode](state);
      const spring = state.mode === mode ? springs.select : layout.depth > motion.values().depth ? springs.grow : springs.shrink;
      mode = state.mode;
      document.body.dataset.mode = mode;
      place(layout, spring);
      motion.show('mic', !state.recording);
      motion.show('levels', state.recording);
    },
    clock(width) { clockWidth = width; },
    // Transparent parts of the window do not count as the notch.
    contains: x => innerWidth - x <= motion.values().depth + 2,
  };
  // The first paint also runs before the window is shown, when no frames are delivered.
  paint(motion.values());
})();
