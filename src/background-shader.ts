/**
 * The animated background: one hand-written WebGL fragment shader that draws the two
 * phosphor traces over the static frame's graticule (ADR 0001).
 *
 * The static frame stays the source of truth for the scene. The shader reads each trace's
 * position and colour from the static trace elements, and at t = 0 it draws the same
 * waveform as trace.svg, so swapping the static traces for the canvas is invisible. It
 * draws only the traces, on a transparent canvas, so the graticule and vignette stay CSS.
 */

const VERTEX = `attribute vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }`;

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

const float K = 6.2831853 / 480.0; // trace.svg's period is its 480 px tile

// The trace.svg waveform (two harmonics of the tile) with each harmonic drifting at its own
// speed, so the line evolves instead of scrolling. Returns height and slope at x.
vec2 wave(float x, float t) {
  float a = K * x + 2.471 + 0.7 * t;
  float b = 3.0 * K * x - 0.130 - 1.12 * t;
  return vec2(12.0 * cos(a) + 5.4 * cos(b), -12.0 * K * sin(a) - 16.2 * K * sin(b));
}

// Opacity of one trace at p: the three strokes in trace.svg (a 2 px core, a 4 px stroke
// blurred by 2.5 at 50% and an 8 px stroke blurred by 9 at 35%) stacked like the SVG does.
float trace(vec2 p, float centre, float yScale, float t) {
  vec2 w = wave(p.x, t) * yScale;
  // Distance across the line, not straight down, so steep sections keep an even width.
  float d = abs(p.y - centre - w.x) / sqrt(1.0 + w.y * w.y);
  float core = clamp((1.0 - d) * u_scale + 0.5, 0.0, 1.0);
  float bloom = 0.288 * exp(-d * d / 15.2);
  float glow = 0.12 * exp(-d * d / 172.6);
  return 1.0 - (1.0 - core) * (1.0 - bloom) * (1.0 - glow);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, u_res.y - gl_FragCoord.y) / u_scale;
  float main = trace(p, u_centre.x, 1.0, u_time);
  // The low trace matches .backdrop-trace--low: 190 px along the tile, 80% height, 45%
  // opacity, drifting the other way.
  float low = 0.45 * trace(p + vec2(190.0, 0.0), u_centre.y, 0.8, -0.6 * u_time);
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

/** A computed CSS colour as 0–1 channels: "rgb(41, 255, 107)" → [0.16, 1, 0.42] */
const unitRgb = (colour: string) => (colour.match(/[\d.]+/g) ?? []).slice(0, 3).map((part) => Number(part) / 255);

/**
 * Starts the animated background in `backdrop`, unless the visitor prefers reduced motion
 * or WebGL is unavailable, in which case the static frame stays. Never throws.
 */
export function startBackgroundShader(backdrop: HTMLElement): void {
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  if (reducedMotion.matches) return;

  const [mainTrace, lowTrace] = backdrop.querySelectorAll<HTMLElement>(STATIC_TRACES);
  if (!mainTrace || !lowTrace) return;

  const canvas = document.createElement("canvas");
  let gl: WebGLRenderingContext | null = null;
  try {
    gl = canvas.getContext("webgl", { antialias: false, depth: false, powerPreference: "low-power" });
  } catch {
    // Treated like no WebGL: the static frame stays.
  }
  const program = gl && buildProgram(gl);
  if (!gl || !program) return;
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

  /** The colour follows the theme, through the static trace's own colour. */
  const readColour = () => {
    const [r = 0, g = 0, b = 0] = unitRgb(getComputedStyle(mainTrace).backgroundColor);
    context.uniform3f(uColour, r, g, b);
  };

  let time = 0;
  let frame = 0;
  let last: number | null = null;

  const draw = () => {
    context.uniform1f(uTime, time);
    context.drawArrays(context.TRIANGLES, 0, 3);
  };

  const tick = (now: number) => {
    // Time only advances while frames are drawn, so the trace resumes where it paused.
    if (last !== null) time += Math.min(now - last, 100) / 1000;
    last = now;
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
}
