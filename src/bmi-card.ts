import {
  BMI_SCALE_MAX,
  BMI_SCALE_MIN,
  bmiReport,
  bmiScaleBands,
  bmiScalePosition,
  formatDifference,
  formatValue,
  kgToLb,
  type AsianCategory,
  type BmiScaleBand,
  type BmiTarget,
  type WhoCategory,
} from "./conversions";
import { requireElement } from "./dom";
import { showReadout } from "./readout";

export interface BmiCard {
  /** Current weight in kg, or null when the Weight card has no usable value. */
  setWeight(kg: number | null): void;
  /** Current height in m, or null when the Height card has no usable value. */
  setHeight(metres: number | null): void;
}

/** What the rest of the page hears of the BMI shown: its WHO category and scale position. */
export interface BmiReading {
  who: WhoCategory;
  /** Where the BMI sits on the 14–42 scale, from 0 to 1 (see bmiScalePosition). */
  position: number;
}

type Direction = "down" | "up";
const ARROWS: Record<Direction, string> = { down: "↓", up: "↑" };

/** A run of text that never wraps across lines (e.g. "70.44 kg / 155.29 lb"). */
function unbroken(text: string): HTMLSpanElement {
  const span = document.createElement("span");
  span.className = "nowrap";
  span.textContent = text;
  return span;
}

/** The arrow is decorative: the output's label already says down or up. */
function arrow(direction: Direction): HTMLSpanElement {
  const span = document.createElement("span");
  span.setAttribute("aria-hidden", "true");
  span.textContent = ARROWS[direction];
  return span;
}

const kgAndLb = (kg: number) => unbroken(`${formatValue(kg)} kg / ${formatValue(kgToLb(kg))} lb`);

/** "1 BMI point = 3.06 kg / 6.75 lb at your height" */
function perPointLine(kgPerPoint: number): (Node | string)[] {
  return ["1 BMI point = ", kgAndLb(kgPerPoint), " at your height"];
}

/** "↓ BMI 23.00 at 70.44 kg / 155.29 lb (−1.56 kg)" */
function targetLine(direction: Direction, target: BmiTarget): (Node | string)[] {
  return [
    arrow(direction),
    ` BMI ${formatValue(target.bmi)} at `,
    kgAndLb(target.weightKg),
    " ",
    unbroken(`(${formatDifference(target.differenceKg)} kg)`),
  ];
}

/** Short band labels. A band too narrow for its label shows none (see styles.css). */
type BandCategory = WhoCategory | AsianCategory;

const BAND_LABELS: Record<BandCategory, string> = {
  Underweight: "Under",
  Normal: "Normal",
  Overweight: "Over",
  "Obese I": "Ob I",
  "Obese II": "Ob II",
  "Obese III": "Ob III",
};

/** Lays a classification's bands along a scale row, and returns them by category. */
function drawBands<Category extends BandCategory>(
  row: HTMLElement,
  bands: readonly BmiScaleBand<Category>[],
): Map<Category, HTMLElement> {
  const drawn = new Map<Category, HTMLElement>();
  for (const { category, start, end } of bands) {
    const band = document.createElement("span");
    band.className = "bmi-scale-band";
    band.style.left = `${start * 100}%`;
    band.style.width = `${(end - start) * 100}%`;
    const label = document.createElement("span");
    label.className = "bmi-scale-band-label";
    label.textContent = BAND_LABELS[category];
    // The stylesheet hides a label whole, by its length, when its band is too narrow for it.
    label.dataset.chars = String(label.textContent.length);
    band.append(label);
    row.append(band);
    drawn.set(category, band);
  }
  return drawn;
}

/** A tick at every whole BMI inside the scale's ends, numbered every 5. */
function drawRuler(ruler: HTMLElement): void {
  for (let bmi = BMI_SCALE_MIN + 1; bmi < BMI_SCALE_MAX; bmi++) {
    const tick = document.createElement("span");
    tick.className = bmi % 5 === 0 ? "bmi-scale-tick bmi-scale-tick--major" : "bmi-scale-tick";
    tick.style.left = `${bmiScalePosition(bmi) * 100}%`;
    if (bmi % 5 === 0) tick.dataset.label = String(bmi);
    ruler.append(tick);
  }
}

/** Lights the one band showing the current category. */
function lightCurrentBand<Category extends BandCategory>(bands: Map<Category, HTMLElement>, category: Category): void {
  for (const [name, band] of bands) band.classList.toggle("is-current", name === category);
}

/**
 * The output-only BMI card. It shows a prompt until both weight and height are known, then
 * the BMI, its categories and a decorative scale. `onReading` hears the BMI shown after
 * every change, or null while the card is blank.
 */
export function bmiCard(card: HTMLElement, onReading: (reading: BmiReading | null) => void): BmiCard {
  const hint = requireElement(card, "[data-bmi-hint]", HTMLParagraphElement);
  const result = requireElement(card, "[data-bmi-result]", HTMLDivElement);
  const value = requireElement(card, "[data-bmi-value]", HTMLOutputElement);
  const who = requireElement(card, "[data-bmi-who]", HTMLOutputElement);
  const asian = requireElement(card, "[data-bmi-asian]", HTMLOutputElement);
  const perPoint = requireElement(card, "[data-bmi-per-point]", HTMLOutputElement);
  const down = requireElement(card, "[data-bmi-down]", HTMLOutputElement);
  const up = requireElement(card, "[data-bmi-up]", HTMLOutputElement);
  const scale = requireElement(card, "[data-bmi-scale]", HTMLDivElement);

  const bands = bmiScaleBands();
  const whoBands = drawBands(requireElement(scale, '[data-bmi-scale-row="who"]', HTMLDivElement), bands.who);
  const asianBands = drawBands(requireElement(scale, '[data-bmi-scale-row="asian"]', HTMLDivElement), bands.asian);
  drawRuler(requireElement(scale, "[data-bmi-scale-ruler]", HTMLDivElement));

  let weightKg: number | null = null;
  let heightM: number | null = null;

  const render = () => {
    const report = heightM === null || weightKg === null ? null : bmiReport({ heightM, weightKg });
    hint.hidden = report !== null;
    result.hidden = report === null;
    showReadout(value, report ? formatValue(report.bmi) : "");
    who.value = report?.who ?? "";
    asian.value = report?.asian ?? "";
    perPoint.replaceChildren(...(report ? perPointLine(report.kgPerPoint) : []));
    down.replaceChildren(...(report?.down ? targetLine("down", report.down) : []));
    down.hidden = !report?.down;
    up.replaceChildren(...(report ? targetLine("up", report.up) : []));
    if (!report) {
      onReading(null);
      return;
    }
    const position = bmiScalePosition(report.bmi);
    scale.style.setProperty("--bmi-position", String(position));
    lightCurrentBand(whoBands, report.who);
    lightCurrentBand(asianBands, report.asian);
    onReading({ who: report.who, position });
  };

  return {
    setWeight(kg) {
      weightKg = kg;
      render();
    },
    setHeight(metres) {
      heightM = metres;
      render();
    },
  };
}
