import { REACH, ROUND, SOFT } from './geometry.mjs';
import { paintSand, type Palette } from './rake';

/** A thought as the sand sees it. `grow` draws its rings, `moss` tints them, `work` and `voice` ripple them (all 0–1). */
export type Bed = { x: number; y: number; w: number; h: number; grow: number; moss: number; work: number; voice: number };
export type Camera = { x: number; y: number; zoom: number };

// Every thought adds exp(-distance / SOFT) to one small texture. The logarithm of the sum is the distance to all of
// them, with a soft seam where two meet, so a thousand thoughts cost the same per pixel as one.
const BED_VERTEX = `#version 300 es
layout(location=0) in vec2 corner; layout(location=1) in vec4 rect; layout(location=2) in vec4 mark;
uniform vec3 camera; uniform vec2 view;
out vec2 at; flat out vec2 half_; flat out vec4 bed;
void main() {
  half_ = rect.zw * .5; bed = mark;
  at = corner * (half_ + ${(REACH + 52).toFixed(1)} + mark.w * 110.);
  vec2 screen = (rect.xy + at - camera.xy) * camera.z / (view * .5);
  gl_Position = vec4(screen.x, -screen.y, 0., 1.);
}`;
const BED_FRAGMENT = `#version 300 es
precision highp float;
in vec2 at; flat in vec2 half_; flat in vec4 bed; out vec4 sum;
void main() {
  float r = min(min(half_.x, half_.y), ${ROUND.toFixed(1)});
  vec2 q = abs(at) - half_ + r;
  float d = max(-10., length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r);
  d *= ${REACH.toFixed(1)} / (${REACH.toFixed(1)} + bed.w * 110.);
  d += (1. - bed.x) * ${(REACH + 10).toFixed(1)};
  float e = exp(-d / ${SOFT.toFixed(1)}) * (1. - smoothstep(${(REACH + 16).toFixed(1)}, ${(REACH + 50).toFixed(1)}, d));
  sum = vec4(e, e * bed.y, e * bed.z, e * bed.w);
}`;
const SAND_VERTEX = `#version 300 es
layout(location=0) in vec2 corner; void main() { gl_Position = vec4(corner, 0., 1.); }`;
const SAND_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D field; uniform vec3 camera; uniform vec2 view, texel, light; uniform float ratio, time, depth, grain;
uniform vec3 ground, lit, shade, moss, wash;
out vec4 color;
const float REACH = ${REACH.toFixed(1)}, SOFT = ${SOFT.toFixed(1)}, SPACING = ${(REACH / 5).toFixed(2)};
float hash(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float soft(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float distanceAt(float e) { return e > 2e-6 ? -SOFT * log(e) : 220.; }
// A furrow: smooth in the middle, a crest where two tines meet, softened to the width of a pixel. Returns slope and height.
vec2 furrow(float phase, float pixel) { float t = fract(phase - .5) - .5, up = 1. - 2. * abs(t); return vec2(-clamp(t / max(pixel, .035), -1., 1.) * pow(up, 1.15), up * up); }
// Further away the rake looks wider, so lines never turn into flicker.
vec2 raked(float along, float zoom) {
  float level = max(0., log2(6.5 / (SPACING * zoom))), whole = floor(level), wide = SPACING * exp2(whole);
  float pixel = .8 / (wide * zoom);
  return mix(furrow(along / wide, pixel), furrow(along / (wide * 2.), pixel * .5), smoothstep(.55, 1., fract(level)));
}
void main() {
  vec2 pixel = vec2(gl_FragCoord.x / ratio, view.y - gl_FragCoord.y / ratio), uv = gl_FragCoord.xy / (view * ratio);
  vec2 p = camera.xy + (pixel - view * .5) / camera.z;
  vec4 f = texture(field, uv);
  float d = distanceAt(f.r);
  vec3 mark = f.r > 2e-6 ? clamp(f.gba / f.r, 0., 1.) : vec3(0.);
  vec2 slope = vec2(distanceAt(texture(field, uv + vec2(texel.x, 0.)).r) - distanceAt(texture(field, uv - vec2(texel.x, 0.)).r),
                    distanceAt(texture(field, uv - vec2(0., texel.y)).r) - distanceAt(texture(field, uv + vec2(0., texel.y)).r));
  vec2 outward = slope / max(length(slope), 1e-4);
  float hand = (soft(p * vec2(.006, .02)) - .5) * 3.4 + (soft(p * vec2(.03, .11)) - .5) * .7;   // nobody rakes with a ruler
  float ripple = mark.z * 5.5 * sin(d * .16 - time * 8.) + mark.y * 1.8 * sin(d * .19 - time * 4.5);
  float inside = 1. - smoothstep(REACH - .6 / camera.z, REACH + .6 / camera.z, d);
  vec2 ring = raked(REACH - d + ripple + hand * .5, camera.z), line = raked(p.y + hand, camera.z);
  // The open sand stays quiet so that the rings around the thoughts lead.
  vec2 normal = mix(vec2(0., line.x * .5), -outward * ring.x, inside);
  float height = mix(line.y * .45, ring.y, inside);
  // The rake pushes a little bank of sand up where the rings stop.
  // Under a stone, or where one is expected, the sand is smooth.
  float level = smoothstep(1., -6., d); normal *= 1. - level; height = mix(height, .25, level);
  float bank = (d - REACH) / 3.4, bankHeight = exp(-bank * bank) * step(d, REACH + 14.);
  normal += outward * bank * bankHeight * 1.5; height = max(height, bankHeight);
  float facing = dot(normal, light) * depth;
  float pool = 1.12 - .42 * length((pixel / view - vec2(.34, .22)) * vec2(1., .85));
  vec3 tone = ground * (.86 + .2 * pool);
  tone += lit * max(facing, 0.) * pool + lit * .22 * height * depth * pool;
  tone -= shade * max(-facing, 0.) + shade * .3 * (1. - height) * depth;
  float far = smoothstep(.62, .3, camera.z);
  tone += lit * inside * (.1 + .32 * far);
  tone = mix(tone, tone * wash, mark.x * inside);
  float wave = pow(.5 + .5 * cos((d / REACH * 1.15 - time * .55) * 6.2832), 7.);
  tone = mix(tone, moss * (.7 + .6 * height), wave * mark.y * inside * .55);
  tone += lit * mark.z * inside * (.16 + .3 * height);
  float cell = exp2(floor(log2(1.3 / camera.z) + .5)), speck = hash(floor(p / cell)), clump = soft(p / (cell * 3.2) + 11.);
  tone += ((speck - .5) * 1.2 + (clump - .5)) * grain * (.75 + .5 * height) + step(.988, hash(floor(p / (cell * 1.3)) + 7.)) * grain * 1.5;
  color = vec4(tone, 1.);
}`;

function program(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram {
  const result = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(result, shader); gl.deleteShader(shader);
  }
  gl.linkProgram(result);
  if (!gl.getProgramParameter(result, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(result) || 'The sand could not be drawn.');
  return result;
}

export type Sand = {
  resize(width: number, height: number, ratio: number): void;
  draw(beds: Bed[], camera: Camera, palette: Palette, time: number): void;
  dispose(): void;
};

/** Draws with WebGL 2, or with a plain canvas when the computer has no usable GPU. */
export function createSand(canvas: HTMLCanvasElement, redraw: () => void): Sand {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
  if (gl?.getExtension('EXT_color_buffer_float') || gl?.getExtension('EXT_color_buffer_half_float')) {
    try { return createGpuSand(canvas, gl, redraw); } catch (error) { console.error(error); }
  }
  // A canvas that has given out a WebGL context cannot give out a 2D one.
  const plain = gl ? canvas.parentElement!.insertBefore(Object.assign(document.createElement('canvas'), { className: canvas.className }), canvas.nextSibling) : canvas;
  const context = plain.getContext('2d')!;
  let size = { width: 1, height: 1, ratio: 1 };
  return {
    resize(width, height, ratio) { size = { width, height, ratio }; plain.width = Math.round(width * ratio); plain.height = Math.round(height * ratio); },
    draw(beds, camera, palette) { context.setTransform(size.ratio, 0, 0, size.ratio, 0, 0); paintSand(context, size.width, size.height, beds, camera, palette); },
    dispose() { if (plain !== canvas) plain.remove(); },
  };
}

function createGpuSand(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext, redraw: () => void): Sand {
  let width = 1, height = 1, ratio = 1, field = { width: 1, height: 1 };
  let build = setup();
  function setup() {
    gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_color_buffer_half_float');
    const bed = program(gl, BED_VERTEX, BED_FRAGMENT), sand = program(gl, SAND_VERTEX, SAND_FRAGMENT);
    const corners = gl.createBuffer(), instances = gl.createBuffer(), texture = gl.createTexture(), target = gl.createFramebuffer();
    const array = gl.createVertexArray();
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, corners); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    for (const [index, offset] of [[1, 0], [2, 16]]) { gl.enableVertexAttribArray(index); gl.vertexAttribPointer(index, 4, gl.FLOAT, false, 32, offset); gl.vertexAttribDivisor(index, 1); }
    const names = (from: WebGLProgram, list: string[]) => Object.fromEntries(list.map(name => [name, gl.getUniformLocation(from, name)]));
    return { bed, sand, corners, instances, texture, target, array, bedAt: names(bed, ['camera', 'view']), at: names(sand, ['camera', 'view', 'texel', 'light', 'ratio', 'time', 'depth', 'grain', 'ground', 'lit', 'shade', 'moss', 'wash']) };
  }
  function allocate() {
    // One texel for three screen pixels: distance is smooth, the lines are drawn from it at full sharpness.
    field = { width: Math.max(2, Math.ceil(width / 3)), height: Math.max(2, Math.ceil(height / 3)) };
    gl.bindTexture(gl.TEXTURE_2D, build.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, field.width, field.height, 0, gl.RGBA, gl.HALF_FLOAT, null);
    for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, key, value);
    gl.bindFramebuffer(gl.FRAMEBUFFER, build.target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, build.texture, 0);
  }
  const lost = (event: Event) => event.preventDefault();
  const restored = () => { build = setup(); allocate(); redraw(); };
  canvas.addEventListener('webglcontextlost', lost); canvas.addEventListener('webglcontextrestored', restored);
  allocate();
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('This GPU cannot draw the sand.');
  return {
    resize(nextWidth, nextHeight, nextRatio) {
      width = nextWidth; height = nextHeight; ratio = nextRatio;
      canvas.width = Math.max(1, Math.round(width * ratio)); canvas.height = Math.max(1, Math.round(height * ratio));
      if (!gl.isContextLost()) allocate();
    },
    draw(beds, camera, palette, time) {
      if (gl.isContextLost()) return;
      const data = new Float32Array(beds.length * 8);
      beds.forEach((bed, i) => data.set([bed.x, bed.y, bed.w, bed.h, bed.grow, bed.moss, bed.work, bed.voice], i * 8));
      gl.bindVertexArray(build.array);
      gl.bindFramebuffer(gl.FRAMEBUFFER, build.target); gl.viewport(0, 0, field.width, field.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      if (beds.length) {
        gl.bindBuffer(gl.ARRAY_BUFFER, build.instances); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
        gl.useProgram(build.bed); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        gl.uniform3f(build.bedAt.camera, camera.x, camera.y, camera.zoom); gl.uniform2f(build.bedAt.view, width, height);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, beds.length); gl.disable(gl.BLEND);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(build.sand); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, build.texture);
      const at = build.at;
      gl.uniform3f(at.camera, camera.x, camera.y, camera.zoom); gl.uniform2f(at.view, width, height);
      gl.uniform2f(at.texel, 1.5 / field.width, 1.5 / field.height); gl.uniform2f(at.light, ...palette.light);
      gl.uniform1f(at.ratio, ratio); gl.uniform1f(at.time, time); gl.uniform1f(at.depth, palette.depth); gl.uniform1f(at.grain, palette.grain);
      for (const name of ['ground', 'lit', 'shade', 'moss', 'wash'] as const) gl.uniform3f(at[name], ...palette[name]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    dispose() {
      canvas.removeEventListener('webglcontextlost', lost); canvas.removeEventListener('webglcontextrestored', restored);
      for (const item of [build.bed, build.sand]) gl.deleteProgram(item);
      gl.deleteTexture(build.texture); gl.deleteFramebuffer(build.target); gl.deleteBuffer(build.corners); gl.deleteBuffer(build.instances); gl.deleteVertexArray(build.array);
    },
  };
}
