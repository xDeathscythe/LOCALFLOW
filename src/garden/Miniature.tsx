import { useEffect, useRef } from 'react';
import { REACH } from './geometry.mjs';
import { paintSand, paletteFor, isDay, type GardenTheme } from './rake';
import type { GardenSummary } from './types';

const WIDTH = 216, HEIGHT = 132;

/** A whole garden seen from above. */
export function Miniature({ shape, theme }: { shape: GardenSummary['shape']; theme: GardenTheme }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current!, context = element.getContext('2d')!, ratio = Math.min(2, devicePixelRatio || 1);
    element.width = WIDTH * ratio; element.height = HEIGHT * ratio; context.scale(ratio, ratio);
    const left = Math.min(0, ...shape.map(([x, , w]) => x - w / 2)), right = Math.max(0, ...shape.map(([x, , w]) => x + w / 2));
    const top = Math.min(0, ...shape.map(([, y, , h]) => y - h / 2)), bottom = Math.max(0, ...shape.map(([, y, , h]) => y + h / 2));
    const zoom = Math.min(.3, (WIDTH - 12) / (right - left + REACH * 2), (HEIGHT - 12) / (bottom - top + REACH * 2)), camera = { x: (left + right) / 2, y: (top + bottom) / 2, zoom };
    paintSand(context, WIDTH, HEIGHT, shape.map(([x, y, w, h]) => ({ x, y, w, h, grow: 1, moss: 0 })), camera, paletteFor(theme), 3);
    context.fillStyle = isDay(theme) ? '#3c4340' : '#8d938f'; context.beginPath();
    for (const [x, y, w, h] of shape) context.roundRect((x - camera.x - w / 2) * zoom + WIDTH / 2, (y - camera.y - h / 2) * zoom + HEIGHT / 2, w * zoom, h * zoom, Math.min(26, h / 2) * zoom);
    context.fill();
  }, [shape, theme]);
  return <canvas ref={canvas} className="gardenMiniature" aria-hidden="true" />;
}
