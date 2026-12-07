import { expect, test, type Locator, type Page } from "@playwright/test";

const REPOSITORY = "https://github.com/Mark-DSouza/converter";

test.beforeEach(async ({ page }) => {
  await page.goto("./");
});

// The colophon sits inside main, so its footer is not a landmark and has no role to find it by.
const colophon = (page: Page) => page.getByRole("main").locator("footer");
const repositoryLink = (page: Page) => colophon(page).getByRole("link", { name: "Mark DSouza" });

/** Focuses the last field on the page and tabs once, as a keyboard user leaving the cards. */
async function tabPastLastField(page: Page) {
  await page.getByRole("group", { name: "Per mile" }).getByLabel("Seconds").focus();
  await page.keyboard.press("Tab");
}

/** A computed CSS colour as sRGB channels, 0–255. */
const channels = (colour: string) => colour.match(/[\d.]+/g)!.slice(0, 3).map(Number) as [number, number, number];

/**
 * The lowest WCAG contrast `colour` has with what is actually rendered behind `element`,
 * leaving out the worst 5% of pixels. The colophon is scrolled into view with its text made
 * transparent, so the screenshot shows only what sits behind it: the fixed backdrop, with its
 * vignette, dot graticule and trace. The 5% left out are the graticule's dots, which are a
 * pixel or two across and never sit behind a whole letter.
 */
async function contrastWithBackdrop(page: Page, element: Locator, colour: string) {
  await element.scrollIntoViewIfNeeded();
  const hideText = await page.addStyleTag({
    content: ".colophon, .colophon * { color: transparent !important; text-decoration-color: transparent !important; }",
  });
  const png = await element.screenshot();
  await hideText.evaluate((style) => (style as HTMLStyleElement).remove());
  return page.evaluate(
    async ({ base64, text }) => {
      const luminance = (r: number, g: number, b: number) => {
        const linear = (c: number) => {
          const s = c / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
      };
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext("2d")!;
      context.drawImage(bitmap, 0, 0);
      const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
      const textLuminance = luminance(...text);
      const ratios: number[] = [];
      for (let i = 0; i < pixels.length; i += 4) {
        const behind = luminance(pixels[i]!, pixels[i + 1]!, pixels[i + 2]!);
        ratios.push((Math.max(textLuminance, behind) + 0.05) / (Math.min(textLuminance, behind) + 0.05));
      }
      ratios.sort((a, b) => a - b);
      return ratios[Math.floor(ratios.length * 0.05)]!;
    },
    { base64: png.toString("base64"), text: channels(colour) },
  );
}

const textColour = (element: Locator) => element.evaluate((el) => getComputedStyle(el).color);

test("the colophon sits at the foot of the page, after every card", async ({ page }) => {
  await expect(colophon(page)).toHaveText("Built by Mark DSouza · offline · installable · 0 deps");
  const foot = (await colophon(page).boundingBox())!;
  for (const name of ["Weight", "Height", "BMI", "Distance", "Pace"]) {
    const card = (await page.getByRole("region", { name, exact: true }).boundingBox())!;
    expect(foot.y, `below ${name}`).toBeGreaterThanOrEqual(card.y + card.height);
  }
});

test("the colophon links to the GitHub repository", async ({ page }) => {
  await expect(repositoryLink(page)).toHaveAttribute("href", REPOSITORY);
});

test("the keyboard reaches the link straight after the last field", async ({ page }) => {
  await tabPastLastField(page);
  await expect(repositoryLink(page)).toBeFocused();
});

// WCAG non-text contrast: a focus indicator needs 3:1 against what surrounds it. The width
// check also rules out the browser's own ring, which Chromium draws 1px wide in `auto` style.
test("the focused link shows a visible focus ring", async ({ page }) => {
  await tabPastLastField(page);
  const link = repositoryLink(page);
  await expect(link).toBeFocused();
  const ring = await link.evaluate((el) => {
    const style = getComputedStyle(el);
    return { style: style.outlineStyle, width: parseFloat(style.outlineWidth), colour: style.outlineColor };
  });
  expect(ring.style).not.toBe("none");
  expect(ring.width).toBeGreaterThanOrEqual(2);
  expect(await contrastWithBackdrop(page, link, ring.colour)).toBeGreaterThanOrEqual(3);
});

test("the colophon's text and link meet AA contrast against the backdrop behind them", async ({ page }) => {
  // Each line of the colophon is a span, so measure behind those rather than the full-width footer.
  for (const line of await colophon(page).locator("span").all()) {
    expect(await contrastWithBackdrop(page, line, await textColour(colophon(page)))).toBeGreaterThanOrEqual(4.5);
  }
  const link = repositoryLink(page);
  expect(await contrastWithBackdrop(page, link, await textColour(link))).toBeGreaterThanOrEqual(4.5);
});
