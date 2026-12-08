import { describe, it, expect, vi, beforeEach } from "vitest";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { claimSeats, holdSeats, fetchTakenSeats, showKey, SeatTakenError } from "./seatInventory";

beforeEach(() => { rpc.mockClear(); });

describe("showKey", () => {
  it("identifies a show by movie, cinema, time and day", () => {
    expect(showKey("2", "osm-n1", "07:15 PM", new Date("2026-12-08T10:00:00Z"))).toBe("2|osm-n1|07:15 PM|2026-12-08");
  });
});

describe("claimSeats", () => {
  it("claims", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await expect(claimSeats("k", ["A1"])).resolves.toBe("claimed");
  });
  it("throws SeatTakenError on a unique violation", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "23505", message: "seat_taken" } });
    await expect(claimSeats("k", ["A1"])).rejects.toBeInstanceOf(SeatTakenError);
  });
  it("skips quietly when the functions are not deployed", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "Could not find the function" } });
    await expect(claimSeats("k", ["A1"])).resolves.toBe("skipped");
  });
  it("surfaces other errors", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "boom" } });
    await expect(claimSeats("k", ["A1"])).rejects.toThrow("boom");
  });
});

describe("holdSeats", () => {
  it("returns when the hold ends", async () => {
    rpc.mockResolvedValue({ data: "2026-12-08T10:08:00Z", error: null });
    await expect(holdSeats("k", ["A1"])).resolves.toBe(Date.parse("2026-12-08T10:08:00Z"));
  });
  it("returns null for guests and when there is no backend", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "28000", message: "not_authenticated" } });
    await expect(holdSeats("k", ["A1"])).resolves.toBeNull();
    rpc.mockResolvedValue({ data: null, error: { code: "42883", message: "function does not exist" } });
    await expect(holdSeats("k", ["A1"])).resolves.toBeNull();
    rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "permission denied for function hold_seats" } });
    await expect(holdSeats("k", ["A1"])).resolves.toBeNull();
    rpc.mockResolvedValue({ data: null, error: { message: "Failed to fetch" } });
    await expect(holdSeats("k", ["A1"])).resolves.toBeNull();
  });
  it("throws SeatTakenError when someone else has the seat", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "23505", message: "seat_taken" } });
    await expect(holdSeats("k", ["A1"])).rejects.toBeInstanceOf(SeatTakenError);
  });
});

describe("fetchTakenSeats", () => {
  it("returns the list, or [] on any failure", async () => {
    rpc.mockResolvedValue({ data: ["A1", "B2"], error: null });
    await expect(fetchTakenSeats("k")).resolves.toEqual(["A1", "B2"]);
    rpc.mockResolvedValue({ data: null, error: { message: "x" } });
    await expect(fetchTakenSeats("k")).resolves.toEqual([]);
  });
  it("returns [] when the network call throws", async () => {
    rpc.mockImplementation(() => { throw new Error("network"); });
    await expect(fetchTakenSeats("k")).resolves.toEqual([]);
  });
});
