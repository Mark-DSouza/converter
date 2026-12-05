/**
 * The animated background: one hand-written WebGL fragment shader that draws the two
 * phosphor traces over the static frame's graticule (ADR 0001).
 *
 * The static frame stays the source of truth for the scene. The shader reads each trace's
 * position and colour from the static trace elements, and at t = 0 it draws the same
 * waveform as trace.svg, so swapping the static traces for the canvas is invisible. It
 * draws only the traces, on a transparent canvas, so the graticule and vignette stay CSS.
 */

import type { WhoCategory } from "./conversions";

const VERTEX = `attribute vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }`;

/** How long a conversion's burst takes to cross the screen; then it is gone. */
const PULSE_SECONDS = 1.6;

// highp where the GPU has it: mobile mediump is often 16-bit, which quantises the trace
// into visible steps (see ADR 0001, Consequences).
const FRAGMENT = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 u_res;     // canvas size in device pixels
uniform float u_scale;  // device pixels per CSS pixel
uniform float u_time;   // seconds of animation
uniform vec2 u_centre;  // centre line of the main and low trace, CSS px from the top
uniform vec3 u_colour;  // the theme's trace colour
uniform float u_pulse;  // seconds since the last conversion's burst set off, or -1 for none

const float K = 6.2831853 / 480.0; // trace.svg's period is its 480 px tile
const float PULSE_SECONDS = ${PULSE_SECONDS.toFixed(1)};

// The trace.svg waveform (two harmonics of the tile) with each harmonic drifting at its own
// speed, so the line evolves instead of scrolling. Returns height and slope at x.
vec2 wave(float x, float t) {
  float a = K * x + 2.471 + 0.7 * t;
  float b = 3.0 * K * x - 0.130 - 1.12 * t;
  return vec2(12.0 * cos(a) + 5.4 * cos(b), -12.0 * K * sin(a) - 16.2 * K * sin(b));
}

const float BURST_HEIGHT = 28.0;  // px at the start: inside the gap under the logo
const float BURST_SPREAD = 60.0;  // px: the packet's half-width, roughly
const float BURST_K = 0.11;       // ripples about 57 px apart
const float BURST_FADE = 1.6;     // per second: down to a fifth of its height by the far edge

// A conversion's burst: a short wave packet that runs along the trace from left to right and
// dies away. It starts and ends two spreads off screen, so it never pops in or out. Returns
// height and slope at x, both 0 when no burst is running.
vec2 burst(float x) {
  if (u_pulse < 0.0) return vec2(0.0);
  float offScreen = 2.0 * BURST_SPREAD;
  float travel = u_res.x / u_scale + 2.0 * offScreen;
  float u = x - (u_pulse / PULSE_SECONDS * travel - offScreen);
  // A Gaussian envelope times a sine; the slope is that product's derivative.
  float s2 = BURST_SPREAD * BURST_SPREAD;
  float envelope = BURST_HEIGHT * exp(-u_pulse * BURST_FADE) * exp(-u * u / s2);
  float ripple = sin(BURST_K * u);
  return envelope * vec2(ripple, BURST_K * cos(BURST_K * u) - 2.0 * u / s2 * ripple);
}

