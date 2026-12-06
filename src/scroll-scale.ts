// The groove spacing and the glow's place and size at the top of the page are also in styles.css
// (.side-ruler's 40px mid ticks, --glow-y and --glow-h): change them together.

/** Spacing of the ruler's mid grooves, which stay fixed on screen. The glow crossing one is a detent. */
const GROOVE_PX = 40;
/** The glow travels between these fractions of the screen height as the page scrolls top to bottom. */
const TRACK_START = 0.04;
const TRACK_END = 0.96;
/** The glow's height, as a fraction of the screen height. */
const GLOW_FRACTION = 0.16;

export interface ScrollGlow {
  /** The glow's top edge, in px down the screen. */
  top: number;
  height: number;
  /** The groove the glow's centre is in, counted down the screen from 0. */
  groove: number;
}

/** Where the scroll scale's glow sits for a scroll position: near the top of the ruler at the top of the page, near the bottom at the end. */
export function scrollScaleGlow({
  scrollY,
  scrollHeight,
  viewportHeight,
}: {
  scrollY: number;
  scrollHeight: number;
  viewportHeight: number;
}): ScrollGlow {
  const scrollable = scrollHeight - viewportHeight;
  const progress = scrollable > 0 ? Math.min(1, Math.max(0, scrollY / scrollable)) : 0;
  const height = viewportHeight * GLOW_FRACTION;
  const start = viewportHeight * TRACK_START;
  const travel = viewportHeight * (TRACK_END - TRACK_START) - height;
  const top = start + progress * travel;
  return { top, height, groove: Math.floor((top + height / 2) / GROOVE_PX) };
}

/** Fast flings cross many grooves a second; vibrations closer together than this are dropped, so it stays a tick, not a drone. */
const MIN_VIBRATION_GAP_MS = 35;
/** One detent's vibration: a tick, not a buzz. */
const VIBRATION_MS = 4;

/**
 * Makes the right-edge ruler scroll feedback: its glow tracks the scroll, and each groove the
 * glow crosses flares it and asks for a short vibration. Under reduced motion the glow still
 * tracks but never flares or vibrates. It never touches values, focus or input.
 */
export function startScrollScale(ruler: HTMLElement): void {
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let lastGroove: number | null = null;
  let lastVibration = -Infinity;

  const detent = () => {
    ruler.classList.remove("is-flaring");
    void ruler.offsetWidth; // restart the flare
    ruler.classList.add("is-flaring");
    // Browsers only allow vibration after the visitor has tapped or clicked the page (a scroll
    // doesn't count), so it isn't asked for until then. iOS has no vibration at all.
    const interacted = navigator.userActivation?.hasBeenActive ?? true;
    const now = performance.now();
    if (!interacted || !("vibrate" in navigator) || now - lastVibration < MIN_VIBRATION_GAP_MS) return;
    lastVibration = now;
    navigator.vibrate(VIBRATION_MS);
  };

  const update = () => {
    const glow = scrollScaleGlow({
      scrollY,
      scrollHeight: document.documentElement.scrollHeight,
      viewportHeight: innerHeight,
    });
    ruler.style.setProperty("--glow-y", `${glow.top}px`);
    ruler.style.setProperty("--glow-h", `${glow.height}px`);
    if (lastGroove !== null && glow.groove !== lastGroove && !reducedMotion.matches) detent();
    lastGroove = glow.groove;
  };

  // At most one update a frame, however many scroll events arrive.
  let queued = false;
  const queueUpdate = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      update();
    });
  };
  addEventListener("scroll", queueUpdate, { passive: true });
  addEventListener("resize", queueUpdate);
  update();
}
