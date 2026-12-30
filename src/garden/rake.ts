import { REACH, ROUND } from './geometry.mjs';
import type { Bed, Camera } from './sand';

type Color = [number, number, number];
export type Palette = { ground: Color; lit: Color; shade: Color; moss: Color; /** Moss colours the sand it grows in. */ wash: Color; depth: number; grain: number; light: [number, number] };
export type GardenTheme = 'dark' | 'light' | 'static-black' | 'static-white' | 'night' | 'day';

export const isDay = (theme: GardenTheme): boolean => theme === 'light' || theme === 'static-white' || theme === 'day';

const NIGHT = { ground: [.088, .092, .107], lit: [.152, .163, .166], shade: [.058, .058, .056], moss: [.30, .43, .73], wash: [.76, .91, 1.24], depth: 1, grain: .03 } as const;
const DAY = { ground: [.868, .874, .90], lit: [.1, .1, .096], shade: [.235, .228, .222], moss: [.38, .51, .76], wash: [.77, .86, 1.04], depth: .82, grain: .04 } as const;

/** The light crosses the garden with the hours, low from the left in the morning and from the right at night. */
export function paletteFor(theme: GardenTheme, now = new Date()): Palette {
  const angle = (-150 + (now.getHours() + now.getMinutes() / 60) / 24 * 120) * Math.PI / 180;
  const base = isDay(theme) ? DAY : NIGHT, ground = theme === 'night' ? [0, 0, 0] : theme === 'static-black' ? [.045, .048, .048] : theme === 'static-white' ? [.925, .928, .92] : base.ground;
  return { ...base, ground: ground as Color, light: [Math.cos(angle), Math.sin(angle)] } as unknown as Palette;
}

const css = (color: Color, add: Color = [0, 0, 0], times = 1) => `rgb(${color.map((value, i) => Math.round(255 * Math.max(0, Math.min(1, value + add[i] * times)))).join(' ')})`;

/** The same garden without a GPU: filling every bed at each ring's offset merges the rings exactly like the shader. */
export function paintSand(context: CanvasRenderingContext2D, width: number, height: number, beds: Pick<Bed, 'x' | 'y' | 'w' | 'h' | 'grow' | 'moss'>[], camera: Camera, palette: Palette, rings = 5): void {
  const spacing = REACH / rings, step = spacing * camera.zoom, at = (value: number, origin: number, size: number) => (value - origin) * camera.zoom + size / 2;
  context.fillStyle = css(palette.ground); context.fillRect(0, 0, width, height);
  let gap = step; while (gap < 4) gap *= 2;
  context.fillStyle = css(palette.ground, palette.lit, .62);
  for (let y = ((height / 2 - camera.y * camera.zoom) % gap + gap) % gap; y < height; y += gap) context.fillRect(0, y, width, Math.max(.6, gap * .16));
  const fill = (offset: number, style: string) => {
    context.fillStyle = style; context.beginPath();
    for (const bed of beds) {
      const grown = offset - (1 - bed.grow) * REACH; if (grown < 0) continue;
      const w = (bed.w + grown * 2) * camera.zoom, h = (bed.h + grown * 2) * camera.zoom;
      context.roundRect(at(bed.x, camera.x, width) - w / 2, at(bed.y, camera.y, height) - h / 2, w, h, (Math.min(ROUND, bed.w / 2, bed.h / 2) + grown) * camera.zoom);
    }
    context.fill();
  };
  const line = Math.max(.7 / camera.zoom, spacing * .17);
  for (let ring = rings; ring > 0; ring--) { fill(ring * spacing, css(palette.ground, palette.lit, 1.05)); fill(ring * spacing - line, css(palette.ground, palette.lit, .16)); }
}
