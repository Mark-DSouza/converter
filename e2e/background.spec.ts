import { expect, test, type Browser, type Page } from "@playwright/test";

// The backdrop is aria-hidden, so it has no role or name to find it by.
const backdrop = (page: Page) => page.getByTestId("backdrop");

/** Two shots of the background a moment apart, compared byte for byte. */
async function backgroundMoves(page: Page): Promise<boolean> {
  const before = await backdrop(page).screenshot();
  await page.waitForTimeout(250);
  const after = await backdrop(page).screenshot();
  return !before.equals(after);
}

/** Makes the page's browser act as if it had no WebGL. */
const withoutWebGL = (page: Page) =>
  page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, id: string, ...rest: unknown[]) {
      return id.includes("webgl") ? null : getContext.call(this, id, ...(rest as []));
    } as typeof getContext;
  });

/** Long enough for the shader to have started if it is going to: it waits for idle after first paint. */
const pastShaderStart = (page: Page) => page.waitForTimeout(1500);

for (const reducedMotion of ["reduce", "no-preference"] as const) {
  test.describe(`with reduced motion: ${reducedMotion}`, () => {
    test.use({ reducedMotion });

    test.beforeEach(async ({ page }) => {
      await page.goto("./");
    });

    test("the background covers the screen", async ({ page }) => {
      await expect(backdrop(page)).toBeAttached();
      const box = await backdrop(page).boundingBox();
      const viewport = page.viewportSize()!;
      expect(box).toMatchObject({ x: 0, y: 0, width: viewport.width, height: viewport.height });
    });

    test("the background and other decoration are hidden from assistive technology", async ({ page }) => {
      await pastShaderStart(page);
      // Only the masthead and the cards reach the accessibility tree.
      const tree = await page.locator("body").ariaSnapshot();
      const topLevel = tree.split("\n").filter((line) => line.startsWith("- ")).map((line) => line.split(/[ :]/)[1]);
      expect(topLevel).toEqual(["banner", "main"]);
    });

    test("the background never takes taps meant for an input", async ({ page }) => {
      await pastShaderStart(page);
      const kg = page.getByRole("region", { name: "Weight" }).getByLabel("Kilograms");
      await kg.click();
      await expect(kg).toBeFocused();
      await expect(backdrop(page)).toHaveCSS("pointer-events", "none");
    });
  });
}

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("the background animates", async ({ page }) => {
    await page.goto("./");
    // Polled, so a slow start on a busy machine doesn't fail it.
    await expect.poll(() => backgroundMoves(page), { timeout: 20_000 }).toBe(true);
  });

  test("without WebGL the static frame shows and nothing throws", async ({ page }) => {
    const errors: Error[] = [];
    page.on("pageerror", (error) => errors.push(error));
    await withoutWebGL(page);

    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("./");
    const staticFrame = await backdrop(page).screenshot();

    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.reload();
    await pastShaderStart(page);
    expect(await backgroundMoves(page)).toBe(false);
    expect((await backdrop(page).screenshot()).equals(staticFrame)).toBe(true);
    expect(errors).toEqual([]);
  });
});

/**
 * Two pages on frozen clocks, past the shader's start and a moment of animation. Advanced in
 * step, they draw the same background frame for frame, so anything the app adds to one (a
 * pulse, a tint) shows up as a difference, even though the trace never stops moving.
 */
async function twinPages(
  browser: Browser,
  { live, webGL = true }: { live: boolean; webGL?: boolean },
): Promise<[Page, Page]> {
  // Each in its own context, so each is a front tab: a background tab is hidden and the shader
  // pauses. Both open before either loads, since opening a page can briefly hide the other.
  // No service worker, so the shader's request below can't be served around the route.
  const open = async () => (await browser.newContext({ serviceWorkers: "block" })).newPage();
  const pages: [Page, Page] = [await open(), await open()];
  // The shader is held back until the clocks have stopped, so it starts at the same moment on
  // both pages rather than whenever its download happens to finish.
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  for (const page of pages) {
    if (!webGL) await withoutWebGL(page);
    // Paused, so only the test moves time.
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(1000);
    await page.route(/background-shader.*\.js$/, async (route) => {
      await released;
      await route.continue();
    });
    await page.goto("./");
    await page.clock.runFor(1500);
  }
  release();
  for (const page of pages) {
    if (live) await expect(backdrop(page)).toHaveClass(/is-live/);
    // The first frame, wherever it falls in this frame's time, then a moment of animation.
    await advanceFrames(page, 1);
  }
  await advanceFrames(pages, 4);
  return pages;
}

/**
 * Moves the clock on by whole frames. Each page's frames fall at a different offset in time,
 * but whole-frame steps always hold the same number of them.
 */
async function advanceFrames(pages: Page | Page[], frames: number): Promise<void> {
  for (const page of [pages].flat()) await page.clock.runFor(frames * 16);
}

