import { describe, expect, it } from "vitest";
import { scrollScaleGlow } from "./scroll-scale";

// An 800 px screen over a 2800 px page: 2000 px of scrolling. The glow is 16% of the screen
// (128 px) and travels between 4% (32 px) and 96% (768 px) of it.
const screen = { viewportHeight: 800, scrollHeight: 2800 };

describe("scroll scale glow", () => {
  it("sits near the top of the ruler at the top of the page", () => {
    expect(scrollScaleGlow({ ...screen, scrollY: 0 })).toEqual({ top: 32, height: 128, groove: 2 });
  });

  it("sits near the bottom of the ruler at the end of the page", () => {
    // Its bottom edge is at 768 px; its centre at 704 px, in the groove from 680 to 720 px.
    expect(scrollScaleGlow({ ...screen, scrollY: 2000 })).toEqual({ top: 640, height: 128, groove: 17 });
  });

  it("moves in step with the scroll in between", () => {
    expect(scrollScaleGlow({ ...screen, scrollY: 1000 })).toEqual({ top: 336, height: 128, groove: 10 });
  });

  it("stays at the ends when the page bounces past them", () => {
    expect(scrollScaleGlow({ ...screen, scrollY: -60 }).top).toBe(32);
    expect(scrollScaleGlow({ ...screen, scrollY: 2090 }).top).toBe(640);
  });

  it("rests at the top on a page too short to scroll", () => {
    expect(scrollScaleGlow({ viewportHeight: 800, scrollHeight: 800, scrollY: 0 }).top).toBe(32);
  });
});
