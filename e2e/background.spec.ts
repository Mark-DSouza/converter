import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("./");
});

test("the static background frame covers the screen", async ({ page }) => {
  // The backdrop is aria-hidden, so it has no role or name to find it by.
  const backdrop = page.getByTestId("backdrop");
  await expect(backdrop).toBeAttached();
  const box = await backdrop.boundingBox();
  const viewport = page.viewportSize()!;
  expect(box).toMatchObject({ x: 0, y: 0, width: viewport.width, height: viewport.height });
});

test("the background and other decoration are hidden from assistive technology", async ({ page }) => {
  // Only the masthead and the cards reach the accessibility tree.
  const tree = await page.locator("body").ariaSnapshot();
  const topLevel = tree.split("\n").filter((line) => line.startsWith("- ")).map((line) => line.split(/[ :]/)[1]);
  expect(topLevel).toEqual(["banner", "main"]);
});

test("the background never takes taps meant for an input", async ({ page }) => {
  const kg = page.getByRole("region", { name: "Weight" }).getByLabel("Kilograms");
  await kg.click();
  await expect(kg).toBeFocused();
  await expect(page.getByTestId("backdrop")).toHaveCSS("pointer-events", "none");
});
