import { describe, it, expect } from "vitest";
import { inferScreenSize, SCREEN_SIZES } from "./screenSize";

describe("inferScreenSize", () => {
  it("big-format brands get a large screen", () => {
    expect(inferScreenSize("PVR IMAX Orion Mall")).toBe("large");
    expect(inferScreenSize("Dolby Cinema Hall")).toBe("large");
  });
  it("multiplexes and many-screen sites get a compact screen", () => {
    expect(inferScreenSize("INOX Chitralaya Mall")).toBe("compact");
    expect(inferScreenSize("Some Hall", 6)).toBe("compact");
  });
  it("single-screen theatres get the standard screen", () => {
    expect(inferScreenSize("Sri Venkateswara Theatre")).toBe("standard");
    expect(inferScreenSize("Natraj Theater", 1)).toBe("standard");
  });
  it("sizes grow from compact to large and fit in the hall", () => {
    expect(SCREEN_SIZES.compact.width).toBeLessThan(SCREEN_SIZES.standard.width);
    expect(SCREEN_SIZES.standard.width).toBeLessThan(SCREEN_SIZES.large.width);
    expect(SCREEN_SIZES.large.width).toBeLessThan(22);
  });
});
