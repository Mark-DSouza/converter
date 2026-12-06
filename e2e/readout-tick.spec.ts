import { expect, test, type Locator, type Page } from "@playwright/test";
import { afterFrames, freezeAnimations } from "./animation-clock";

test.beforeEach(async ({ page }) => {
  await page.goto("./");
});

const page$ = (page: Page) => {
  const weight = page.getByRole("region", { name: "Weight" });
  const height = page.getByRole("region", { name: "Height" });
  const bmi = page.getByRole("region", { name: "BMI" });
  const pace = page.getByRole("region", { name: "Pace" });
  return {
    kg: weight.getByLabel("Kilograms"),
    lb: weight.getByLabel("Pounds"),
    metres: height.getByLabel("Metres"),
    feet: height.getByLabel("Feet"),
    inches: height.getByLabel("Inches"),
    bmi: bmi.getByLabel("BMI", { exact: true }),
    kmMinutes: pace.getByRole("group", { name: "Per kilometre" }).getByLabel("Minutes"),
    finishTimes: pace.getByRole("list", { name: "Finish times" }).getByRole("status"),
  };
};

/**
 * Names of the readout animations (tick, roll) running on an element, once a change has had
 * its frame to start them in (readout.ts starts ticks on the next frame).
 */
async function readoutAnimations(element: Locator): Promise<string[]> {
  await afterFrames(element.page());
  return element.evaluate((el) =>
    el
      .getAnimations()
      .flatMap((animation) => (animation instanceof CSSAnimation ? [animation.animationName] : []))
      .filter((name) => name.startsWith("readout-")),
  );
}

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("the converted side ticks as its value changes, and the input being typed into never does", async ({ page }) => {
    const p = page$(page);
    await freezeAnimations(page);
    await p.kg.pressSequentially("72");
    // The final value is there at once, whatever the animation is doing.
    expect(await p.lb.inputValue()).toBe("158.73");
    expect(await readoutAnimations(p.lb)).not.toEqual([]);
    expect(await readoutAnimations(p.kg)).toEqual([]);
    // Typing is untouched: the text is as typed and the caret is still at its end.
    expect(await p.kg.inputValue()).toBe("72");
    expect(await p.kg.evaluate((input: HTMLInputElement) => input.selectionStart)).toBe(2);
  });

  test("switching sides, the side now being typed into stops ticking and the other side starts", async ({ page }) => {
    const p = page$(page);
    await freezeAnimations(page);
    await p.kg.fill("72");
    expect(await readoutAnimations(p.lb)).not.toEqual([]);
    await p.lb.fill("160");
    expect(await readoutAnimations(p.lb)).toEqual([]);
    expect(await p.kg.inputValue()).toBe("72.57");
    expect(await readoutAnimations(p.kg)).not.toEqual([]);
    // Leaving the field it was typed into doesn't replay the tick it had before.
    await p.lb.blur();
    expect(await readoutAnimations(p.lb)).toEqual([]);
  });

  test("each of feet and inches ticks only when its own text changes", async ({ page }) => {
    const p = page$(page);
    await p.metres.fill("1.8"); // 5 ft 10.87 in
    await expect.poll(() => readoutAnimations(p.inches)).toEqual([]);
    await freezeAnimations(page);
    await p.metres.fill("1.81"); // 5 ft 11.26 in: the feet stay the same
    expect(await p.feet.inputValue()).toBe("5");
    expect(await readoutAnimations(p.feet)).toEqual([]);
    expect(await p.inches.inputValue()).toBe("11.26");
    expect(await readoutAnimations(p.inches)).not.toEqual([]);
  });

  test("the BMI value and the finish times tick as they change", async ({ page }) => {
    const p = page$(page);
    await p.kg.fill("72");
    await freezeAnimations(page);
    await p.metres.fill("1.75");
    expect(await p.bmi.textContent()).toBe("23.51");
    expect(await readoutAnimations(p.bmi)).not.toEqual([]);

    await p.kmMinutes.fill("5");
    expect(await p.finishTimes.allTextContents()).toEqual(["25:00", "50:00", "1:45:29", "3:30:59"]);
    for (const finishTime of await p.finishTimes.all()) expect(await readoutAnimations(finishTime)).not.toEqual([]);
  });
});

test.describe("under reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("values change instantly, with nothing animating", async ({ page }) => {
    const p = page$(page);
    await freezeAnimations(page);
    await p.kg.fill("72");
    await p.metres.fill("1.75");
    await p.kmMinutes.fill("5");
    expect(await p.lb.inputValue()).toBe("158.73");
    expect(await p.bmi.textContent()).toBe("23.51");
    // Even once the ticks have had their frame to start in.
    await afterFrames(page);
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  });
});
