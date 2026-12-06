/** Exact by definition (international avoirdupois pound, 1959). */
const KG_PER_LB = 0.45359237;

export function kgToLb(kg: number): number {
  return kg / KG_PER_LB;
}

export function lbToKg(lb: number): number {
  return lb * KG_PER_LB;
}

/** Exact by definition (international mile, 1959). */
const KM_PER_MI = 1.609344;

export function kmToMi(km: number): number {
  return km / KM_PER_MI;
}

export function miToKm(mi: number): number {
  return mi * KM_PER_MI;
}

/** A mile takes longer than a kilometre, so seconds per km scale up to seconds per mile. */
export function pacePerKmToPerMi(secondsPerKm: number): number {
  return secondsPerKm * KM_PER_MI;
}

export function pacePerMiToPerKm(secondsPerMi: number): number {
  return secondsPerMi / KM_PER_MI;
}

/** Exact by definition (international inch, 1959). */
const METRES_PER_INCH = 0.0254;
const INCHES_PER_FOOT = 12;

export interface FeetInches {
  /** Whole feet. */
  feet: number;
  /** Remaining inches, 0 ≤ inches < 12. */
  inches: number;
}

/**
 * Splits a height into whole feet and remaining inches. The split happens at
 * display precision (hundredths of an inch), so a value just under a whole
 * foot reads 6 ft 0.00 in rather than 5 ft 12.00 in.
 */
export function metresToFeetInches(metres: number): FeetInches {
  const totalInches = roundToHundredths(metres / METRES_PER_INCH);
  const feet = Math.floor(totalInches / INCHES_PER_FOOT);
  return { feet, inches: roundToHundredths(totalInches - feet * INCHES_PER_FOOT) };
}

/** Inches of 12 or more simply add up (5 ft 14 in = 6 ft 2 in). */
export function feetInchesToMetres(feet: number, inches: number): number {
  return (feet * INCHES_PER_FOOT + inches) * METRES_PER_INCH;
}

const MEASUREMENT_PATTERN = /^(\d+\.?\d*|\.\d+)$/;

/** A non-negative number typed by the user, or null if the text isn't one. */
function readNumber(text: string): number | null {
  const normalised = text.trim().replace(",", ".");
  return MEASUREMENT_PATTERN.test(normalised) ? Number(normalised) : null;
}

/**
 * Reads a value typed into a measurement field. Returns null for anything
 * that isn't a positive number (empty, zero, negative, non-numeric), which
 * the UI shows as a blank result. A comma is accepted as decimal separator.
 */
export function parseMeasurement(text: string): number | null {
  const value = readNumber(text);
  return value !== null && value > 0 ? value : null;
}

/**
 * Reads a value typed across a large-unit and a small-unit field (ft + in,
 * min + sec) as a total in the small unit. An empty field counts as absent,
 * so either field alone is enough, zero is fine in one field, and a small
 * unit past the large one simply adds up (5 ft 14 in, 8 min 75 s). A
 * malformed field, both fields empty, or a zero total give null.
 */
function twoFieldTotalFromText(largeText: string, smallText: string, smallPerLarge: number): number | null {
  const field = (text: string) => (text.trim() === "" ? 0 : readNumber(text));
  const large = field(largeText);
  const small = field(smallText);
  if (large === null || small === null) return null;
  const total = large * smallPerLarge + small;
  return total > 0 ? total : null;
}

/** Reads the feet and inches fields into metres (rules: `twoFieldTotalFromText`). */
export function feetInchesFromText(feetText: string, inchesText: string): number | null {
  const inches = twoFieldTotalFromText(feetText, inchesText, INCHES_PER_FOOT);
  return inches === null ? null : inches * METRES_PER_INCH;
}

const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;

/**
 * Reads the minutes and seconds fields of a pace into total seconds, per km
 * or per mile, whichever side was typed (rules: `twoFieldTotalFromText`).
 */
export function paceFromText(minutesText: string, secondsText: string): number | null {
  return twoFieldTotalFromText(minutesText, secondsText, SECONDS_PER_MINUTE);
}

