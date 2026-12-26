/** The notch of the computer (public/edge-shape.js), a tenth larger for a finger. Every other number here is in its pixels. */
export const SCALE = 1.1;
/** Pressed against the edge of the screen, and open with its three buttons: how deep the body is, and how high. */
export const REST = { depth: 3.35, height: 63 }, RAIL = { depth: 48, height: 148 };
/** The buttons are squares of SLOT, one STEP apart. */
export const SLOT = 34, STEP = 40;
/** Above and below the body one curve runs out to the edge of the screen; the margin is for the springs, which go a little too far. */
export const SWEEP = 18, MARGIN = 3;
export const MIDDLE = MARGIN + SWEEP + RAIL.height / 2;

/** One line from the resting handle to the buttons. The edge of the screen is at x = RAIL.depth + MARGIN. */
export function outline(depth: number, height: number): string {
  'worklet';
  const mix = (from: number, to: number, amount: number) => from + (to - from) * Math.min(1, Math.max(0, amount));
  const small = (depth - REST.depth) / (31 - REST.depth), large = (depth - 31) / 70, sweep = mix(10.7, SWEEP, small), round = mix(.4477, .3, large);
  const cornerX = Math.min(depth / 2, mix(15.5, 32, large)), cornerY = Math.min(height / 2, mix(mix(10.7, 18.5, small), 32, large)), sweepX = Math.min(90, depth - cornerX);
  const x = (inset: number) => (RAIL.depth + MARGIN - inset).toFixed(2), upper = (below: number) => (MIDDLE - height / 2 + below).toFixed(2), lower = (above: number) => (MIDDLE + height / 2 - above).toFixed(2);
  return `M${x(0)} ${upper(-sweep)}C${x(0)} ${upper(-sweep * .4477)} ${x(sweepX * .4477)} ${upper(0)} ${x(sweepX)} ${upper(0)}L${x(depth - cornerX)} ${upper(0)}`
    + `C${x(depth - cornerX * round)} ${upper(0)} ${x(depth)} ${upper(cornerY * round)} ${x(depth)} ${upper(cornerY)}L${x(depth)} ${lower(cornerY)}`
    + `C${x(depth)} ${lower(cornerY * round)} ${x(depth - cornerX * round)} ${lower(0)} ${x(depth - cornerX)} ${lower(0)}L${x(sweepX)} ${lower(0)}`
    + `C${x(sweepX * .4477)} ${lower(0)} ${x(0)} ${lower(-sweep * .4477)} ${x(0)} ${lower(-sweep)}Z`;
}
