import { formatFinishTime, paceReport, type Race } from "./conversions";
import { requireElement } from "./dom";

export interface PaceCard {
  /** Current pace in seconds per km, or null when neither side has a usable pace. */
  setPace(secondsPerKm: number | null): void;
}

/** The Pace card's finish-time list. It shows a prompt until a pace is known. */
export function paceCard(card: HTMLElement): PaceCard {
  const hint = requireElement(card, "[data-pace-hint]", HTMLParagraphElement);
  const result = requireElement(card, "[data-pace-result]", HTMLUListElement);
  const finishOutput = (race: Race) => requireElement(card, `[data-finish="${race}"]`, HTMLOutputElement);

  return {
    setPace(secondsPerKm) {
      hint.hidden = secondsPerKm !== null;
      result.hidden = secondsPerKm === null;
      for (const { race, seconds } of secondsPerKm === null ? [] : paceReport(secondsPerKm)) {
        finishOutput(race).value = formatFinishTime(seconds);
      }
    },
  };
}
