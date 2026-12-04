import { expect, test, type Page } from "@playwright/test";

// The backdrop is aria-hidden, so it has no role or name to find it by.
const backdrop = (page: Page) => page.getByTestId("backdrop");

/** Two shots of the background a moment apart, compared byte for byte. */
async function backgroundMoves(page: Page): Promise<boolean> {
  const before = await backdrop(page).screenshot();
  await page.waitForTimeout(250);
  const after = await backdrop(page).screenshot();
  return !before.equals(after);
}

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
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, id: string, ...rest: unknown[]) {
        return id.includes("webgl") ? null : getContext.call(this, id, ...(rest as []));
      } as typeof getContext;
    });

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

test("under reduced motion the background stays still", async ({ page }) => {
  // The config runs every test with reduced motion.
  await page.goto("./");
  await pastShaderStart(page);
  expect(await backgroundMoves(page)).toBe(false);
});
