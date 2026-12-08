import { describe, it, expect } from "vitest";
import { seeded } from "./seeded";

describe("seeded", () => {
  it("gives the same sequence for the same seed", () => {
    const a = seeded("show-1"), b = seeded("show-1");
    expect(Array.from({ length: 5 }, a)).toEqual(Array.from({ length: 5 }, b));
  });
  it("differs between seeds and stays in [0, 1)", () => {
    const a = seeded("x"), b = seeded("y");
    expect(a()).not.toBe(b());
    const r = seeded("range");
    for (let i = 0; i < 1000; i++) { const v = r(); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
  });
});
