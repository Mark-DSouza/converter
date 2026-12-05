import { expect, test, type Locator, type Page } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("./");
});

// The scale and the logo's needle are decorative, with no role or name, so they are found by
// their hooks. Everything that carries meaning is found by role and label, as in bmi.spec.ts.
const page$ = (page: Page) => {
  const bmi = page.getByRole("region", { name: "BMI" });
  return {
    kg: page.getByRole("region", { name: "Weight" }).getByLabel("Kilograms"),
    metres: page.getByRole("region", { name: "Height" }).getByLabel("Metres"),
    bmi,
    value: bmi.getByLabel("BMI", { exact: true }),
    scale: bmi.locator("[data-bmi-scale]"),
    track: bmi.locator("[data-bmi-scale-track]"),
    marker: bmi.locator("[data-bmi-scale-marker]"),
    needle: page.locator(".logo-needle"),
    heading: page.getByRole("heading", { level: 1 }),
  };
};

/** A 1 m height makes the BMI equal the weight, so any point on the scale is easy to hit. */
async function showBmi(p: ReturnType<typeof page$>, bmi: string) {
  await p.metres.fill("1");
  await p.kg.fill(bmi);
  await expect(p.value).toHaveText(Number(bmi).toFixed(2));
}

/** How far along the track the marker's centre line is, from 0 to 1, as drawn right now. */
async function markerPosition(p: ReturnType<typeof page$>): Promise<number> {
  const track = (await p.track.boundingBox())!;
  const marker = (await p.marker.boundingBox())!;
  return (marker.x + marker.width / 2 - track.x) / track.width;
}

/** The needle's current rotation in degrees, read from its computed transform. */
const needleAngle = (needle: Locator) =>
  needle.evaluate((element) => {
    const { a, b } = new DOMMatrix(getComputedStyle(element).transform);
    return (Math.atan2(b, a) * 180) / Math.PI;
  });

/** CSS transitions running on an element, by property. */
const transitions = (element: Locator) =>
  element.evaluate((el) =>
    el.getAnimations().map((animation) => (animation as CSSTransition).transitionProperty),
  );

test("the scale is hidden while the card is blank and shown once both values are known", async ({ page }) => {
  const p = page$(page);
  await expect(p.scale).toBeHidden();
  await showBmi(p, "28");
  await expect(p.scale).toBeVisible();
  await p.metres.fill("");
  await expect(p.scale).toBeHidden();
});

test("the scale is absent from the accessibility tree, and the BMI outputs read as before", async ({ page }) => {
  const p = page$(page);
  await p.kg.fill("72");
  await p.metres.fill("1.73");
  // deep-equal: any extra node anywhere in the card (a leaked band label, say) fails the match.
  await expect(p.bmi).toMatchAriaSnapshot(`
    - region "BMI":
      - /children: deep-equal
      - heading "BMI" [level=2]
      - term: BMI
      - definition:
        - status "BMI": "24.06"
      - term: WHO
      - definition:
        - status "WHO": Normal
      - term: Asian
      - definition:
        - status "Asian": Overweight
      - list:
        - listitem:
          - status "One BMI point": 1 BMI point = 2.99 kg / 6.60 lb at your height
        - listitem:
          - status "Next BMI down": BMI 24.00 at 71.83 kg / 158.36 lb (−0.17 kg)
        - listitem:
          - status "Next BMI up": BMI 25.00 at 74.82 kg / 164.96 lb (+2.82 kg)
  `);
});

test("the marker and needle point at the current BMI on the 14–42 scale", async ({ page }) => {
  const p = page$(page);
  for (const [bmi, position] of [
    ["14", 0],
    ["28", 0.5],
    ["35", 0.75],
    ["42", 1],
    ["10", 0], // beyond the ends: pinned there
    ["60", 1],
  ] as const) {
    await showBmi(p, bmi);
    expect(await markerPosition(p)).toBeCloseTo(position, 2);
    // The needle sweeps 270°, from −135° at the empty end to +135° at BMI 42.
    expect(await needleAngle(p.needle)).toBeCloseTo(-135 + 270 * position, 0);
  }
});

