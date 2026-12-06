import type { Page } from "@playwright/test";

/**
 * Stops the page's animation clock, so a CSS transition or animation that starts stays at its
 * first frame however slowly the test reads it (software WebGL keeps the main thread busy).
 * Returns a function that starts the clock again.
 */
export async function freezeAnimations(page: Page): Promise<() => Promise<void>> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Animation.enable");
  await cdp.send("Animation.setPlaybackRate", { playbackRate: 0 });
  return async () => {
    await cdp.send("Animation.setPlaybackRate", { playbackRate: 1 });
  };
}

/**
 * Waits until the page has drawn two more frames: enough for work the page queues for its next
 * frame on an event (the scroll scale following a scroll, a readout's tick) to have run.
 */
export async function afterFrames(page: Page): Promise<void> {
  await page.evaluate(() => new Promise(requestAnimationFrame));
  await page.evaluate(() => new Promise(requestAnimationFrame));
}
