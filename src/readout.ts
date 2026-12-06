/** A field that shows a computed value: the converted side of a card, the BMI value, a Finish time. */
type Readout = HTMLInputElement | HTMLOutputElement;

/** Readouts whose value changed since the last frame, to tick on the next one. */
const dueToTick = new Set<Readout>();

/**
 * Restarts the tick on every readout due. It waits for the frame, rather than restarting in the
 * middle of a card's render: the restart makes the browser apply styles, and a half-applied
 * render would set off transitions from stale values (the BMI marker sliding in from the end).
 */
function tickDue(): void {
  for (const readout of dueToTick) readout.classList.remove("is-ticking");
  void document.body.offsetWidth; // one restart for every tick due this frame
  for (const readout of dueToTick) readout.classList.add("is-ticking");
  dueToTick.clear();
}

// A tick is over once it ends, or once its field is focused to type into. Its class goes with
// it, or the tick would replay whenever the animation came back into force, such as when that
// field loses focus again. (Not on animationcancel: a restart cancels the tick it replaces, and
// that event arrives after the new tick has started.)
document.addEventListener("animationend", (event) => {
  if (event.animationName === "readout-tick" && event.target instanceof Element) {
    event.target.classList.remove("is-ticking");
  }
});
document.addEventListener("focusin", (event) => {
  if (event.target instanceof Element) event.target.classList.remove("is-ticking");
});

/**
 * Shows a computed value. The text is in place at once, for assistive technology and tests;
 * when it changes to a new value, the readout also ticks. The tick is purely visual, and the
 * stylesheet drops it under reduced motion and on the field being typed into.
 */
export function showReadout(readout: Readout, text: string): void {
  if (readout.value === text) return;
  readout.value = text;
  if (text === "") return;
  if (dueToTick.size === 0) requestAnimationFrame(tickDue);
  dueToTick.add(readout);
}
