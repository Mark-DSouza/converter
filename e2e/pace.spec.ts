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
  const finish = (race: string) => card.getByLabel(race, { exact: true });
  return {
    card,
    perKm: side("Per kilometre"),
    perMi: side("Per mile"),
    hint: card.getByText("Enter a pace above."),
    finishList: card.getByRole("list", { name: "Finish times" }),
    finish: { k5: finish("5K"), k10: finish("10K"), half: finish("Half marathon"), marathon: finish("Marathon") },
  };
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

test("shows the hint until a pace is entered on either side, and again once it is blanked", async ({ page }) => {
  const { perKm, perMi, hint, finishList } = paceCard(page);
  await expect(hint).toBeVisible();
  await expect(finishList).toBeHidden();
  for (const side of [perKm, perMi]) {
    await side.minutes.fill("5");
    await expect(hint).toBeHidden();
    await expect(finishList).toBeVisible();
    await side.minutes.fill("");
    await expect(hint).toBeVisible();
    await expect(finishList).toBeHidden();
  }
});

test("lists four races, each announced by its race name", async ({ page }) => {
  const { perKm, finishList } = paceCard(page);
  await perKm.minutes.fill("5");
  await expect(finishList.getByRole("listitem")).toHaveText([
    "5K 25:00",
    "10K 50:00",
    "Half marathon 1:45:29",
    "Marathon 3:30:59",
  ]);
});

test("finish times from a pace per kilometre", async ({ page }) => {
  const { perKm, finish } = paceCard(page);
  await perKm.minutes.fill("5");
  await perKm.seconds.fill("00");
  await expect(finish.k5).toHaveText("25:00");
  await expect(finish.k10).toHaveText("50:00");
  await expect(finish.half).toHaveText("1:45:29");
  await expect(finish.marathon).toHaveText("3:30:59");
});

test("finish times from a pace per mile use the full-precision pace", async ({ page }) => {
  const { perMi, finish } = paceCard(page);
  await perMi.minutes.fill("8");
  await perMi.seconds.fill("00");
  // Shown as 4:58 /km, yet the 5K is 24:51, not 4:58 × 5 = 24:50.
  await expect(finish.k5).toHaveText("24:51");
  await expect(finish.k10).toHaveText("49:43");
  await expect(finish.half).toHaveText("1:44:53");
  await expect(finish.marathon).toHaveText("3:29:45");
});

test("hours keep counting past 24", async ({ page }) => {
  const { perKm, finish } = paceCard(page);
  await perKm.minutes.fill("40"); // 40 min/km × 42.195 km = 28:07:48
  await expect(finish.marathon).toHaveText("28:07:48");
});

test("filled Pace card looks right", async ({ page }) => {
  const { perMi } = paceCard(page);
  await perMi.minutes.fill("8");
  await perMi.seconds.fill("00");
  // Screenshot the resting state, so focus-style changes don't churn this baseline.
  await perMi.seconds.blur();
  await expect(page).toHaveScreenshot("pace-filled.png", { fullPage: true });
});
