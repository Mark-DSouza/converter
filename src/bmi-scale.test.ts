import { describe, expect, it } from "vitest";
import { bmiScaleBands, bmiScalePosition } from "./conversions";

describe("BMI scale position", () => {
  it.each([
    [14, 0],
    [21, 0.25],
    [28, 0.5],
    [42, 1],
  ])("places BMI %d at %d of the way along the 14–42 scale", (bmi, position) => {
    expect(bmiScalePosition(bmi)).toBeCloseTo(position, 9);
  });

  it.each([
    [13.99, 0],
    [0.33, 0],
    [42.01, 1],
    [80, 1],
  ])("pins BMI %d beyond the end of the scale at %d", (bmi, position) => {
    expect(bmiScalePosition(bmi)).toBe(position);
  });

  it("places the BMI as displayed (2 dp), so the marker sits on the edge its category starts at", () => {
    // 24.996 is shown as 25.00 and reads Overweight: the marker is exactly on the 25 edge.
    expect(bmiScalePosition(24.996)).toBe(bmiScalePosition(25));
    expect(bmiScalePosition(24.994)).toBeLessThan(bmiScalePosition(25));
  });
});

describe("BMI scale bands", () => {
  // Worked by hand: the scale runs 28 BMI points from 14, so BMI 18.5 is 4.5/28 along it.
  const expectBands = (
    bands: readonly { category: string; start: number; end: number }[],
    expected: [string, number, number][],
  ) => {
    expect(bands.map((band) => band.category)).toEqual(expected.map(([category]) => category));
    bands.forEach((band, i) => {
      expect(band.start).toBeCloseTo(expected[i]![1], 9);
      expect(band.end).toBeCloseTo(expected[i]![2], 9);
    });
  };

  it("lays the WHO categories along the scale at their cut-offs, the outer ones running to the ends", () => {
    expectBands(bmiScaleBands().who, [
      ["Underweight", 0, 4.5 / 28],
      ["Normal", 4.5 / 28, 11 / 28],
      ["Overweight", 11 / 28, 16 / 28],
      ["Obese I", 16 / 28, 21 / 28],
      ["Obese II", 21 / 28, 26 / 28],
      ["Obese III", 26 / 28, 1],
    ]);
  });

  it("lays the Asian categories along the scale at their cut-offs, the outer ones running to the ends", () => {
    expectBands(bmiScaleBands().asian, [
      ["Underweight", 0, 4.5 / 28],
      ["Normal", 4.5 / 28, 9 / 28],
      ["Overweight", 9 / 28, 11 / 28],
      ["Obese I", 11 / 28, 16 / 28],
      ["Obese II", 16 / 28, 1],
    ]);
  });
});
