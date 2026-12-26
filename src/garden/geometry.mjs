// Where thoughts sit and which ones belong together. Shared by the host, the desktop and the phone.
// The sand uses the same numbers, so what looks joined is joined.

/** How far the raked rings reach from the edge of a thought. */
export const REACH = 72;
/** Softness of the place where two sets of rings flow into each other. */
export const SOFT = 16;
/** Edges closer than this share their outer ring. */
export const JOIN = 2 * REACH + 2 * SOFT * Math.LN2;
/** Corner radius of a thought in the sand. */
export const ROUND = 26;
const GAP = 24, LINE = 22, PAD_X = 44, PAD_Y = 34, MIN_W = 124, MAX_W = 304, MAX_LINES = 9;

// Han, kana, Hangul and full-width forms take about twice the width of other letters.
const wide = code => (code >= 0x1100 && code <= 0x115f) || (code >= 0x2e80 && code <= 0xa4cf) || (code >= 0xac00 && code <= 0xd7a3) || (code >= 0xf900 && code <= 0xfaff) || (code >= 0xfe30 && code <= 0xfe6f) || (code >= 0xff00 && code <= 0xff60) || code >= 0x1f300;

export function sizeOf(thought) {
  if (thought.image) return { w: 240, h: thought.text ? 236 : 180 };
  const scale = thought.strong ? 1.22 : 1;
  let run = 0, longest = 0, hard = 0;
  for (const line of String(thought.text || '').split('\n')) {
    let width = 0;
    for (const char of line) { const code = char.codePointAt(0); width += wide(code) ? 15 : code >= 0x370 ? 8.5 : 7.7; }
    run += width; longest = Math.max(longest, width); hard++;
  }
  // About twice as wide as tall reads comfortably; a few words stay on one line.
  const ideal = Math.max(176, Math.sqrt(run * LINE * 2.3) + 18);
  const inner = Math.min(MAX_W - PAD_X, Math.max(MIN_W - PAD_X, Math.min(longest + 6, ideal)));
  const lines = Math.min(MAX_LINES, Math.max(hard, Math.ceil(run / (inner * .9))));
  const extra = thought.kind === 'leaf' ? 20 : 0;
  return { w: Math.round((inner + PAD_X) * scale), h: Math.round((lines * LINE + PAD_Y + extra) * scale) };
}

const box = thought => { const { w, h } = sizeOf(thought); return { x: thought.x, y: thought.y, w, h }; };
const round = ({ w, h }) => Math.min(ROUND, w / 2, h / 2);
// A rounded box is a smaller box with a disc rolled around it, which gives the exact distance between two.
const gap = (a, b, ra = 0, rb = 0) => Math.max(0, Math.hypot(Math.max(0, Math.abs(a.x - b.x) - (a.w + b.w) / 2 + ra + rb), Math.max(0, Math.abs(a.y - b.y) - (a.h + b.h) / 2 + ra + rb)) - ra - rb);

export function boundsOf(thoughts) {
  if (!thoughts.length) return { x: 0, y: 0, w: 0, h: 0 };
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const { x, y, w, h } of thoughts.map(box)) { left = Math.min(left, x - w / 2); right = Math.max(right, x + w / 2); top = Math.min(top, y - h / 2); bottom = Math.max(bottom, y + h / 2); }
  return { x: (left + right) / 2, y: (top + bottom) / 2, w: right - left, h: bottom - top };
}

// ponytail: compares every pair; a grid is worth it once gardens hold thousands of thoughts.
export function groupsOf(thoughts) {
  const boxes = thoughts.map(box), root = boxes.map((_, i) => i);
  const find = i => { while (root[i] !== i) { root[i] = root[root[i]]; i = root[i]; } return i; };
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (gap(boxes[i], boxes[j], round(boxes[i]), round(boxes[j])) < JOIN) root[find(j)] = find(i);
  const groups = new Map();
  thoughts.forEach((thought, i) => { const key = find(i); groups.set(key, [...(groups.get(key) || []), thought.id]); });
  return [...groups.values()].sort((a, b) => b.length - a.length);
}

// Tries widening ovals around the anchor and takes the closest place where nothing overlaps.
function freeSpot(boxes, anchor, size, space) {
  // A box in the way of one spot usually blocks the next spot in that direction too, so it is tried first.
  const start = boxes.length * 2.39996, blockers = [], near = space * space;
  const hits = (spot, other) => {
    if (!other) return false;
    const dx = Math.max(0, Math.abs(spot.x - other.x) - (size.w + other.w) / 2), dy = Math.max(0, Math.abs(spot.y - other.y) - (size.h + other.h) / 2);
    return dx * dx + dy * dy < near;
  };
  const fits = (spot, way = 0) => !hits(spot, blockers[way]) && !(blockers[way] = boxes.find(other => hits(spot, other)));
  if (fits(anchor)) return { x: Math.round(anchor.x), y: Math.round(anchor.y) };
  for (let step = 1; step < 400; step++) {
    const radius = step * 14, spots = Math.min(48, 8 + step * 2);
    let best = null, closest = Infinity;
    for (let i = 0; i < spots; i++) {
      const angle = start + i / spots * Math.PI * 2, spot = { x: anchor.x + Math.cos(angle) * radius * 1.35, y: anchor.y + Math.sin(angle) * radius };
      if (!fits(spot, i)) continue;
      const distance = Math.hypot(spot.x - anchor.x, spot.y - anchor.y);
      if (distance < closest - 1) { best = spot; closest = distance; }
    }
    if (best) return { x: Math.round(best.x), y: Math.round(best.y) };
  }
  return { x: Math.round(anchor.x), y: Math.round(anchor.y + 6000) };
}

export function placeNear(thoughts, anchor, size) { return freeSpot(thoughts.map(box), { x: anchor.x, y: anchor.y }, size, GAP); }

export function arrange(thoughts, groups) {
  if (!thoughts.length) return [];
  const byId = new Map(thoughts.map(thought => [thought.id, thought])), used = new Set();
  const lists = groups.map(ids => ids.filter(id => byId.has(id) && !used.has(id) && used.add(id))).filter(ids => ids.length);
  for (const { id } of thoughts) if (!used.has(id)) lists.push([id]);
  const center = boundsOf(thoughts), clusters = lists.sort((a, b) => b.length - a.length).map(ids => {
    const placed = [];
    for (const id of ids) { const thought = byId.get(id), size = sizeOf(thought); placed.push({ ...thought, ...freeSpot(placed.map(box), { x: 0, y: 0 }, size, GAP) }); }
    return { placed, bounds: boundsOf(placed) };
  });
  const taken = [];
  return clusters.flatMap(({ placed, bounds }) => {
    const spot = freeSpot(taken, center, { w: bounds.w, h: bounds.h }, JOIN + 56);
    taken.push({ ...spot, w: bounds.w, h: bounds.h });
    return placed.map(({ id, x, y }) => ({ id, x: Math.round(spot.x + x - bounds.x), y: Math.round(spot.y + y - bounds.y) }));
  });
}
