import { expect, test, type Locator, type Page } from "@playwright/test";

const REPOSITORY = "https://github.com/Mark-DSouza/converter";

test.beforeEach(async ({ page }) => {
  await page.goto("./");
});

// The colophon sits inside main, so its footer is not a landmark and has no role to find it by.
const colophon = (page: Page) => page.getByRole("main").locator("footer");
const repositoryLink = (page: Page) => colophon(page).getByRole("link", { name: "Mark DSouza" });

/** WCAG contrast ratio between an element's text colour and the page background. */
const contrastWithPage = (element: Locator) =>
  element.evaluate((el) => {
    const channels = (colour: string) => colour.match(/[\d.]+/g)!.slice(0, 3).map(Number);
    const luminance = (colour: string) => {
      const [r, g, b] = channels(colour).map((c) => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const text = luminance(getComputedStyle(el).color);
    const page = luminance(getComputedStyle(document.body).backgroundColor);
    return (Math.max(text, page) + 0.05) / (Math.min(text, page) + 0.05);
  });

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
  await page.getByRole("group", { name: "Per mile" }).getByLabel("Seconds").focus();
  await page.keyboard.press("Tab");
  await expect(repositoryLink(page)).toBeFocused();
});

test("the focused link shows an orange focus ring", async ({ page }) => {
  await page.getByRole("group", { name: "Per mile" }).getByLabel("Seconds").focus();
  await page.keyboard.press("Tab");
  const link = repositoryLink(page);
  await expect(link).toBeFocused();
  const ring = await link.evaluate((el) => {
    const style = getComputedStyle(el);
    const signal = document.createElement("span");
    signal.style.color = "var(--signal)";
    document.body.append(signal);
    const signalColour = getComputedStyle(signal).color;
    signal.remove();
    return { style: style.outlineStyle, width: parseFloat(style.outlineWidth), colour: style.outlineColor, signalColour };
  });
  expect(ring.style).toBe("solid");
  expect(ring.width).toBeGreaterThanOrEqual(2);
  expect(ring.colour).toBe(ring.signalColour);
});

test("the colophon's text and link meet AA contrast against the page", async ({ page }) => {
  expect(await contrastWithPage(colophon(page))).toBeGreaterThanOrEqual(4.5);
  expect(await contrastWithPage(repositoryLink(page))).toBeGreaterThanOrEqual(4.5);
});
