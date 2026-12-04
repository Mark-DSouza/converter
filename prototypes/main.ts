import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/600.css";
import "./base.css";
import "./instrument.css";
import "./blueprint.css";
import "./aurora.css";

import {
  bmiReport,
  feetInchesFromText,
  formatDifference,
  formatValue,
  kgToLb,
  lbToKg,
  metresToFeetInches,
  type BmiReport,
  type WhoCategory,
} from "../src/conversions";
import { requireElement } from "../src/dom";
import { linkMeasurementSides, singleInputSide } from "../src/measurement-input";
import { startBackground, type Background } from "./background";
import { AURORA, BLUEPRINT, INSTRUMENT } from "./shaders";

// --- Direction -------------------------------------------------------------

const DIRECTIONS = { instrument: INSTRUMENT, blueprint: BLUEPRINT, aurora: AURORA } as const;
type Theme = keyof typeof DIRECTIONS;
const THEMES = Object.keys(DIRECTIONS) as Theme[];
const isTheme = (d: string | null): d is Theme => d !== null && d in DIRECTIONS;

/** `#blueprint` (works inside an artifact) or `?d=blueprint` (dev server); instrument by default. */
const requestedTheme = (): Theme => {
  const fromHash = location.hash.slice(1);
  const fromQuery = new URLSearchParams(location.search).get("d");
  return isTheme(fromHash) ? fromHash : isTheme(fromQuery) ? fromQuery : "instrument";
};

let background: Background = { pulse() {}, setTint() {}, setChannel() {}, stop() {} };
let current: Theme | null = null;

