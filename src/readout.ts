/** A field that shows a computed value: the converted side of a card, the BMI value, a Finish time. */
type Readout = HTMLInputElement | HTMLOutputElement;

/**
 * Shows a computed value. The text is in place at once, for assistive technology and tests;
 * when it changes to a new value, the readout also ticks. The tick is purely visual, and the
 * stylesheet drops it under reduced motion and on the field being typed into.
 */
export function showReadout(readout: Readout, text: string): void {
  if (readout.value === text) return;
  readout.value = text;
  if (text === "") return;
  readout.classList.remove("is-ticking");
  void readout.offsetWidth; // restart the tick if one is still running
  readout.classList.add("is-ticking");
}