/**
 * The background alone, once its last drawn frame is on screen. The clock is paused, so it
 * stops changing; under load the newest WebGL frame can reach the screen a moment late.
 */
async function settledBackground(page: Page): Promise<Buffer> {
  // Everything over it is hidden (without moving anything). CSS scale, because phone-sized
  // device-pixel shots take seconds each under software WebGL.
  const shot = () =>
    backdrop(page).screenshot({ scale: "css", style: "body > :not(.backdrop) { visibility: hidden !important; }" });
  let previous = await shot();
  for (;;) {
    const current = await shot();
    if (current.equals(previous)) return current;
    previous = current;
  }
}

/** Says whether two pages' backgrounds differ, as they are now. */
async function backgroundsDiffer(a: Page, b: Page): Promise<boolean> {
  return !(await settledBackground(a)).equals(await settledBackground(b));
}

const weightKg = (page: Page) => page.getByRole("region", { name: "Weight" }).getByLabel("Kilograms");
const heightM = (page: Page) => page.getByRole("region", { name: "Height" }).getByLabel("Metres");
const distanceKm = (page: Page) => page.getByRole("region", { name: "Distance" }).getByLabel("Kilometres");

test.describe("reacting to the app", () => {
  test.use({ reducedMotion: "no-preference" });
  // Two pages each drawing under software WebGL.
  test.describe.configure({ timeout: 90_000 });

  test("a usable value sends a pulse along the trace", async ({ browser }) => {
    const [quiet, typed] = await twinPages(browser, { live: true });
    expect(await backgroundsDiffer(quiet, typed)).toBe(false);

    await weightKg(typed).fill("72");
    await advanceFrames([quiet, typed], 15);
    expect(await backgroundsDiffer(quiet, typed)).toBe(true);
  });

  test("a BMI tints the trace while it is shown, and the tint clears when it goes blank", async ({ browser }) => {
    const [plain, tinted] = await twinPages(browser, { live: true });
    // The same pulses on both pages, but only one gets a BMI (31.74, Obese I: a hue well away
    // from the trace's own green).
    await weightKg(plain).fill("95");
    await weightKg(tinted).fill("95");
    await distanceKm(plain).fill("5");
    await heightM(tinted).fill("1.73");
    await advanceFrames([plain, tinted], 10);
    expect(await backgroundsDiffer(plain, tinted)).toBe(true);

    await distanceKm(plain).fill("");
    await heightM(tinted).fill("");
    // Long enough for the tint to clear (0.8 s).
    await advanceFrames([plain, tinted], 55);
    expect(await backgroundsDiffer(plain, tinted)).toBe(false);
  });

  test("typing stays responsive on a phone with the pulse running", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phones are where the shader costs most");
    await page.goto("./");
    await expect(backdrop(page)).toHaveClass(/is-live/, { timeout: 10_000 });
    // Event Timing: how long the app takes to handle each keyboard and input event, pulse
    // included. Not the wait before handling or the time to the next paint: under software
    // WebGL those are the CPU drawing whole frames, which says nothing about a phone's GPU.
    await page.evaluate(() => {
      const w = window as unknown as { handling: number[] };
      w.handling = [];
      new PerformanceObserver((list) => {
        for (const event of list.getEntries() as PerformanceEventTiming[]) {
          w.handling.push(event.processingEnd - event.processingStart);
        }
      }).observe({ type: "event", durationThreshold: 16, buffered: true } as PerformanceObserverInit);
    });

    // Every keystroke is a conversion, and every usable value sets off a fresh pulse.
    await weightKg(page).pressSequentially("72.5", { delay: 120 });
    await distanceKm(page).pressSequentially("42.195", { delay: 120 });
    await page.waitForTimeout(500);

    const handling = await page.evaluate(() => (window as unknown as { handling: number[] }).handling);
    // Under the browser's long-task line, so typing never holds up the page. (Events handled
    // faster than the observer's 16 ms floor aren't reported at all.)
    expect(Math.max(0, ...handling)).toBeLessThan(50);
  });

  test("without WebGL a value sends no pulse", async ({ browser }) => {
    const [quiet, typed] = await twinPages(browser, { live: false, webGL: false });
    await weightKg(typed).fill("72");
    await advanceFrames([quiet, typed], 15);
    expect(await backgroundsDiffer(quiet, typed)).toBe(false);
  });

  test.describe("under reduced motion", () => {
    test.use({ reducedMotion: "reduce" });

    test("a value sends no pulse", async ({ browser }) => {
      const [quiet, typed] = await twinPages(browser, { live: false });
      await weightKg(typed).fill("72");
      await advanceFrames([quiet, typed], 15);
      expect(await backgroundsDiffer(quiet, typed)).toBe(false);
    });
  });
});

test("under reduced motion the background stays still", async ({ page }) => {
  // The config runs every test with reduced motion.
  await page.goto("./");
  await pastShaderStart(page);
  expect(await backgroundMoves(page)).toBe(false);
});
