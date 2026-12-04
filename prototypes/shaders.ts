/**
 * Fragment shader bodies, one per direction. Coordinates are normalised to
 * "design units": 900 units tall whatever the render resolution, so line
 * widths look the same on phone (low-res) and desktop.
 */

const COMMON = `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
vec2 units() { return gl_FragCoord.xy / u_res.y * 900.0; }
float width() { return u_res.x / u_res.y * 900.0; }
float vignette() {
  vec2 uv = gl_FragCoord.xy / u_res;
  return smoothstep(1.25, 0.35, length((uv - 0.5) * vec2(1.2, 1.0)));
}
/* Anti-aliased line of a regular grid: 1 on the line, 0 off it. */
float grid(vec2 p, float size, float w) {
  vec2 f = abs(fract(p / size - 0.5) - 0.5) * size;
  return smoothstep(w, 0.0, min(f.x, f.y));
}
`;

/** Warm instrument panel: dot graticule and a live oscilloscope trace. */
export const INSTRUMENT = `${COMMON}
/* Height of the trace at x (0..1 across the screen), in design units. */
float traceY(float x, float baseY, float amp, float speed, float burstAmp) {
  // Each conversion launches a burst that sweeps left to right across the screen.
  float c = u_pulse * 0.85 - 0.1;
  float burst = exp(-u_pulse * 1.1) * exp(-pow((x - c) * 9.0, 2.0)) * sin((x - c) * 110.0);
  return baseY
    + amp * sin(x * 9.0 + u_time * speed)
    + amp * 0.45 * sin(x * 23.0 - u_time * speed * 1.6)
    + burstAmp * burst;
}
/* Distance from p to the trace, corrected for slope so the line keeps one even width
   on steep sections instead of thinning out and breaking up. */
float trace(vec2 p, float baseY, float amp, float speed, float burstAmp) {
  float W = width();
  float x = p.x / W;
  float e = 1.0 / W; // one design unit across
  float y = traceY(x, baseY, amp, speed, burstAmp);
  float slope = (traceY(x + e, baseY, amp, speed, burstAmp) - traceY(x - e, baseY, amp, speed, burstAmp)) * 0.5;
  float vertical = abs(p.y - y);
  // The slope correction only holds near the line; further out it would smear the glow
  // into vertical columns, so blend back to the plain vertical distance.
  return mix(vertical / sqrt(1.0 + slope * slope), vertical, smoothstep(4.0, 24.0, vertical));
}
void main() {
  vec2 p = units();
  vec3 col = vec3(0.052, 0.051, 0.045);

  // Dot graticule, with brighter dots every 5th.
  vec2 g = fract(p / 30.0) - 0.5;
  vec2 G = fract(p / 150.0) - 0.5;
  col += vec3(0.075, 0.072, 0.062) * smoothstep(1.4 / 30.0, 0.0, length(g));
  col += vec3(0.07, 0.068, 0.058) * smoothstep(2.0 / 150.0, 0.0, length(G));

  // Electric-green phosphor trace; the BMI category only nudges its hue.
  vec3 signal = mix(vec3(0.16, 1.0, 0.42), u_tint, u_tintMix * 0.3);

  // Slow scanning sweep line.
  float sweep = fract(u_time * 0.035);
  float sx = abs(p.x / width() - sweep) * width();
  col += vec3(0.05, 0.14, 0.08) * exp(-sx * 0.05) * 0.35;

  col *= 0.55 + 0.45 * vignette();

  // The main trace starts in the band the page leaves under the logo; its swing and
  // bursts scale to that band so they fit between the logo and the first module.
  // Drawn after the vignette so it stays vivid edge to edge.
  float band = max(u_channel.y, 8.0);
  float d1 = trace(p, u_channel.x, min(18.0, band * 0.3), 0.7, min(90.0, band * 0.7));
  float d2 = trace(p + vec2(400.0, 0.0), 150.0, 10.0, -0.45, 40.0);
  col += signal * (smoothstep(2.4, 0.0, d1) * 1.0 + exp(-d1 * 0.06) * 0.24);
  col += signal * 0.55 * (smoothstep(1.6, 0.0, d2) * 0.6 + exp(-d2 * 0.09) * 0.1);
  col += (hash(gl_FragCoord.xy + fract(u_time)) - 0.5) * 0.025;
  gl_FragColor = vec4(col, 1.0);
}
`;

