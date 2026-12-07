import { expect, test, type Page } from "@playwright/test";

const CARDS = ["Weight", "Height", "BMI", "Distance", "Pace"] as const;

test.beforeEach(async ({ page }) => {
  await page.goto("./");
});

const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

const cardBoxes = (page: Page) => Promise.all(CARDS.map(async (name) => (await region(page, name).boundingBox())!));

/** Fills every card, with the longest values each one shows: an Obese III BMI and hour-plus finish times. */
async function fillEveryCard(page: Page) {
  await region(page, "Weight").getByLabel("Kilograms").fill("130");
  await region(page, "Height").getByLabel("Metres").fill("1.75");
  await region(page, "Distance").getByLabel("Kilometres").fill("42.195");
  const paceMinutes = region(page, "Pace").getByLabel("Minutes").first();
  await paceMinutes.fill("40");
  await expect(region(page, "BMI").getByLabel("WHO", { exact: true })).toHaveText("Obese III");
  await expect(region(page, "Pace").getByLabel("Marathon", { exact: true })).toHaveText("28:07:48");
  await paceMinutes.blur();
}

/** Asserts each card sits to the right of the previous one (on the same band) or below it. */
async function expectCardsInReadingOrder(page: Page, when: string) {
  const boxes = await cardBoxes(page);
  for (let i = 1; i < boxes.length; i++) {
    const previous = boxes[i - 1]!;
    const next = boxes[i]!;
    const toTheRight = next.x >= previous.x + previous.width && next.y <= previous.y + previous.height;
    const below = next.y >= previous.y + previous.height;
    expect(toTheRight || below, `${when}: ${CARDS[i]} after ${CARDS[i - 1]}`).toBe(true);
  }
}

const sidewaysOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("on a phone the cards stack in one column", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const lefts = new Set((await cardBoxes(page)).map((box) => Math.round(box.x)));
  expect(lefts.size).toBe(1);
});

test("on desktop the cards sit in more than one column and use the width", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await fillEveryCard(page);
  const boxes = await cardBoxes(page);
  const lefts = new Set(boxes.map((box) => Math.round(box.x)));
  expect(lefts.size).toBeGreaterThanOrEqual(2);
  const span = Math.max(...boxes.map((box) => box.x + box.width)) - Math.min(...boxes.map((box) => box.x));
  expect(span).toBeGreaterThan(1280 * 0.75);
});

// 1024 px is a desktop whose columns are narrow enough to stack Height's and Pace's sides.
for (const width of [390, 1024, 1280]) {
  test(`at ${width} px each card comes after the previous one, to its right or below it`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await expectCardsInReadingOrder(page, "empty");
    await fillEveryCard(page);
    await expectCardsInReadingOrder(page, "filled");
  });
}

test("on desktop the keyboard moves through the fields card by card", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const pace = region(page, "Pace");
  const fields = [
    region(page, "Weight").getByLabel("Kilograms"),
    region(page, "Weight").getByLabel("Pounds"),
    region(page, "Height").getByLabel("Metres"),
    region(page, "Height").getByLabel("Feet"),
    region(page, "Height").getByLabel("Inches"),
    region(page, "Distance").getByLabel("Kilometres"),
    region(page, "Distance").getByLabel("Miles"),
    pace.getByRole("group", { name: "Per kilometre" }).getByLabel("Minutes"),
    pace.getByRole("group", { name: "Per kilometre" }).getByLabel("Seconds"),
    pace.getByRole("group", { name: "Per mile" }).getByLabel("Minutes"),
    pace.getByRole("group", { name: "Per mile" }).getByLabel("Seconds"),
  ];
  for (const field of fields) {
    await page.keyboard.press("Tab");
    await expect(field).toBeFocused();
  }
});

test("with every card filled there is no sideways scrolling from 320 px to wide desktop", async ({ page }) => {
  await fillEveryCard(page);
  for (const width of [320, 360, 390, 480, 481, 600, 768, 959, 960, 1024, 1247, 1248, 1280, 1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await sidewaysOverflow(page), `${width} px`).toBeLessThanOrEqual(0);
  }
});

test("on a 320 px phone with every card filled, no BMI category scrolls the page sideways", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await fillEveryCard(page);
  const kilograms = region(page, "Weight").getByLabel("Kilograms");
  for (const [kg, who] of [["130", "Obese III"], ["50", "Underweight"], ["90", "Overweight"]] as const) {
    await kilograms.fill(kg);
    await kilograms.blur();
    await expect(region(page, "BMI").getByLabel("WHO", { exact: true })).toHaveText(who);
    expect(await sidewaysOverflow(page), who).toBeLessThanOrEqual(0);
  }
});
