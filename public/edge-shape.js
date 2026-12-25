// The notch: one surface and one set of parts. Each state is a layout, and springs carry the surface and its parts from
// one layout to the next, so the resting handle, the buttons and every meeting state are the same object in another shape.
(() => {
  const { Motion, springs } = window.LocalFlowSpring;
  // Must match the window sizes in src-tauri/src/edge.rs. The margin leaves room for the springs' overshoot.
  const size = { rest: 3.35, controls: 31, card: 300, restHeight: 84.68, height: 146, margin: 3 };
  const SLOT = 31, CURVE = .5523, middle = size.margin + size.height / 2, PAD = 18;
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
  // The accent is the green part: the selected button, the main button of a card, the recording light or the progress.
  const accents = Object.fromEntries([...parts.accent.children].map(button => [button.dataset.meeting, button]));
  const rightSide = new Set(['agent', 'microphone', 'options', 'dismiss']);
  const columns = ['agent', 'microphone', 'transcribe'];

  // The outline from the top right corner down to the bottom right one, as points and Bézier segments.
  function outline(depth, height) {
    // The curves are smaller on the resting handle and full on the pill and the cards.
    const scale = Math.min(1, .58 + .42 * (depth - size.rest) / (size.controls - size.rest), height / 74);
    const x = inset => right - inset, y = value => middle - height / 2 + value * scale;
    const shoulder = Math.min(15.5, depth / 2), wide = Math.min(1, Math.max(0, depth - 40) / 200), corner = Math.min(18 + 4 * wide, depth - shoulder);
    const drop = 37 + 3.5 * wide, straight = CURVE * 18.5, bend = CURVE * (drop - 18.5);
    const top = [
      [x(0), y(0)],
      [x(0), y(straight), x(shoulder * (1 - CURVE)), y(18.5), x(shoulder), y(18.5)],
      [x(depth - corner), y(18.5)],
      [x(depth - corner * (1 - CURVE)), y(18.5), x(depth), y(drop - bend), x(depth), y(drop)],
    ];
    // The lower half mirrors the upper half.
    const flip = value => 2 * middle - value;
    const bottom = [
      [x(depth), flip(y(drop))],
      [x(depth), flip(y(drop - bend)), x(depth - corner * (1 - CURVE)), flip(y(18.5)), x(depth - corner), flip(y(18.5))],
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

  // A layout: the size of the surface, the place of the accent [left, top, width, height] and the visible parts [left, top].
  const card = left => size.card - left;
  const column = selected => ({
    depth: size.controls, height: size.height, accent: [25, 31 + SLOT * Math.max(0, columns.indexOf(selected)), 19, 28],
    parts: Object.fromEntries(columns.map((name, index) => [name, [27, 31 + SLOT * index]])),
  });
  // Compact parts are centred on the 31 pixels of the pill.
  const centred = width => size.controls / 2 + width / 2;
  const layouts = {
    rest: () => ({ depth: size.rest, height: size.restHeight, accent: [25, 62, 19, 28], hideAccent: true, parts: {} }),
    controls: ({ selected }) => column(selected),
    offer: () => ({ depth: size.card, height: 136, button: 'accept', accent: [card(PAD), 86, 104, 28],
      parts: { eyebrow: [card(PAD), 36], title: [card(PAD), 53], transcribe: [card(PAD + 5), 86], decline: [card(PAD + 110), 86], options: [44, 86] } }),
    offerCompact: () => ({ depth: size.controls, height: 86, accent: [25, 62, 19, 28], parts: { transcribe: [27, 62] } }),
    recording: ({ callEnded }) => ({ depth: size.card, height: 136, button: 'stop', accent: [card(PAD), 86, 74, 28],
      parts: { title: [card(PAD), 34], clock: [16 + clockWidth, 35], ...(callEnded ? { eyebrow: [card(PAD), 59] } : { meterMic: [card(PAD), 60], micLabel: [card(PAD + 23), 59], meterCall: [card(PAD + 90), 60], callLabel: [card(PAD + 113), 59] }),
        pause: [card(PAD + 80), 86], mute: [card(PAD + 114), 86], agent: [68, 86], microphone: [40, 86] } }),
    recordingCompact: ({ busyPart }) => ({ depth: size.controls, height: 134, accent: [centred(6), 45, 6, 6],
      parts: { meterMic: [centred(16), 58], meterCall: [centred(16), 75], ...(busyPart ? { [busyPart]: [27, 88] } : { clock: [centred(clockWidth * SMALL), 95] }) } }),
    paused: () => ({ depth: size.card, height: 136, button: 'resume', accent: [card(PAD), 86, 82, 28],
      parts: { title: [card(PAD), 34], clock: [16 + clockWidth, 35], eyebrow: [card(PAD), 59], finishPaused: [card(PAD + 88), 86], mute: [card(PAD + 152), 86], agent: [68, 86], microphone: [40, 86] } }),
    pausedCompact: ({ busyPart }) => ({ ...layouts.recordingCompact({ busyPart }), dim: true }),
    saving: () => ({ depth: size.card, height: 104, dim: true, accent: [card(PAD), 87, 6, 6], parts: { title: [card(PAD), 53], eyebrow: [card(PAD + 14), 81], clock: [16 + clockWidth, 54] } }),
    savingCompact: () => ({ depth: size.controls, height: 104, dim: true, accent: [centred(6), 60, 6, 6], parts: { clock: [centred(clockWidth * SMALL), 80] } }),
    // The progress moves to the resting handle, and the notch leaves the screen free while it works.
    processingCompact: ({ progress }) => ({ depth: 5, height: size.restHeight, accent: [3, 57 + 38 * (1 - Math.max(.08, progress)), 3, 38 * Math.max(.08, progress)], parts: {} }),
    processing: ({ progress }) => ({ depth: size.card, height: 116, accent: [card(PAD), 98, Math.max(6, (size.card - PAD - 16) * progress), 4], parts: { title: [card(PAD), 47], eyebrow: [card(PAD), 69], track: [card(PAD), 98], dismiss: [42, 42] } }),
    ready: () => ({ depth: size.card, height: 136, button: 'open-note', accent: [card(PAD), 86, 92, 28], parts: { eyebrow: [card(PAD), 36], title: [card(PAD), 53], dismiss: [42, 34] } }),
    error: () => ({ depth: size.card, height: 136, button: 'page', accent: [card(PAD), 86, 104, 28], parts: { eyebrow: [card(PAD), 36], title: [card(PAD), 53], dismiss: [42, 34] } }),
  };
  const SMALL = .72;
  let clockWidth = 34;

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
    const next = { polygon: polygon(outline(Math.max(...course.map(value => value.depth)), Math.max(...course.map(value => value.height)))) };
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
      element.style.transform = `translate(${right - value[`${name}.x`]}px, ${value[`${name}.y`]}px)${scale}`;
      // Parts on the right of a card wait until the parts on its left have passed them.
      const passed = depth > size.controls + 4 && rightSide.has(name) ? Math.max(0, Math.min(1, (depth - 215) / 60)) : 1;
      visible(element, value[`${name}.o`] * passed);
    }
    parts.title.style.maxWidth = `${Math.max(0, depth - PAD - 14 - (value['clock.o'] > .01 ? clockWidth + 8 : 0))}px`;
    const width = Math.max(0, value['accent.w']), height = Math.max(0, value['accent.h']);
    Object.assign(parts.accent.style, { transform: `translate(${right - value['accent.x']}px, ${value['accent.y']}px)`, width: `${width}px`, height: `${height}px`, borderRadius: `${Math.min(width, height) / 2}px` });
    parts.accent.style.setProperty('--live', `${100 * value.live}%`);
    visible(parts.accent, value['accent.o']);
    for (const [name, button] of Object.entries(accents)) visible(button, value[`label.${name}`]);
    // Each icon takes the selected color as far as the accent covers it.
    for (const name of columns) {
      const x = value['accent.x'] - value[`${name}.x`], y = value['accent.y'] - value[`${name}.y`], reach = x >= -2.01 && x - width <= -20.99 ? 1 - Math.abs(y) / SLOT : 0;
      parts[name].style.setProperty('--on', `${100 * Math.max(0, Math.min(1, reach)) * value['accent.o']}%`);
    }
    mic.style.opacity = value.mic;
    levels.style.opacity = value.levels;
    handle.style.opacity = .55 * Math.max(0, 1 - (depth - size.rest) / 7);
    region();
  }
  const start = { depth: size.rest, height: size.restHeight, live: 1, mic: 1, levels: 0, clockScale: 1, 'accent.x': 25, 'accent.y': 62, 'accent.w': 19, 'accent.h': 28, 'accent.o': 0 };
  for (const name of Object.keys(parts)) if (name !== 'accent') Object.assign(start, { [`${name}.x`]: 27, [`${name}.y`]: 62, [`${name}.o`]: 0 });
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
        if (hidden) { motion.set(`${name}.x`, target[0] > 75 ? target[0] + seen.depth - layout.depth : target[0]); motion.set(`${name}.y`, target[1]); }
        motion.to(`${name}.x`, target[0], spring, .02);
        motion.to(`${name}.y`, target[1], spring, .02);
        if (name === 'clock') { const scale = layout.depth > size.controls ? 1 : SMALL; if (hidden) motion.set('clockScale', scale); else motion.to('clockScale', scale, spring); }
      } else if (motion.target(`${name}.o`) && seen[`${name}.x`] > 75) motion.to(`${name}.x`, motion.target(`${name}.x`) + layout.depth - motionDepth, spring, .02);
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
