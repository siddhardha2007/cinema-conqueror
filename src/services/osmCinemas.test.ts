import { describe, it, expect, vi, afterEach } from "vitest";
import { demoShowtimes, fetchRealCinemas } from "./osmCinemas";

afterEach(() => vi.unstubAllGlobals());

describe("demoShowtimes", () => {
  it("is stable for the same cinema and movie", () => {
    expect(demoShowtimes("osm-n1", "2")).toEqual(demoShowtimes("osm-n1", "2"));
    expect(demoShowtimes("osm-n1", "2")).not.toEqual(demoShowtimes("osm-n2", "2"));
  });
});

describe("fetchRealCinemas", () => {
  it("returns named cinemas nearest first and ignores unnamed ones", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ elements: [
      { type: "node", id: 1, lat: 17.80, lon: 83.30, tags: { name: "Far" } },
      { type: "node", id: 2, lat: 17.7240, lon: 83.3020, tags: { name: "Near", "addr:street": "Beach Rd" } },
      { type: "way", id: 3, center: { lat: 17.75, lon: 83.31 }, tags: { name: "Middle" } },
      { type: "node", id: 4, lat: 17.72, lon: 83.30, tags: {} },
    ] }) }));
    const list = await fetchRealCinemas(17.7231, 83.3013, "2");
    expect(list.map(t => t.name)).toEqual(["Near", "Middle", "Far"]);
    expect(list[0].location).toBe("Beach Rd");
    expect(list[0].showtimes.length).toBeGreaterThan(0);
    expect(list[0].rating).toBe(0);
  });
  it("tries the next server when one fails, then throws if all fail", async () => {
    const f = vi.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValue({ ok: true, json: async () => ({ elements: [
      { type: "node", id: 1, lat: 1, lon: 1, tags: { name: "A" } },
      { type: "node", id: 2, lat: 1, lon: 1, tags: { name: "B" } },
      { type: "node", id: 3, lat: 1, lon: 1, tags: { name: "C" } }] }) });
    vi.stubGlobal("fetch", f);
    expect(await fetchRealCinemas(1, 1)).toHaveLength(3);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    await expect(fetchRealCinemas(1, 1)).rejects.toThrow();
  });
});
