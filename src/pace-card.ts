import { formatFinishTime, paceReport, raceShares, type Race } from "./conversions";
import { requireElement } from "./dom";
import { showReadout } from "./readout";

export interface PaceCard {
  /** Current pace in seconds per km, or null when neither side has a usable pace. */
  setPace(secondsPerKm: number | null): void;
}

/**
 * The Pace card's finish-time list. It shows a prompt until a pace is known. Each row's
 * decorative bar is as long as its race against the marathon, the same at any pace, so the
 * bars are sized once here.
 */
export function paceCard(card: HTMLElement): PaceCard {
  const hint = requireElement(card, "[data-pace-hint]", HTMLParagraphElement);
  const result = requireElement(card, "[data-pace-result]", HTMLUListElement);
  // Look every race's elements up now, so a missing one fails at startup, not on first input.
  const outputs = new Map<Race, HTMLOutputElement>(
    raceShares().map(({ race, share }) => {
      const barFill = requireElement(card, `[data-finish-bar-fill="${race}"]`, HTMLElement);
      barFill.style.setProperty("--share", String(share));
      return [race, requireElement(card, `[data-finish="${race}"]`, HTMLOutputElement)];
    }),
  );

  return {
    setPace(secondsPerKm) {
      hint.hidden = secondsPerKm !== null;
      result.hidden = secondsPerKm === null;
      for (const { race, seconds } of secondsPerKm === null ? [] : paceReport(secondsPerKm)) {
        showReadout(outputs.get(race)!, formatFinishTime(seconds));
      }
    },
  };
}
