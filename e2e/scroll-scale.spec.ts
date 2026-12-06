import { expect, test, type Page } from "@playwright/test";
import { freezeAnimations } from "./animation-clock";

// The scroll scale is decorative, with no role or name, so it is found by its hooks.
const ruler = (page: Page) => page.locator("[data-scroll-scale]");
const glow = (page: Page) => page.locator("[data-scroll-glow]");

// Every vibration the page asks for, recorded in place of the real one. The browser's gate on
// it is stood in for too: as in browsers, a tap or click interacts with the page and a scroll
// doesn't. (The real flag can't be used: page.evaluate runs as a user gesture, so every scroll
// a test makes would count.)
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    let tapped = false;
    addEventListener("pointerdown", () => (tapped = true), { capture: true });
    Object.defineProperty(Navigator.prototype, "userActivation", {
      configurable: true,
      get: () => ({ hasBeenActive: tapped, isActive: tapped }),
    });
    const asked: (number | number[])[] = [];
    Object.defineProperty(window, "vibrations", { value: asked });
    Object.defineProperty(Navigator.prototype, "vibrate", {
      configurable: true,
      value: (pattern: number | number[]) => {
        asked.push(pattern);
        return true;
      },
    });
  });
  await page.goto("./");
});

const vibrations = (page: Page) => page.evaluate(() => (window as unknown as { vibrations: unknown[] }).vibrations);

/** Scrolls the page to a position in px, and waits for the scale to follow. */
async function scrollPageTo(page: Page, y: number | "end"): Promise<void> {
  await page.evaluate((y) => {
    window.scrollTo(0, y === "end" ? document.documentElement.scrollHeight : y);
  }, y);
  // The scale updates on the frame after the scroll event.
  await page.evaluate(() => new Promise(requestAnimationFrame));
  await page.evaluate(() => new Promise(requestAnimationFrame));
}

/** The glow's top and bottom edges, as fractions of the screen height. */
async function glowSpan(page: Page): Promise<{ top: number; bottom: number }> {
  const box = (await glow(page).boundingBox())!;
  const height = page.viewportSize()!.height;
  return { top: box.y / height, bottom: (box.y + box.height) / height };
}

/** Names of the CSS animations running on the glow. */
const glowAnimations = (page: Page) =>
  glow(page).evaluate((el) => el.getAnimations().map((animation) => (animation as CSSAnimation).animationName));

/**
 * A tap that interacts with the page without scrolling it: on the logo, at the top. (Filling an
 * input would also count, but it scrolls the input into view.)
 */
const tapThePage = (page: Page) => page.getByRole("heading", { name: "Converter" }).click();

test("the glow travels from near the top of the ruler to near the bottom as the page scrolls", async ({ page }) => {
  const atTop = await glowSpan(page);
  expect(atTop.top).toBeGreaterThan(0);
  expect(atTop.top).toBeLessThan(0.1);

  const scrollable = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  await scrollPageTo(page, scrollable / 2);
  const halfway = await glowSpan(page);
  expect(halfway.top).toBeGreaterThan(atTop.top);

  await scrollPageTo(page, "end");
  const atEnd = await glowSpan(page);
  expect(atEnd.top).toBeGreaterThan(halfway.top);
  expect(atEnd.bottom).toBeGreaterThan(0.9);
  expect(atEnd.bottom).toBeLessThan(1);
});

test("the ruler is absent from the accessibility tree and lets taps through", async ({ page }) => {
  await expect(ruler(page)).toHaveAttribute("aria-hidden", "true");
  // Whatever sits under the glow, it is never the ruler or anything in it.
  const box = (await glow(page).boundingBox())!;
  const hit = await page.evaluate(
    ([x, y]) => document.elementFromPoint(x!, y!)?.closest("[data-scroll-scale]") ?? null,
    [box.x + box.width / 2, box.y + box.height / 2],
  );
  expect(hit).toBeNull();
});

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("crossing a groove flares the glow, and asks for a vibration once the page has been tapped", async ({ page }) => {
    await freezeAnimations(page);
    // A scroll alone isn't an interaction: the glow flares, but no vibration is asked for.
    await scrollPageTo(page, "end");
    expect(await glowAnimations(page)).toEqual(["scroll-scale-flare"]);
    expect(await vibrations(page)).toEqual([]);

    await scrollPageTo(page, 0);
    await tapThePage(page);
    await scrollPageTo(page, "end");
    expect(await glowAnimations(page)).toEqual(["scroll-scale-flare"]);
    expect(await vibrations(page)).toEqual([4]);
  });

  test("the glow doesn't flare while the scroll stays inside a groove", async ({ page }) => {
    await tapThePage(page);
    await freezeAnimations(page);
    await scrollPageTo(page, 1);
    expect(await glowAnimations(page)).toEqual([]);
    expect(await vibrations(page)).toEqual([]);
  });
});

test.describe("under reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the glow still follows the scroll, but never flares or vibrates", async ({ page }) => {
    await tapThePage(page);
    await freezeAnimations(page);
    const atTop = await glowSpan(page);
    await scrollPageTo(page, "end");
    expect((await glowSpan(page)).top).toBeGreaterThan(atTop.top);
    expect(await glowAnimations(page)).toEqual([]);
    expect(await vibrations(page)).toEqual([]);
  });
});
