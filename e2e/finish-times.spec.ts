import { expect, test, type Locator, type Page } from "@playwright/test";
import { freezeAnimations } from "./animation-clock";

test.beforeEach(async ({ page }) => {
  await page.goto("./");
});

// The bars are decorative, with no role or name, so they are found by their hooks. Everything
// that carries meaning is found by role and label, as in pace.spec.ts.
const paceCard = (page: Page) => {
  const card = page.getByRole("region", { name: "Pace" });
  const finishList = card.getByRole("list", { name: "Finish times" });
  return {
    card,
    kmMinutes: card.getByRole("group", { name: "Per kilometre" }).getByLabel("Minutes"),
    hint: card.getByText("Enter a pace above."),
    finishList,
    rows: finishList.getByRole("listitem"),
    bars: card.locator("[data-finish-bar]"),
    fills: card.locator("[data-finish-bar-fill]"),
  };
};

/** How much of its track each bar fills, from 0 to 1, as drawn right now. */
async function fillShares(p: ReturnType<typeof paceCard>): Promise<number[]> {
  const shares = [];
  for (let i = 0; i < (await p.bars.count()); i++) {
    const track = (await p.bars.nth(i).boundingBox())!;
    const fill = (await p.fills.nth(i).boundingBox())!;
    shares.push(fill.width / track.width);
  }
  return shares;
}

test("the bars are hidden with the hint and shown with the finish times", async ({ page }) => {
  const p = paceCard(page);
  await expect(p.bars).toHaveCount(4);
  for (const bar of await p.bars.all()) await expect(bar).toBeHidden();
  await p.kmMinutes.fill("5");
  for (const bar of await p.bars.all()) await expect(bar).toBeVisible();
  await p.kmMinutes.fill("");
  await expect(p.hint).toBeVisible();
  for (const bar of await p.bars.all()) await expect(bar).toBeHidden();
});

test("each bar is as long as its race's time against the marathon's", async ({ page }) => {
  const p = paceCard(page);
  await p.kmMinutes.fill("5"); // 25:00, 50:00, 1:45:29, 3:30:59
  const shares = await fillShares(p);
  // 5 / 42.195, 10 / 42.195, a half and the whole track.
  for (const [i, share] of [0.1185, 0.237, 0.5, 1].entries()) expect(shares[i]).toBeCloseTo(share, 2);
});

test("the bars are absent from the accessibility tree, and the finish times read as before", async ({ page }) => {
  const p = paceCard(page);
  await p.kmMinutes.fill("5");
  // deep-equal: any extra node in the list (a leaked bar, say) fails the match.
  await expect(p.finishList).toMatchAriaSnapshot(`
    - list "Finish times":
      - /children: deep-equal
      - listitem:
        - text: 5K
        - status "5K": "25:00"
      - listitem:
        - text: 10K
        - status "10K": "50:00"
      - listitem:
        - text: Half marathon
        - status "Half marathon": "1:45:29"
      - listitem:
        - text: Marathon
        - status "Marathon": "3:30:59"
  `);
});

test("on a 320 px phone the rows fit their card, even for hour-plus and very slow times", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const p = paceCard(page);
  // 40 min/km makes a 28:07:48 marathon; 600 min/km a 421:57:00 one.
  for (const [minutes, marathon] of [["40", "28:07:48"], ["600", "421:57:00"]] as const) {
    await p.kmMinutes.fill(minutes);
    await expect(p.card.getByLabel("Marathon", { exact: true })).toHaveText(marathon);
    const card = (await p.card.boundingBox())!;
    for (const row of await p.rows.all()) {
      const box = (await row.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(card.x);
      expect(box.x + box.width).toBeLessThanOrEqual(card.x + card.width);
    }
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  }
});

/** Each row's entry animation delay in ms, or null for a row with no entry animation running. */
const entryDelays = (rows: Locator) =>
  rows.evaluateAll((elements) =>
    elements.map((row) => {
      const [animation] = row.getAnimations();
      return animation ? Number(animation.effect!.getTiming().delay) : null;
    }),
  );

/** Each row's opacity as drawn right now. */
const opacities = (rows: Locator) =>
  rows.evaluateAll((elements) => elements.map((row) => Number(getComputedStyle(row).opacity)));

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("the rows come in one after another each time a pace becomes valid", async ({ page }) => {
    const p = paceCard(page);
    for (const minutes of ["5", "7"]) {
      const thaw = await freezeAnimations(page);
      await p.kmMinutes.fill(minutes);
      // On the first frame no row is in yet, and each is due after the one above it.
      expect(await opacities(p.rows)).toEqual([0, 0, 0, 0]);
      const delays = await entryDelays(p.rows);
      expect(delays[0]).toBe(0);
      for (let i = 1; i < 4; i++) expect(delays[i]).toBeGreaterThan(delays[i - 1]!);
      await thaw();
      await expect.poll(() => opacities(p.rows)).toEqual([1, 1, 1, 1]);
      await p.kmMinutes.fill("");
      await expect(p.hint).toBeVisible();
    }
  });

  test("changing a valid pace updates the rows in place, without them coming in again", async ({ page }) => {
    const p = paceCard(page);
    await p.kmMinutes.fill("5");
    await expect.poll(() => entryDelays(p.rows)).toEqual([null, null, null, null]);
    await p.kmMinutes.fill("6");
    await expect(p.card.getByLabel("5K", { exact: true })).toHaveText("30:00");
    expect(await entryDelays(p.rows)).toEqual([null, null, null, null]);
    expect(await opacities(p.rows)).toEqual([1, 1, 1, 1]);
  });
});

test.describe("under reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the rows and their bars appear all at once", async ({ page }) => {
    const p = paceCard(page);
    await freezeAnimations(page);
    await p.kmMinutes.fill("5");
    expect(await entryDelays(p.rows)).toEqual([null, null, null, null]);
    expect(await opacities(p.rows)).toEqual([1, 1, 1, 1]);
    // The bars are full at once too, not growing from nothing.
    expect((await fillShares(p))[3]).toBeCloseTo(1, 2);
  });
});
