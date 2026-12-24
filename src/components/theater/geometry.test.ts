import { describe, it, expect, afterEach } from "vitest";
import { SCREEN, SCREEN_CENTER_Y, setScreen, eyeOf, viewMetrics, rowZ, rowFloor, columnX } from "./geometry";

afterEach(() => setScreen(17, 16 / 9));

describe("setScreen", () => {
  it("resizes the screen and moves its centre", () => {
    setScreen(19.5, 1.85);
    expect(SCREEN.width).toBe(19.5);
    expect(SCREEN.height).toBeCloseTo(19.5 / 1.85, 5);
    expect(SCREEN_CENTER_Y).toBeCloseTo(SCREEN.bottom + SCREEN.height / 2, 5);
  });
  it("a bigger screen fills more of the view from the same seat", () => {
    const seat: [number, number, number] = [0, rowFloor(6), rowZ(6)];
    setScreen(14.5, 16 / 9);
    const small = viewMetrics(seat).width;
    setScreen(19.5, 1.85);
    const large = viewMetrics(seat).width;
    expect(large).toBeGreaterThan(small);
  });
});

describe("hall geometry", () => {
  it("rows climb away from the screen", () => {
    expect(rowZ(5)).toBeGreaterThan(rowZ(4));
    expect(rowFloor(5)).toBeGreaterThan(rowFloor(4));
  });
  it("eyes sit above the seat and the grid is symmetric", () => {
    expect(eyeOf([0, 2, 10])[1]).toBeGreaterThan(2);
    expect(columnX(1)).toBeCloseTo(-columnX(22), 5);
  });
});
