import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

// axe covers labels, ARIA, link names and decorative layers that are hidden but still focusable.
// It can only judge contrast on flat surfaces: text over the translucent modules and the
// backdrop comes back "incomplete", not failed, so contrast there is measured from rendered
// pixels instead (see colophon.spec.ts).
test("with every card filled, axe finds no WCAG A or AA violations", async ({ page }) => {
  await page.goto("./");
  await region(page, "Weight").getByLabel("Kilograms").fill("72");
  await region(page, "Height").getByLabel("Metres").fill("1.75");
  await region(page, "Distance").getByLabel("Kilometres").fill("10");
  await region(page, "Pace").getByLabel("Minutes").first().fill("5");
  await expect(region(page, "BMI").getByLabel("WHO", { exact: true })).toHaveText("Normal");
  await expect(region(page, "Pace").getByLabel("Marathon", { exact: true })).not.toBeEmpty();

  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();

  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
});
