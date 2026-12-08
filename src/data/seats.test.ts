import { describe, it, expect } from "vitest";
import { generateSeats } from "./mockData";
import { BASE_PRICE, classPrice, GRID, HALL_ROWS } from "./hallLayout";

describe("hall layout", () => {
  const seats = generateSeats(150, BASE_PRICE, "t");
  it("has 298 seats with unique ids", () => {
    expect(seats).toHaveLength(298);
    expect(new Set(seats.map(s => s.id)).size).toBe(298);
  });
  it("keeps every seat on the column grid", () => {
    for (const s of seats) {
      expect(s.column).toBeGreaterThanOrEqual(1);
      expect(s.column).toBeLessThanOrEqual(GRID.columns);
    }
  });
  it("skips rows I and O", () => {
    const rows = HALL_ROWS.map(r => r.row);
    expect(rows).not.toContain("I");
    expect(rows).not.toContain("O");
  });
  it("prices classes in the ratio Recliner > First Class > Second Class", () => {
    expect(classPrice("vip", 200)).toBeGreaterThan(classPrice("premium", 200));
    expect(classPrice("premium", 200)).toBeGreaterThan(classPrice("regular", 200));
  });
});

describe("generateSeats", () => {
  it("leaves exactly the requested number of seats free", () => {
    const s = generateSeats(120, BASE_PRICE, "a");
    expect(s.filter(x => !x.isBooked)).toHaveLength(120);
  });
  it("is deterministic per show and different between shows", () => {
    const ids = (seed: string) => generateSeats(100, BASE_PRICE, seed).filter(s => s.isBooked).map(s => s.id).join();
    expect(ids("show-A")).toBe(ids("show-A"));
    expect(ids("show-A")).not.toBe(ids("show-B"));
  });
  it("handles everything free and everything sold", () => {
    expect(generateSeats(298, BASE_PRICE, "f").some(s => s.isBooked)).toBe(false);
    expect(generateSeats(0, BASE_PRICE, "f").every(s => s.isBooked)).toBe(true);
  });
});
