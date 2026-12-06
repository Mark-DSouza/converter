import { bmiCard } from "./bmi-card";
import {
  feetInchesFromText,
  formatPace,
  formatValue,
  kgToLb,
  kmToMi,
  lbToKg,
  metresToFeetInches,
  miToKm,
  paceFromText,
  pacePerKmToPerMi,
  pacePerMiToPerKm,
  type WhoCategory,
} from "./conversions";
import type { BackgroundShader } from "./background-shader";
import { requireElement } from "./dom";
import { linkMeasurementSides, singleInputSide, type MeasurementSide } from "./measurement-input";
import { paceCard } from "./pace-card";
import { startScrollScale } from "./scroll-scale";

const input = (id: string) => requireElement(document, `#${id}`, HTMLInputElement);
const same = (value: number) => value;

// The animated background, once it is running (see the end of this file). Until then, and for
// good when it can't run, pulses are dropped; the BMI category is kept for when it starts.
let background: BackgroundShader | null = null;
let bmiCategory: WhoCategory | null = null;

/** A card's value-change handler that also sends a burst along the trace for a usable value. */
const pulsing =
  (onChange: (value: number | null) => void) =>
  (value: number | null): void => {
    onChange(value);
    if (value !== null) background?.pulse();
  };

// The logo's gauge needle reads the BMI on the card's scale, and rests at the empty end
// while the card is blank.
const logoNeedle = requireElement(document, ".logo-needle", SVGRectElement);

// BMI card: fed by the Weight and Height cards' shared values. Its category tints the trace,
// and its position on the scale moves the logo's needle.
const bmi = bmiCard(requireElement(document, "#bmi-card", HTMLElement), (reading) => {
  bmiCategory = reading?.who ?? null;
  background?.setTint(bmiCategory);
  if (reading) logoNeedle.style.setProperty("--bmi-position", String(reading.position));
  else logoNeedle.style.removeProperty("--bmi-position");
});

// Weight card: shared unit kg.
linkMeasurementSides(
  singleInputSide(input("weight-kg"), same, formatValue),
  singleInputSide(input("weight-lb"), lbToKg, (kg) => formatValue(kgToLb(kg))),
  pulsing(bmi.setWeight),
);

// Height card: shared unit m.
linkMeasurementSides(
  singleInputSide(input("height-m"), same, formatValue),
  {
    inputs: [input("height-ft"), input("height-in")],
    read: ([feet, inches]) => feetInchesFromText(feet ?? "", inches ?? ""),
    show: (metres) => {
      const { feet, inches } = metresToFeetInches(metres);
      return [String(feet), formatValue(inches)];
    },
  },
  pulsing(bmi.setHeight),
);

// Distance card: shared unit km. Feeds no other card.
linkMeasurementSides(
  singleInputSide(input("distance-km"), same, formatValue),
  singleInputSide(input("distance-mi"), miToKm, (km) => formatValue(kmToMi(km))),
  pulsing(() => {}),
);

// Pace card: shared unit seconds per km. Feeds the card's own finish-time list.
const pace = paceCard(requireElement(document, "#pace-card", HTMLElement));
const paceSide = (
  prefix: string,
  toSecondsPerKm: (seconds: number) => number,
  fromSecondsPerKm: (secondsPerKm: number) => number,
): MeasurementSide => ({
  inputs: [input(`${prefix}-min`), input(`${prefix}-sec`)],
  read: ([minutes, seconds]) => {
    const pace = paceFromText(minutes ?? "", seconds ?? "");
    return pace === null ? null : toSecondsPerKm(pace);
  },
  show: (secondsPerKm) => {
    const { minutes, seconds } = formatPace(fromSecondsPerKm(secondsPerKm));
    return [minutes, seconds];
  },
});

linkMeasurementSides(
  paceSide("pace-km", same, same),
  paceSide("pace-mi", pacePerMiToPerKm, pacePerKmToPerMi),
  pulsing(pace.setPace),
);

// Scroll scale: the right-edge ruler's glow tracks the scroll.
startScrollScale(requireElement(document, "[data-scroll-scale]", HTMLElement));

// Animated background: loaded and started once the page has painted and gone idle, so it
// never delays first paint. The static frame shows until then, and for good when it can't run.
const backdrop = requireElement(document, ".backdrop", HTMLElement);
const whenIdle = (run: () => void) =>
  "requestIdleCallback" in window ? requestIdleCallback(run, { timeout: 1000 }) : setTimeout(run, 200);
requestAnimationFrame(() =>
  whenIdle(() => {
    // A failure anywhere in loading or starting it leaves the static frame, never an error.
    import("./background-shader")
      .then(({ startBackgroundShader }) => {
        background = startBackgroundShader(backdrop);
        background?.setTint(bmiCategory);
      })
      .catch(() => {});
  }),
);