/** A pace as shown in its minutes and seconds fields. */
export interface PaceFields {
  minutes: string;
  /** Always two digits, 00–59. */
  seconds: string;
}

/**
 * Display rule for a pace: whole seconds, the one exception to the 2 dp rule.
 * The split happens after rounding, so 4:59.6 reads 5:00, never 4:60.
 */
export function formatPace(totalSeconds: number): PaceFields {
  const rounded = roundHalfUp(totalSeconds);
  const minutes = Math.floor(rounded / SECONDS_PER_MINUTE);
  const seconds = rounded - minutes * SECONDS_PER_MINUTE;
  return { minutes: String(minutes), seconds: twoDigits(seconds) };
}

const twoDigits = (value: number) => String(value).padStart(2, "0");

/** Official race distances in km, in the order the Pace card lists them. */
const RACES = [
  ["5K", 5],
  ["10K", 10],
  ["Half marathon", 21.0975],
  ["Marathon", 42.195],
] as const;

export type Race = (typeof RACES)[number][0];

/** How long a race takes if the pace is held throughout. */
export interface FinishTime {
  race: Race;
  seconds: number;
}

/** Finish times from the full-precision pace, so 8:00 /mi gives a 24:51 5K, not 4:58 × 5. */
export function paceReport(secondsPerKm: number): FinishTime[] {
  return RACES.map(([race, km]) => ({ race, seconds: secondsPerKm * km }));
}

const LONGEST_RACE_KM = Math.max(...RACES.map(([, km]) => km));

/**
 * Each race's distance as a fraction of the marathon's, the longest: 0 to 1. At a held pace
 * this is also its Finish time against the marathon's, whatever the pace.
 */
export function raceShares(): { race: Race; share: number }[] {
  return RACES.map(([race, km]) => ({ race, share: km / LONGEST_RACE_KM }));
}

/**
 * Display rule for a finish time: whole seconds, m:ss under an hour and h:mm:ss
 * from an hour, with hours counting past 24. Rounds first, so 59:59.5 reads 1:00:00.
 */
