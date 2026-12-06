import { describe, expect, it } from "vitest";
import { formatFinishTime, paceReport, pacePerMiToPerKm, raceShares } from "./conversions";

describe("pace report", () => {
  it("lists 5K, 10K, half marathon and marathon in that order", () => {
    expect(paceReport(300).map((finish) => finish.race)).toEqual(["5K", "10K", "Half marathon", "Marathon"]);
  });

  it("gives each race's finish time in seconds at the official distances", () => {
    const seconds = paceReport(300).map((finish) => finish.seconds); // 5:00 /km
    expect(seconds[0]).toBeCloseTo(1500, 9);
    expect(seconds[1]).toBeCloseTo(3000, 9);
    expect(seconds[2]).toBeCloseTo(6329.25, 9);
    expect(seconds[3]).toBeCloseTo(12658.5, 9);
  });

  it("uses the full-precision pace, not the rounded one shown", () => {
    // 8:00 /mi is shown as 4:58 /km, but 4:58 × 5 would give 24:50.
    const seconds = paceReport(pacePerMiToPerKm(480)).map((finish) => finish.seconds);
    expect(seconds[0]).toBeCloseTo(1491.290861, 6);
    expect(seconds[1]).toBeCloseTo(2982.581723, 6);
    expect(seconds[2]).toBeCloseTo(6292.50179, 5);
    expect(seconds[3]).toBeCloseTo(12585.003579, 6);
  });
});

describe("race shares", () => {
  it("gives each race's distance as a share of the marathon's, the longest, in race order", () => {
    const shares = raceShares();
    expect(shares.map((entry) => entry.race)).toEqual(["5K", "10K", "Half marathon", "Marathon"]);
    expect(shares[0]!.share).toBeCloseTo(0.118497, 6); // 5 / 42.195
    expect(shares[1]!.share).toBeCloseTo(0.236995, 6);
    expect(shares[2]!.share).toBeCloseTo(0.5, 9);
    expect(shares[3]!.share).toBe(1);
  });
});

describe("finish time format", () => {
  it("shows m:ss under an hour, seconds padded", () => {
    expect(formatFinishTime(1491.290861)).toBe("24:51");
    expect(formatFinishTime(305)).toBe("5:05");
    expect(formatFinishTime(59)).toBe("0:59");
    expect(formatFinishTime(3599)).toBe("59:59");
  });

  it("shows h:mm:ss from exactly one hour", () => {
    expect(formatFinishTime(3600)).toBe("1:00:00");
    expect(formatFinishTime(6292.50179)).toBe("1:44:53");
    expect(formatFinishTime(12585.003579)).toBe("3:29:45");
  });

  it("rounds to the nearest second, half up, carrying across the hour", () => {
    expect(formatFinishTime(3599.4)).toBe("59:59");
    expect(formatFinishTime(3599.5)).toBe("1:00:00");
    expect(formatFinishTime(12658.5)).toBe("3:30:59");
    expect(formatFinishTime(59.5)).toBe("1:00");
  });

  it("keeps counting hours past 24, with no days", () => {
    expect(formatFinishTime(94320)).toBe("26:12:00");
    expect(formatFinishTime(360000)).toBe("100:00:00");
  });
});
