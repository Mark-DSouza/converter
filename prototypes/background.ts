/**
 * Minimal full-screen fragment-shader runner for the prototype backgrounds.
 * Uniforms every shader gets:
 *   u_res     render size in pixels
 *   u_time    seconds since start
 *   u_pulse   seconds since the last conversion pulse (large when none yet)
 *   u_tint    current tint colour (BMI category), linear 0..1
 *   u_tintMix 0..1, eased towards 1 while a tint is set
 */
export interface Background {
  pulse(): void;
  setTint(rgb: readonly [number, number, number] | null): void;
  /** Stops rendering and releases the WebGL context (used when switching direction). */
  stop(): void;
}

const VERTEX = `
attribute vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
`;

const HEADER = `
precision mediump float;
uniform vec2 u_res;
uniform float u_time;
uniform float u_pulse;
uniform vec3 u_tint;
uniform float u_tintMix;
`;

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) ?? "shader compile failed");
  }
  return shader;
}

const noop: Background = { pulse() {}, setTint() {}, stop() {} };

export function startBackground(canvas: HTMLCanvasElement, fragment: string): Background {
  const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
  if (!gl) return noop;

  const program = gl.createProgram()!;
  try {
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, HEADER + fragment));
  } catch (error) {
    console.error(error);
    return noop;
  }
  gl.linkProgram(program);
  gl.useProgram(program);

  // One oversized triangle covers the viewport.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const pos = gl.getAttribLocation(program, "a_pos");
  gl.enableVertexAttribArray(pos);
  gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);

  const u = (name: string) => gl.getUniformLocation(program, name);
  const uRes = u("u_res");
  const uTime = u("u_time");
  const uPulse = u("u_pulse");
  const uTint = u("u_tint");
  const uTintMix = u("u_tintMix");

  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isPhone = () => innerWidth < 700;

  const resize = () => {
    // Phones render at lower resolution; the shaders are all soft fields anyway.
    const scale = Math.min(devicePixelRatio, 1.5) * (isPhone() ? 0.6 : 1);
    canvas.width = Math.round(innerWidth * scale);
    canvas.height = Math.round(innerHeight * scale);
    gl.viewport(0, 0, canvas.width, canvas.height);
  };
  resize();
  const onResize = () => {
    resize();
    if (reduced) draw(performance.now());
  };
  addEventListener("resize", onResize);

  const start = performance.now();
  let lastPulse = -1e6;
  let tint: readonly [number, number, number] = [1, 1, 1];
  let tintTarget = 0;
  let tintMix = 0;
  let lastFrame = 0;

  const draw = (now: number) => {
    // A fixed seed under reduced motion gives one well-composed still frame.
    const t = reduced ? 42 : (now - start) / 1000;
    tintMix += (tintTarget - tintMix) * (reduced ? 1 : 0.04);
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uTime, t);
    gl.uniform1f(uPulse, reduced ? 1e6 : (now - lastPulse) / 1000);
    gl.uniform3f(uTint, tint[0], tint[1], tint[2]);
    gl.uniform1f(uTintMix, tintMix);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  let stopped = false;
  let rafId = 0;
  const frame = (now: number) => {
    if (stopped) return;
    rafId = requestAnimationFrame(frame);
    if (document.hidden) return;
    // ~30 fps on phones.
    if (isPhone() && now - lastFrame < 32) return;
    lastFrame = now;
    draw(now);
  };

  // Start after first paint so the background never competes with the content.
  const begin = () => {
    if (stopped) return;
    if (reduced) draw(performance.now());
    else rafId = requestAnimationFrame(frame);
  };
  if ("requestIdleCallback" in window) requestIdleCallback(begin, { timeout: 500 });
  else setTimeout(begin, 200);

  return {
    pulse() {
      lastPulse = performance.now();
    },
    setTint(rgb) {
      if (rgb) tint = rgb;
      tintTarget = rgb ? 1 : 0;
      if (reduced && !stopped) draw(performance.now());
    },
    stop() {
      stopped = true;
      cancelAnimationFrame(rafId);
      removeEventListener("resize", onResize);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