export function formatFinishTime(totalSeconds: number): string {
  const rounded = roundHalfUp(totalSeconds);
  const hours = Math.floor(rounded / SECONDS_PER_HOUR);
  const minutes = Math.floor((rounded % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
  const seconds = twoDigits(rounded % SECONDS_PER_MINUTE);
  return hours > 0 ? `${hours}:${twoDigits(minutes)}:${seconds}` : `${minutes}:${seconds}`;
}

/**
 * Rounds half up to a whole number. 1.005 × 100 is 100.49999..., so the value
 * is trimmed to 15 significant digits to remove that binary noise first.
 */
function roundHalfUp(value: number): number {
  return Math.round(Number(value.toPrecision(15)));
}

/** Rounds half up to two decimals. */
function roundToHundredths(value: number): number {
  return roundHalfUp(value * 100) / 100;
}

/** Display rule for every value in the app except a pace: exactly two decimal places. */
export function formatValue(value: number): string {
  return roundToHundredths(value).toFixed(2);
}

/**
 * A signed difference to 2 dp with a true minus sign ("+1.50", "−1.56").
 * A real difference too small to show reads "+<0.01" / "−<0.01", never ±0.00.
 */
export function formatDifference(value: number): string {
  const sign = value < 0 ? "−" : "+";
  const magnitude = roundToHundredths(Math.abs(value));
  return magnitude === 0 && value !== 0 ? `${sign}<0.01` : `${sign}${magnitude.toFixed(2)}`;
}

/** A classification table: each category starts at its (inclusive) lower bound, ascending. */
type Classification<Category extends string> = readonly (readonly [lowerBound: number, category: Category])[];

const WHO = [
  [0, "Underweight"],
  [18.5, "Normal"],
  [25, "Overweight"],
  [30, "Obese I"],
  [35, "Obese II"],
  [40, "Obese III"],
] as const satisfies Classification<string>;

export type WhoCategory = (typeof WHO)[number][1];

/** WHO expert consultation (2004) cut-offs for Asian populations. */
const ASIAN = [
  [0, "Underweight"],
  [18.5, "Normal"],
  [23, "Overweight"],
  [25, "Obese I"],
  [30, "Obese II"],
] as const satisfies Classification<string>;

export type AsianCategory = (typeof ASIAN)[number][1];

function classify<Category extends string>(bmi: number, table: Classification<Category>): Category {
  let category = table[0]![1];
  for (const [lowerBound, name] of table) {
    if (bmi >= lowerBound) category = name;
  }
  return category;
}

/** The ends of the BMI card's scale, which the logo's gauge needle also reads. */
export const BMI_SCALE_MIN = 14;
export const BMI_SCALE_MAX = 42;

/**
 * Where a BMI sits on the 14–42 scale, from 0 (the left end) to 1 (the right end). A BMI
 * beyond either end is pinned to it. It places the BMI as displayed (2 dp), like the
 * categories, so a BMI shown as 25.00 sits exactly on the edge where Overweight starts.
 */
export function bmiScalePosition(bmi: number): number {
  const clamped = Math.min(Math.max(roundToHundredths(bmi), BMI_SCALE_MIN), BMI_SCALE_MAX);
  return (clamped - BMI_SCALE_MIN) / (BMI_SCALE_MAX - BMI_SCALE_MIN);
}

/** A category's stretch of the scale, as positions from 0 to 1. */
export interface BmiScaleBand<Category extends string> {
  category: Category;
  start: number;
  end: number;
}

function scaleBandsFor<Category extends string>(table: Classification<Category>): BmiScaleBand<Category>[] {
  return table.map(([lowerBound, category], i) => ({
    category,
    start: bmiScalePosition(lowerBound),
    end: bmiScalePosition(table[i + 1]?.[0] ?? BMI_SCALE_MAX),
  }));
}

/** The WHO and Asian categories laid along the scale; the outer bands run to its ends. */
export function bmiScaleBands(): { who: BmiScaleBand<WhoCategory>[]; asian: BmiScaleBand<AsianCategory>[] } {
  return { who: scaleBandsFor(WHO), asian: scaleBandsFor(ASIAN) };
}

/** The weight at which BMI would reach a given whole number, at the same height. */
export interface BmiTarget {
  /** Whole-number BMI. */
  bmi: number;
  weightKg: number;
  /** Target weight minus current weight: negative to lose, positive to gain. */
  differenceKg: number;
}

export interface BmiReport {
  /** Body mass index at full precision (kg/m²). */
  bmi: number;
  who: WhoCategory;
  asian: AsianCategory;
  /** Weight in kg that one BMI point represents at this height (= height²). */
  kgPerPoint: number;
  /** The next whole BMI below the current one, or null when that would be below BMI 1. */
  down: BmiTarget | null;
  /** The next whole BMI above the current one. */
  up: BmiTarget;
}

/**
 * BMI, both classifications, kg per BMI point and the next whole-BMI
 * targets. Categories and targets both use the BMI as displayed (2 dp), so a
 * value shown as 25.00 never reads Normal and targets 24 and 26.
 */
export function bmiReport({ heightM, weightKg }: { heightM: number; weightKg: number }): BmiReport {
  const kgPerPoint = heightM * heightM;
  const bmi = weightKg / kgPerPoint;
  const shown = roundToHundredths(bmi);
  const downBmi = Math.ceil(shown) - 1;
  const target = (wholeBmi: number): BmiTarget => {
    const targetKg = wholeBmi * kgPerPoint;
    return { bmi: wholeBmi, weightKg: targetKg, differenceKg: targetKg - weightKg };
  };
  return {
    bmi,
    who: classify(shown, WHO),
    asian: classify(shown, ASIAN),
    kgPerPoint,
    // Strictly below / above the displayed BMI: 24.00 targets 23 and 25.
    down: downBmi >= 1 ? target(downBmi) : null,
    up: target(Math.floor(shown) + 1),
  };
}
