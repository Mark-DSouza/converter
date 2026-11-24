import { expect, test, type Page } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("./");
});

const paceCard = (page: Page) => {
  const card = page.getByRole("region", { name: "Pace" });
  const side = (name: string) => {
    const group = card.getByRole("group", { name });
    return { group, minutes: group.getByLabel("Minutes"), seconds: group.getByLabel("Seconds") };
  };
  return { card, perKm: side("Per kilometre"), perMi: side("Per mile") };
};

test("comes after the Distance card", async ({ page }) => {
  const titles = await page.locator("main > section h2").allTextContents();
  expect(titles.indexOf("Pace")).toBe(titles.indexOf("Distance") + 1);
});

test("typing a pace per mile shows the pace per kilometre", async ({ page }) => {
  const { perKm, perMi } = paceCard(page);
  await perMi.minutes.fill("8");
  await perMi.seconds.fill("00");
  await expect(perKm.minutes).toHaveValue("4");
  await expect(perKm.seconds).toHaveValue("58");
});

test("typing a pace per kilometre shows the pace per mile, seconds padded", async ({ page }) => {
  const { perKm, perMi } = paceCard(page);
  await perKm.minutes.fill("5");
  await perKm.seconds.fill("0");
  await expect(perMi.minutes).toHaveValue("8");
  await expect(perMi.seconds).toHaveValue("03");
});

test("minutes only or seconds only is enough", async ({ page }) => {
  const { perKm, perMi } = paceCard(page);
  await perKm.minutes.fill("5");
  await expect(perMi.minutes).toHaveValue("8");
  await expect(perMi.seconds).toHaveValue("03");
  await perKm.minutes.fill("");
  await perKm.seconds.fill("300");
  await expect(perMi.minutes).toHaveValue("8");
  await expect(perMi.seconds).toHaveValue("03");
});

test("seconds of 60 or more add up, and decimal minutes work", async ({ page }) => {
  const { perKm, perMi } = paceCard(page);
  await perKm.minutes.fill("4");
  await perKm.seconds.fill("75"); // 5:15 /km
  await expect(perMi.minutes).toHaveValue("8");
  await expect(perMi.seconds).toHaveValue("27");
  await perMi.seconds.fill("");
  await perMi.minutes.fill("8,5"); // 8:30 /mi
  await expect(perKm.minutes).toHaveValue("5");
  await expect(perKm.seconds).toHaveValue("17");
});

test("leaves the fields being edited exactly as typed", async ({ page }) => {
  const { perKm, perMi } = paceCard(page);
  await perKm.minutes.fill("5");
  await perKm.seconds.fill("5");
  await expect(perMi.seconds).toHaveValue("11");
  await expect(perKm.minutes).toHaveValue("5");
  await expect(perKm.seconds).toHaveValue("5");
});

test("empty, zero or malformed input blanks the other side", async ({ page }) => {
  const { perKm, perMi } = paceCard(page);
  for (const text of ["", "0", ".", "1.2.3"]) {
    await perKm.minutes.fill("5");
    await expect(perMi.minutes).toHaveValue("8");
    await perKm.minutes.fill(text);
    await expect(perMi.minutes).toHaveValue("");
    await expect(perMi.seconds).toHaveValue("");

    await perMi.minutes.fill("8");
    await expect(perKm.minutes).toHaveValue("4");
    await perMi.minutes.fill(text);
    await expect(perKm.minutes).toHaveValue("");
    await expect(perKm.seconds).toHaveValue("");
  }
  await perKm.minutes.fill("5");
  await perKm.seconds.fill(".");
  await expect(perMi.minutes).toHaveValue("");
});

test("does not accept negative or non-numeric characters", async ({ page }) => {
  const { perKm, perMi } = paceCard(page);
  await perKm.minutes.pressSequentially("-5:");
  await expect(perKm.minutes).toHaveValue("5");
  await expect(perMi.minutes).toHaveValue("8");
});

test("asks for a numeric keyboard", async ({ page }) => {
  const { perKm, perMi } = paceCard(page);
  for (const field of [perKm.minutes, perKm.seconds, perMi.minutes, perMi.seconds]) {
    await expect(field).toHaveAttribute("inputmode", "decimal");
  }
});

test("on phones the two sides stack, otherwise they sit side by side", async ({ page }, testInfo) => {
  const { perKm, perMi } = paceCard(page);
  const km = (await perKm.group.boundingBox())!;
  const mi = (await perMi.group.boundingBox())!;
  if (testInfo.project.name.startsWith("phone")) {
    expect(mi.y).toBeGreaterThanOrEqual(km.y + km.height);
  } else {
    expect(mi.x).toBeGreaterThanOrEqual(km.x + km.width);
  }
});

test("filled Pace card looks right", async ({ page }) => {
  const { perMi } = paceCard(page);
  await perMi.minutes.fill("8");
  await perMi.seconds.fill("00");
  // Screenshot the resting state, so focus-style changes don't churn this baseline.
  await perMi.seconds.blur();
  await expect(page).toHaveScreenshot("pace-filled.png", { fullPage: true });
});
