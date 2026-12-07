import { expect, test, type Page } from "@playwright/test";

const CARDS = ["Weight", "Height", "BMI", "Distance", "Pace"] as const;

test.beforeEach(async ({ page }) => {
  await page.goto("./");
});

const cardBoxes = (page: Page) =>
  Promise.all(
    CARDS.map(async (name) => (await page.getByRole("region", { name, exact: true }).boundingBox())!),
  );

/** Fills every card, with the longest values each one shows: an Obese III BMI and hour-plus finish times. */
async function fillEveryCard(page: Page) {
  const region = (name: string) => page.getByRole("region", { name, exact: true });
  await region("Weight").getByLabel("Kilograms").fill("130");
  await region("Height").getByLabel("Metres").fill("1.75");
  await region("Distance").getByLabel("Kilometres").fill("42.195");
  await region("Pace").getByLabel("Minutes").first().fill("40");
  await expect(region("BMI").getByLabel("WHO", { exact: true })).toHaveText("Obese III");
  await expect(region("Pace").getByLabel("Marathon", { exact: true })).toHaveText("28:07:48");
  await page.locator(":focus").blur();
}

const sidewaysOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("on a phone the modules stack in one column", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const lefts = new Set((await cardBoxes(page)).map((box) => Math.round(box.x)));
  expect(lefts.size).toBe(1);
});

test("on desktop the modules sit in more than one column and use the width", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await fillEveryCard(page);
  const boxes = await cardBoxes(page);
  const lefts = new Set(boxes.map((box) => Math.round(box.x)));
  expect(lefts.size).toBeGreaterThanOrEqual(2);
  const span = Math.max(...boxes.map((box) => box.x + box.width)) - Math.min(...boxes.map((box) => box.x));
  expect(span).toBeGreaterThan(1280 * 0.75);
});

for (const width of [390, 1280]) {
  test(`at ${width} px each module comes after the previous one, to its right or below it`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const state of ["empty", "filled"]) {
      if (state === "filled") await fillEveryCard(page);
      const boxes = await cardBoxes(page);
      for (let i = 1; i < boxes.length; i++) {
        const previous = boxes[i - 1]!;
        const next = boxes[i]!;
        const toTheRight = next.x >= previous.x + previous.width && next.y <= previous.y + previous.height;
        const below = next.y >= previous.y + previous.height;
        expect(toTheRight || below, `${state}: ${CARDS[i]} after ${CARDS[i - 1]}`).toBe(true);
      }
    }
  });
}

test("on desktop the keyboard moves through the fields card by card", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const visited: string[] = [];
  for (let i = 0; i < 11; i++) {
    await page.keyboard.press("Tab");
    visited.push(
      await page.evaluate(() => {
        const field = document.activeElement as HTMLInputElement;
        const card = field.closest("section")!;
        return `${document.getElementById(card.getAttribute("aria-labelledby")!)!.textContent} ${field.labels?.[0]?.textContent}`;
      }),
    );
  }
  expect(visited).toEqual([
    "Weight Kilograms",
    "Weight Pounds",
    "Height Metres",
    "Height Feet",
    "Height Inches",
    "Distance Kilometres",
    "Distance Miles",
    "Pace Minutes",
    "Pace Seconds",
    "Pace Minutes",
    "Pace Seconds",
  ]);
});

test("with every card filled there is no sideways scrolling from 320 px to wide desktop", async ({ page }) => {
  await fillEveryCard(page);
  for (const width of [320, 360, 390, 480, 481, 600, 768, 959, 960, 1024, 1280, 1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await sidewaysOverflow(page), `${width} px`).toBeLessThanOrEqual(0);
  }
});
