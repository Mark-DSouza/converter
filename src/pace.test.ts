import { describe, expect, it } from "vitest";
import { formatPace, paceFromText, pacePerKmToPerMi, pacePerMiToPerKm } from "./conversions";

describe("reading a pace typed as minutes and seconds", () => {
  it("reads both fields into total seconds", () => {
    expect(paceFromText("4", "58")).toBe(298);
    expect(paceFromText("8", "05")).toBe(485);
  });

  it("treats an empty field as absent, so minutes only or seconds only is enough", () => {
    expect(paceFromText("5", "")).toBe(300);
    expect(paceFromText("", "90")).toBe(90);
    expect(paceFromText(" ", "90")).toBe(90);
  });

  it("adds up seconds of 60 or more", () => {
    expect(paceFromText("8", "75")).toBe(555); // 9:15
  });

  it("accepts decimal minutes and a comma separator", () => {
    expect(paceFromText("8.5", "")).toBe(510); // 8:30
    expect(paceFromText("8,5", "")).toBe(510);
    expect(paceFromText("4", "30,5")).toBe(270.5);
  });

  it("accepts zero in one field when the other has a value", () => {
    expect(paceFromText("5", "0")).toBe(300);
    expect(paceFromText("0", "45")).toBe(45);
  });

  it("gives no pace when either field is malformed, even if the other is valid", () => {
    expect(paceFromText("1.2.3", "30")).toBeNull();
    expect(paceFromText("5", "abc")).toBeNull();
    expect(paceFromText("5", ".")).toBeNull();
    expect(paceFromText("-5", "30")).toBeNull();
  });

  it("gives no pace when both fields are empty or the total is zero", () => {
    expect(paceFromText("", "")).toBeNull();
    expect(paceFromText("0", "")).toBeNull();
    expect(paceFromText("0", "0")).toBeNull();
  });
});

describe("pace conversion", () => {
  it("converts a pace per mile to a pace per kilometre", () => {
    expect(pacePerMiToPerKm(480)).toBeCloseTo(298.2581723, 6); // 8:00 /mi
  });

  it("converts a pace per kilometre to a pace per mile", () => {
    expect(pacePerKmToPerMi(300)).toBeCloseTo(482.8032, 9); // 5:00 /km
  });
});

describe("showing a pace", () => {
  it("splits into whole minutes and whole seconds, rounded to the nearest second", () => {
    expect(formatPace(298.2581723)).toEqual({ minutes: "4", seconds: "58" });
    expect(formatPace(482.8032)).toEqual({ minutes: "8", seconds: "03" });
    expect(formatPace(298.5)).toEqual({ minutes: "4", seconds: "59" });
  });

  it("always shows seconds as two digits", () => {
    expect(formatPace(305)).toEqual({ minutes: "5", seconds: "05" });
    expect(formatPace(540)).toEqual({ minutes: "9", seconds: "00" });
  });

  it("never shows 60 seconds: rounding up carries into the next minute", () => {
    expect(formatPace(299.6)).toEqual({ minutes: "5", seconds: "00" });
    expect(formatPace(59.5)).toEqual({ minutes: "1", seconds: "00" });
  });

  it("shows paces under a minute and over an hour as plain minutes", () => {
    expect(formatPace(45)).toEqual({ minutes: "0", seconds: "45" });
    expect(formatPace(3725)).toEqual({ minutes: "62", seconds: "05" });
  });
});