test("the needle rests at the gauge's empty end while the card is blank", async ({ page }) => {
  const p = page$(page);
  expect(await needleAngle(p.needle)).toBeCloseTo(-135, 0);
  await showBmi(p, "35");
  expect(await needleAngle(p.needle)).toBeCloseTo(67.5, 0);
  await p.kg.fill("");
  await expect(p.value).toHaveText("");
  expect(await needleAngle(p.needle)).toBeCloseTo(-135, 0);
});

test("on a 320 px phone the scale fits its card, with long categories and the marker at either end", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const p = page$(page);
  for (const [bmi, who] of [["60", "Obese III"], ["10", "Underweight"]] as const) {
    await showBmi(p, bmi);
    await expect(p.bmi.getByLabel("WHO", { exact: true })).toHaveText(who);
    const card = (await p.bmi.boundingBox())!;
    const scale = (await p.scale.boundingBox())!;
    expect(scale.x).toBeGreaterThanOrEqual(card.x);
    expect(scale.x + scale.width).toBeLessThanOrEqual(card.x + card.width);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  }
});

test("the heading's accessible name is still Converter with the needle moved", async ({ page }) => {
  const p = page$(page);
  await showBmi(p, "35");
  await expect(p.heading).toHaveAccessibleName("Converter");
});

/**
 * Stops the page's animation clock, so a CSS transition that starts stays at its first frame
 * however slowly the test reads it (software WebGL keeps the main thread busy). Returns a
 * function that starts the clock again.
 */
async function freezeAnimations(page: Page): Promise<() => Promise<void>> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Animation.enable");
  await cdp.send("Animation.setPlaybackRate", { playbackRate: 0 });
  return async () => {
    await cdp.send("Animation.setPlaybackRate", { playbackRate: 1 });
  };
}

// BMI 20 sits 6/28 along the scale; the needle is then at −135° + 270° × 6/28.
const AT_20 = { position: 6 / 28, angle: -135 + (270 * 6) / 28 };

test.describe("under reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the marker and needle jump to a new BMI without moving through the values between", async ({ page }) => {
    const p = page$(page);
    await freezeAnimations(page);
    await showBmi(p, "20");
    await p.kg.fill("35");
    expect(await transitions(p.marker)).toEqual([]);
    expect(await transitions(p.needle)).toEqual([]);
    expect(await markerPosition(p)).toBeCloseTo(0.75, 2);
    expect(await needleAngle(p.needle)).toBeCloseTo(67.5, 0);
  });
});

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("the marker slides and the needle swings to a new BMI", async ({ page }) => {
    const p = page$(page);
    await showBmi(p, "20");
    await expect.poll(() => needleAngle(p.needle)).toBeCloseTo(AT_20.angle, 0);
    const thaw = await freezeAnimations(page);
    await p.kg.fill("35");
    // On the first frame of the move both are still at BMI 20, on their way.
    expect(await transitions(p.marker)).toContain("left");
    expect(await transitions(p.needle)).toContain("transform");
    expect(await markerPosition(p)).toBeCloseTo(AT_20.position, 2);
    expect(await needleAngle(p.needle)).toBeCloseTo(AT_20.angle, 0);
    // And they settle at the new BMI.
    await thaw();
    await expect.poll(() => markerPosition(p)).toBeCloseTo(0.75, 2);
    await expect.poll(() => needleAngle(p.needle)).toBeCloseTo(67.5, 0);
  });

  test("the marker appears at the BMI rather than sliding in from the end", async ({ page }) => {
    const p = page$(page);
    await freezeAnimations(page);
    await showBmi(p, "35");
    expect(await transitions(p.marker)).toEqual([]);
    expect(await markerPosition(p)).toBeCloseTo(0.75, 2);
  });
});