/** Switches direction in place: restyles the page and restarts the background with that direction's shader. */
function applyTheme(theme: Theme) {
  if (theme === current) return;
  current = theme;
  document.documentElement.dataset.d = theme;
  for (const link of document.querySelectorAll<HTMLAnchorElement>(".switcher a")) {
    if (link.dataset.d === theme) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  // A fresh canvas gives the new shader a fresh WebGL context.
  background.stop();
  const old = requireElement(document, "#bg", HTMLCanvasElement);
  const canvas = old.cloneNode() as HTMLCanvasElement;
  old.replaceWith(canvas);
  background = startBackground(canvas, DIRECTIONS[theme]);
  updateBmi();
  onLayoutFrame();
}

// --- Layout-driven effects (Instrument) -------------------------------------

const instrumentMasthead = requireElement(document, '.masthead[data-only="instrument"]', HTMLElement);
const firstCard = requireElement(document, ".card", HTMLElement);
const sideRuler = requireElement(document, ".side-ruler", HTMLElement);

/** Spacing between detents on the scroll scale: the 40px mid grooves, which stay fixed. */
const GROOVE_PX = 40;
/** The glow travels between these fractions of the screen height as the page scrolls top to bottom. */
const TRACK_START = 0.04;
const TRACK_END = 0.96;
const THUMB_FRACTION = 0.16;
let lastGroove: number | null = null;
let lastBuzz = 0;

/** One detent: flare the glow and, where the browser allows it, a tiny buzz. */
function detent() {
  sideRuler.classList.remove("click");
  void sideRuler.offsetWidth; // restart the CSS animation
  sideRuler.classList.add("click");
  // Browsers only allow vibration after the visitor has tapped or clicked the page (a
  // scroll doesn't count), so skip it until then rather than making refused calls.
  const activated = navigator.userActivation?.hasBeenActive ?? true;
  const now = performance.now();
  // Fast flings cross many grooves per frame; cap the buzz rate so it stays a tick, not a drone.
  if (activated && now - lastBuzz > 35 && "vibrate" in navigator) {
    try {
      navigator.vibrate(4);
    } catch {
      // Blocked in this frame: the flare still shows.
    }
    lastBuzz = now;
  }
}

/** Measures the page and updates the shader's channel and the scroll scale. Runs once per frame at most. */
function onLayoutFrame() {
  // The trace starts in the gap between the logo and the first module, on any screen height,
  // and then stays put on screen so the modules scroll over it. Measuring in page coordinates
  // (rect + scrollY) gives the gap's position at the top of the page, whatever the scroll.
  const top = instrumentMasthead.getBoundingClientRect().bottom + scrollY;
  const bottom = firstCard.getBoundingClientRect().top + scrollY;
  background.setChannel((top + bottom) / 2, Math.max(0, (bottom - top) / 2));

  // The glow shows where you are on the page: near the top of the scale at the top of
  // the page, near the bottom at the end. Its centre crossing a fixed groove is a detent.
  const scrollable = document.documentElement.scrollHeight - innerHeight;
  const progress = scrollable > 0 ? Math.min(1, Math.max(0, scrollY / scrollable)) : 0;
  const thumb = innerHeight * THUMB_FRACTION;
  const start = innerHeight * TRACK_START;
  const travel = innerHeight * (TRACK_END - TRACK_START) - thumb;
  const thumbY = start + progress * travel;
  sideRuler.style.setProperty("--thumb-h", `${thumb}px`);
  sideRuler.style.setProperty("--thumb-y", `${thumbY}px`);
  const groove = Math.floor((thumbY + thumb / 2) / GROOVE_PX);
  if (lastGroove !== null && groove !== lastGroove && current === "instrument") detent();
  lastGroove = groove;
}

let layoutQueued = false;
const queueLayout = () => {
  if (layoutQueued) return;
  layoutQueued = true;
  requestAnimationFrame(() => {
    layoutQueued = false;
    onLayoutFrame();
  });
};
addEventListener("scroll", queueLayout, { passive: true });
addEventListener("resize", queueLayout);

addEventListener("hashchange", () => applyTheme(requestedTheme()));
addEventListener("keydown", (event) => {
  if (event.target instanceof HTMLInputElement) return;
  const theme = THEMES[Number(event.key) - 1];
  if (theme) location.hash = theme;
});

/** Pulses the background (and a CSS hook for LEDs etc.) on user-made conversions only. */
let booting = true;
const pulse = () => {
  if (booting) return;
  background.pulse();
  const root = document.documentElement;
  root.classList.remove("pulse");
  void root.offsetWidth; // restart the CSS animation
  root.classList.add("pulse");
};

// --- BMI card with scale ---------------------------------------------------

// Mirrors the tables in src/conversions.ts (not exported there).
const WHO: readonly (readonly [number, string])[] = [
  [0, "Underweight"], [18.5, "Normal"], [25, "Overweight"], [30, "Obese I"], [35, "Obese II"], [40, "Obese III"],
];
const ASIAN: readonly (readonly [number, string])[] = [
  [0, "Underweight"], [18.5, "Normal"], [23, "Overweight"], [25, "Obese I"], [30, "Obese II"],
];
const SCALE_MIN = 14;
const SCALE_MAX = 42;
const toPercent = (bmi: number) =>
  ((Math.min(Math.max(bmi, SCALE_MIN), SCALE_MAX) - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)) * 100;

const TINTS: Record<WhoCategory, readonly [number, number, number]> = {
  Underweight: [0.35, 0.69, 1.0],
  Normal: [0.24, 0.86, 0.59],
  Overweight: [1.0, 0.76, 0.27],
  "Obese I": [1.0, 0.48, 0.27],
  "Obese II": [1.0, 0.3, 0.3],
  "Obese III": [0.84, 0.23, 0.48],
};

const SHORT: Record<string, string> = {
  Underweight: "Under", Normal: "Normal", Overweight: "Over", "Obese I": "Ob I", "Obese II": "Ob II", "Obese III": "Ob III",
};

const card = requireElement(document, "#bmi-card", HTMLElement);
const el = (selector: string) => requireElement(card, selector, HTMLElement);
const hint = el("[data-bmi-hint]");
const result = el("[data-bmi-result]");
const value = el("[data-bmi-value]");
const who = el("[data-bmi-who]");
const asian = el("[data-bmi-asian]");
const perPoint = el("[data-bmi-per-point]");
const down = el("[data-bmi-down]");
const up = el("[data-bmi-up]");
const marker = el("[data-scale-marker]");
const callout = el("[data-scale-callout]");

function buildRow(row: HTMLElement, table: readonly (readonly [number, string])[]) {
  table.forEach(([lower, name], i) => {
    const upper = table[i + 1]?.[0] ?? SCALE_MAX;
    const left = toPercent(lower);
    const band = document.createElement("span");
    band.className = "band";
    band.dataset.cat = name;
    band.style.left = `${left}%`;
    band.style.width = `${toPercent(upper) - left}%`;
    band.textContent = SHORT[name] ?? name;
    row.append(band);
  });
}
buildRow(el('[data-row="who"]'), WHO);
buildRow(el('[data-row="asian"]'), ASIAN);

const ticks = el("[data-scale-ticks]");
for (let bmi = 15; bmi <= 40; bmi++) {
  const tick = document.createElement("span");
  tick.className = bmi % 5 === 0 ? "tick tick--major" : "tick";
  tick.style.left = `${toPercent(bmi)}%`;
  if (bmi % 5 === 0) tick.dataset.label = String(bmi);
  ticks.append(tick);
}

const kgLb = (kg: number) => `${formatValue(kg)} kg / ${formatValue(kgToLb(kg))} lb`;

function renderBmi(report: BmiReport | null) {
  hint.hidden = report !== null;
  result.hidden = report === null;
  background.setTint(report ? TINTS[report.who] : null);
  // The logo's gauge needle sweeps 270° across the same scale as the BMI card.
  const needle = report ? -135 + (toPercent(report.bmi) / 100) * 270 : -135;
  document.documentElement.style.setProperty("--needle", `${needle.toFixed(1)}deg`);
  if (!report) return;
  const shown = formatValue(report.bmi);
  value.textContent = shown;
  who.textContent = report.who;
  asian.textContent = report.asian;
  card.dataset.who = report.who;
  marker.style.left = `${toPercent(report.bmi)}%`;
  callout.style.left = `${toPercent(report.bmi)}%`;
  callout.textContent = shown;
  for (const band of card.querySelectorAll<HTMLElement>('[data-row="who"] .band')) {
    band.classList.toggle("is-active", band.dataset.cat === report.who);
  }
  for (const band of card.querySelectorAll<HTMLElement>('[data-row="asian"] .band')) {
    band.classList.toggle("is-active", band.dataset.cat === report.asian);
  }
  perPoint.textContent = `1 BMI point = ${kgLb(report.kgPerPoint)} at your height`;
  down.hidden = !report.down;
  down.textContent = report.down
    ? `↓ BMI ${formatValue(report.down.bmi)} at ${kgLb(report.down.weightKg)} (${formatDifference(report.down.differenceKg)} kg)`
    : "";
  up.textContent = `↑ BMI ${formatValue(report.up.bmi)} at ${kgLb(report.up.weightKg)} (${formatDifference(report.up.differenceKg)} kg)`;
}

let weightKg: number | null = null;
let heightM: number | null = null;
function updateBmi() {
  renderBmi(weightKg === null || heightM === null ? null : bmiReport({ weightKg, heightM }));
}

// --- Converter cards (real logic from src/) -------------------------------

const input = (id: string) => requireElement(document, `#${id}`, HTMLInputElement);
const same = (n: number) => n;

linkMeasurementSides(
  singleInputSide(input("weight-kg"), same, formatValue),
  singleInputSide(input("weight-lb"), lbToKg, (kg) => formatValue(kgToLb(kg))),
  (kg) => {
    weightKg = kg;
    if (kg !== null) pulse();
    updateBmi();
  },
);

linkMeasurementSides(
  singleInputSide(input("height-m"), same, formatValue),
  {
    inputs: [input("height-ft"), input("height-in")],
    read: ([ft, inches]) => feetInchesFromText(ft ?? "", inches ?? ""),
    show: (m) => {
      const { feet, inches } = metresToFeetInches(m);
      return [String(feet), formatValue(inches)];
    },
  },
  (m) => {
    heightM = m;
    if (m !== null) pulse();
    updateBmi();
  },
);

applyTheme(requestedTheme());

// Seed the demo values (72 kg, 1.73 m) through the real input path.
for (const id of ["weight-kg", "height-m"]) input(id).dispatchEvent(new Event("input"));
booting = false;
