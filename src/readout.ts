/** A field that shows a computed value: the converted side of a card, the BMI value, a Finish time. */
type Readout = HTMLInputElement | HTMLOutputElement;

/** Readouts whose value changed since the last frame, to tick on the next one. */
const due = new Set<Readout>();

/**
 * Restarts the tick on every readout due. It waits for the frame, rather than restarting in the
 * middle of a card's render: the restart makes the browser apply styles, and a half-applied
 * render would set off transitions from stale values (the BMI marker sliding in from the end).
 */
function tickDue(): void {
  for (const readout of due) readout.classList.remove("is-ticking");
  void document.body.offsetWidth; // one restart for every tick due this frame
  for (const readout of due) readout.classList.add("is-ticking");
  due.clear();
}

/**
 * Shows a computed value. The text is in place at once, for assistive technology and tests;
 * when it changes to a new value, the readout also ticks. The tick is purely visual, and the
 * stylesheet drops it under reduced motion and on the field being typed into.
 */
export function showReadout(readout: Readout, text: string): void {
  if (readout.value === text) return;
  readout.value = text;
  if (text === "") return;
  if (due.size === 0) requestAnimationFrame(tickDue);
  due.add(readout);
}
