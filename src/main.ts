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
} from "./conversions";
import { requireElement } from "./dom";
import { linkMeasurementSides, singleInputSide, type MeasurementSide } from "./measurement-input";
import { paceCard } from "./pace-card";

const input = (id: string) => requireElement(document, `#${id}`, HTMLInputElement);
const same = (value: number) => value;

// BMI card: fed by the Weight and Height cards' shared values.
const bmi = bmiCard(requireElement(document, "#bmi-card", HTMLElement));

// Weight card: shared unit kg.
linkMeasurementSides(
  singleInputSide(input("weight-kg"), same, formatValue),
  singleInputSide(input("weight-lb"), lbToKg, (kg) => formatValue(kgToLb(kg))),
  bmi.setWeight,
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
  bmi.setHeight,
);

// Distance card: shared unit km. Feeds no other card.
linkMeasurementSides(
  singleInputSide(input("distance-km"), same, formatValue),
  singleInputSide(input("distance-mi"), miToKm, (km) => formatValue(kmToMi(km))),
  () => {},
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
  pace.setPace,
);

// Animated background: loaded and started once the page has painted and gone idle, so it
// never delays first paint. The static frame shows until then, and for good when it can't run.
const backdrop = requireElement(document, ".backdrop", HTMLElement);
const whenIdle = (run: () => void) =>
  "requestIdleCallback" in window ? requestIdleCallback(run, { timeout: 1000 }) : setTimeout(run, 200);
requestAnimationFrame(() =>
  whenIdle(() => {
    // A failure anywhere in loading or starting it leaves the static frame, never an error.
    import("./background-shader")
      .then(({ startBackgroundShader }) => startBackgroundShader(backdrop))
      .catch(() => {});
  }),
);