/** Drafting table: panning grid and construction geometry drawing itself. */
export const BLUEPRINT = `${COMMON}
float dashedRing(vec2 p, vec2 c, float r, float reveal, float dashes) {
  float a = atan(p.y - c.y, p.x - c.x) / 6.28318 + 0.5;
  float on = step(a, reveal) * step(0.45, fract(a * dashes));
  return smoothstep(1.3, 0.0, abs(length(p - c) - r)) * on;
}
float line(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return smoothstep(1.1, 0.0, length(pa - ba * h));
}
void main() {
  vec2 s = units();
  float W = width();
  vec3 ink = mix(vec3(0.55, 0.82, 1.0), u_tint, u_tintMix * 0.7);

  vec3 col = mix(vec3(0.028, 0.086, 0.2), vec3(0.04, 0.13, 0.28), gl_FragCoord.y / u_res.y);
  vec2 p = s + vec2(u_time * 5.0, u_time * 2.5);
  col += vec3(0.4, 0.65, 0.95) * (grid(p, 20.0, 0.8) * 0.045 + grid(p, 100.0, 1.0) * 0.12);

  // Construction geometry anchored to the screen, drawing over ~16 s cycles.
  float cyc = fract(u_time / 16.0);
  float reveal = smoothstep(0.0, 0.7, cyc) * (1.0 - smoothstep(0.92, 1.0, cyc));
  vec2 c1 = vec2(W * 0.82, 700.0);
  vec2 c2 = vec2(W * 0.14, 190.0);
  float geo = 0.0;
  geo += dashedRing(s, c1, 230.0, reveal, 90.0);
  geo += dashedRing(s, c1, 150.0, reveal * 0.85, 60.0) * 0.6;
  geo += dashedRing(s, c2, 170.0, reveal, 70.0) * 0.8;
  geo += line(s, c1, mix(c1, c2, reveal)) * 0.5;
  geo += line(s, c1 - vec2(260.0, 0.0), c1 + vec2(260.0, 0.0)) * 0.35;
  geo += line(s, c1 - vec2(0.0, 260.0), c1 + vec2(0.0, 260.0)) * 0.35;
  col += ink * geo * 0.32;

  // Conversion pulse: a measured ring expanding from the screen centre.
  vec2 centre = vec2(W * 0.5, 450.0);
  float r = u_pulse * 900.0;
  float ring = smoothstep(2.0, 0.0, abs(length(s - centre) - r)) * exp(-u_pulse * 1.4);
  float halo = exp(-abs(length(s - centre) - r) * 0.05) * exp(-u_pulse * 2.0);
  col += ink * (ring * 0.7 + halo * 0.12);

  // Paper tooth.
  col += (noise(gl_FragCoord.xy * 0.9) - 0.5) * 0.03;
  col *= 0.7 + 0.3 * vignette();
  gl_FragColor = vec4(col, 1.0);
}
`;

/** Flowing aurora field behind frosted glass. */
export const AURORA = `${COMMON}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; }
  return v;
}
void main() {
  vec2 uv = units() / 900.0;
  float t = u_time * 0.035;
  vec2 q = vec2(fbm(uv * 1.3 + vec2(t, -t * 0.6)), fbm(uv * 1.3 + vec2(5.2 - t * 0.8, 1.3 + t)));
  float f = fbm(uv * 1.1 + q * 1.8 + vec2(t * 1.5, -t));

  vec3 col = vec3(0.03, 0.025, 0.08);
  col = mix(col, vec3(0.33, 0.13, 0.82), smoothstep(0.25, 0.85, f));
  col = mix(col, vec3(0.02, 0.62, 0.72), smoothstep(0.45, 0.9, q.x) * 0.75);
  col = mix(col, vec3(0.98, 0.32, 0.58), smoothstep(0.55, 0.95, q.y) * 0.5);
  col = mix(col, u_tint, u_tintMix * 0.4 * smoothstep(0.3, 0.9, f));

  // Conversion pulse: a soft bloom that breathes out and fades.
  col *= 0.62 + 0.55 * exp(-u_pulse * 2.2);

  col *= 0.45 + 0.55 * vignette();
  col += (hash(gl_FragCoord.xy) - 0.5) * 0.02;
  gl_FragColor = vec4(col, 1.0);
}
`;