// Opacity of one trace at p: the three strokes in trace.svg (a 2 px core, a 4 px stroke
// blurred by 2.5 at 50% and an 8 px stroke blurred by 9 at 35%) stacked like the SVG does.
float trace(vec2 p, float centre, float yScale, float t, vec2 kick) {
  vec2 w = wave(p.x, t) * yScale + kick;
  // Distance across the line, not straight down, so steep sections keep an even width.
  float d = abs(p.y - centre - w.x) / sqrt(1.0 + w.y * w.y);
  float core = clamp((1.0 - d) * u_scale + 0.5, 0.0, 1.0);
  float bloom = 0.288 * exp(-d * d / 15.2);
  float glow = 0.12 * exp(-d * d / 172.6);
  return 1.0 - (1.0 - core) * (1.0 - bloom) * (1.0 - glow);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, u_res.y - gl_FragCoord.y) / u_scale;
  float main = trace(p, u_centre.x, 1.0, u_time, burst(p.x));
  // The low trace matches .backdrop-trace--low: 190 px along the tile, 80% height, 45%
  // opacity, drifting the other way.
  float low = 0.45 * trace(p + vec2(190.0, 0.0), u_centre.y, 0.8, -0.6 * u_time, 0.5 * burst(p.x));
  float a = 1.0 - (1.0 - main) * (1.0 - low);
  gl_FragColor = vec4(u_colour * a, a);
}`;

/** The static frame's trace elements, whose layout and colour the shader follows. */
const STATIC_TRACES = ".backdrop-trace";
/** On the backdrop while the canvas draws the traces; the CSS hides the static ones. */
const LIVE = "is-live";

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
}

function buildProgram(gl: WebGLRenderingContext): WebGLProgram | null {
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  const program = gl.createProgram();
  if (!vertex || !fragment || !program) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

type Rgb = [number, number, number];

/** A computed CSS colour as 0–1 channels: "rgb(41, 255, 107)" → [0.16, 1, 0.42] */
function unitRgb(colour: string): Rgb {
  const [r = 0, g = 0, b = 0] = (colour.match(/[\d.]+/g) ?? []).slice(0, 3).map((part) => Number(part) / 255);
  return [r, g, b];
}

/** Each WHO category's hue, in degrees: blue for underweight, through green, to amber and reds. */
const CATEGORY_HUES: Record<WhoCategory, number> = {
  Underweight: 209,
  Normal: 154,
  Overweight: 40,
  "Obese I": 17,
  "Obese II": 0,
  "Obese III": 335,
};
/**
 * How far a BMI category moves the trace's hue towards its own: a nudge, not a recolour. At
 * 0.3 even the amber and red categories leave the trace yellow-green; much more and it would
 * turn orange, the colour ADR 0001 keeps for what you interact with.
 */
const TINT_STRENGTH = 0.3;
/** How long the tint takes to come in or clear, in seconds. */
const TINT_SECONDS = 0.8;

/**
 * `colour` with its hue moved `amount` of the way (the short way round) towards `hue`, keeping
 * its lightness and saturation, so the theme's trace stays as light or as dark as it was.
 */
function nudgeHue([r, g, b]: Rgb, hue: number, amount: number): Rgb {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const chroma = max - min;
  if (chroma === 0) return [r, g, b];
  const lightness = (max + min) / 2;
  const sector = max === r ? ((g - b) / chroma + 6) % 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
  const from = sector * 60;
  const turn = ((hue - from + 540) % 360) - 180;
  const to = (from + turn * amount + 360) % 360;
  // HSL back to RGB, with the same chroma and lightness.
  const channel = (n: number) => {
    const k = (n + to / 30) % 12;
    return lightness - (chroma / 2) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [channel(0), channel(8), channel(4)];
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** The running background, for the app to react through. */
export interface BackgroundShader {
  /** Sends a burst along the trace, as after a conversion. */
  pulse(): void;
  /** Nudges the trace's hue towards a BMI category's, or eases it back for null. */
  setTint(category: WhoCategory | null): void;
}

/**
 * Starts the animated background in `backdrop`, unless the visitor prefers reduced motion
 * or WebGL is unavailable, in which case the static frame stays and this returns null.
 * Never throws.
 */
export function startBackgroundShader(backdrop: HTMLElement): BackgroundShader | null {
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  if (reducedMotion.matches) return null;

  const [mainTrace, lowTrace] = backdrop.querySelectorAll<HTMLElement>(STATIC_TRACES);
  if (!mainTrace || !lowTrace) return null;

  const canvas = document.createElement("canvas");
  let gl: WebGLRenderingContext | null = null;
  try {
    gl = canvas.getContext("webgl", { antialias: false, depth: false, powerPreference: "low-power" });
  } catch {
    // Treated like no WebGL: the static frame stays.
  }
  const program = gl && buildProgram(gl);
  if (!gl || !program) return null;
  // Narrowed once, for the closures below.
  const context = gl;

  context.useProgram(program);
  // One oversized triangle covers the viewport.
  context.bindBuffer(context.ARRAY_BUFFER, context.createBuffer());
  context.bufferData(context.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), context.STATIC_DRAW);
  const position = context.getAttribLocation(program, "a_pos");
  context.enableVertexAttribArray(position);
  context.vertexAttribPointer(position, 2, context.FLOAT, false, 0, 0);
  const uniform = (name: string) => context.getUniformLocation(program, name);
  const uRes = uniform("u_res");
  const uScale = uniform("u_scale");
  const uTime = uniform("u_time");
  const uCentre = uniform("u_centre");
  const uColour = uniform("u_colour");
  const uPulse = uniform("u_pulse");

  const centre = (trace: HTMLElement) => {
    const box = trace.getBoundingClientRect();
    return box.top + box.height / 2;
  };

  /** Matches the canvas to the screen and the traces to the static frame's layout. */
  const measure = () => {
    // Full pixel density, capped at 2×, so the thin line stays crisp while it moves.
    // Don't lower it on phones: the trace visibly steps (ADR 0001, Consequences).
    const scale = Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(innerWidth * scale);
    canvas.height = Math.round(innerHeight * scale);
    context.viewport(0, 0, canvas.width, canvas.height);
    context.uniform2f(uRes, canvas.width, canvas.height);
    context.uniform1f(uScale, scale);
    context.uniform2f(uCentre, centre(mainTrace), centre(lowTrace));
  };

  /** The theme's trace colour, and that colour with the current BMI category's hue nudge. */
  let plainColour: Rgb = [0, 0, 0];
  let tintedColour: Rgb = [0, 0, 0];
  let category: WhoCategory | null = null;
  /** How far the tint has come in, 0–1. It eases towards 1 while a category is set, else to 0. */
  let tintAmount = 0;

  const updateTintedColour = () => {
    if (category) tintedColour = nudgeHue(plainColour, CATEGORY_HUES[category], TINT_STRENGTH);
  };

  /** The colour follows the theme, through the static trace's own colour. */
  const readColour = () => {
    plainColour = unitRgb(getComputedStyle(mainTrace).backgroundColor);
    updateTintedColour();
  };

  let time = 0;
  let frame = 0;
  let last: number | null = null;
  /** When, in animation time, the last burst set off. */
  let pulsedAt: number | null = null;

  const draw = () => {
    context.uniform3f(uColour, ...mixRgb(plainColour, tintedColour, tintAmount));
    const sincePulse = pulsedAt === null ? -1 : time - pulsedAt;
    context.uniform1f(uPulse, sincePulse < PULSE_SECONDS ? sincePulse : -1);
    context.uniform1f(uTime, time);
    context.drawArrays(context.TRIANGLES, 0, 3);
  };

  const tick = (now: number) => {
    // Time only advances while frames are drawn, so the trace resumes where it paused.
    const step = last === null ? 0 : Math.min(now - last, 100) / 1000;
    last = now;
    time += step;
    // Eased at a steady rate, so it settles exactly rather than creeping towards its target.
    const ease = step / TINT_SECONDS;
    tintAmount = category ? Math.min(1, tintAmount + ease) : Math.max(0, tintAmount - ease);
    draw();
    frame = requestAnimationFrame(tick);
  };

  const run = () => {
    if (frame || document.hidden || reducedMotion.matches) return;
    last = null;
    frame = requestAnimationFrame(tick);
  };

  const pause = () => {
    cancelAnimationFrame(frame);
    frame = 0;
  };

  /** Hands the background back to the static frame for good. */
  const stop = () => {
    pause();
    backdrop.classList.remove(LIVE);
    canvas.remove();
    removeEventListener("resize", onResize);
    document.removeEventListener("visibilitychange", onVisibility);
    reducedMotion.removeEventListener("change", onMotion);
    darkScheme.removeEventListener("change", onScheme);
  };

  const onResize = () => {
    measure();
    draw();
  };
  const onVisibility = () => (document.hidden ? pause() : run());
  const onMotion = () => {
    if (reducedMotion.matches) stop();
  };
  const darkScheme = matchMedia("(prefers-color-scheme: dark)");
  const onScheme = () => {
    readColour();
    draw();
  };

  measure();
  readColour();
  // The first frame (t = 0) is the static frame, so the swap can't be seen.
  canvas.className = "backdrop-canvas";
  backdrop.append(canvas);
  draw();
  backdrop.classList.add(LIVE);

  addEventListener("resize", onResize);
  document.addEventListener("visibilitychange", onVisibility);
  reducedMotion.addEventListener("change", onMotion);
  darkScheme.addEventListener("change", onScheme);
  canvas.addEventListener("webglcontextlost", stop);
  run();

  return {
    pulse() {
      pulsedAt = time;
    },
    setTint(next) {
      category = next;
      updateTintedColour();
    },
  };
}
