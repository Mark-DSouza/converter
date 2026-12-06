import { formatFinishTime, paceReport, type Race } from "./conversions";
import { requireElement } from "./dom";

export interface PaceCard {
  /** Current pace in seconds per km, or null when neither side has a usable pace. */
  setPace(secondsPerKm: number | null): void;
}

/** A Finish time's row: its readout, and the decorative bar comparing it with the others. */
interface FinishRow {
  output: HTMLOutputElement;
  barFill: HTMLElement;
}

/** The Pace card's finish-time list. It shows a prompt until a pace is known. */
export function paceCard(card: HTMLElement): PaceCard {
  const hint = requireElement(card, "[data-pace-hint]", HTMLParagraphElement);
  const result = requireElement(card, "[data-pace-result]", HTMLUListElement);
  // Look every race's row up now, so a missing one fails at startup, not on first input.
  const rows = new Map<Race, FinishRow>(
    paceReport(0).map(({ race }) => {
      const output = requireElement(card, `[data-finish="${race}"]`, HTMLOutputElement);
      const barFill = requireElement(output.parentElement!, "[data-finish-bar-fill]", HTMLElement);
      return [race, { output, barFill }];
    }),
  );

  return {
    setPace(secondsPerKm) {
      hint.hidden = secondsPerKm !== null;
      result.hidden = secondsPerKm === null;
      for (const { race, seconds, share } of secondsPerKm === null ? [] : paceReport(secondsPerKm)) {
        const { output, barFill } = rows.get(race)!;
        output.value = formatFinishTime(seconds);
        barFill.style.setProperty("--share", String(share));
      }
    },
  };
}
