import { describe, it, expect, vi, afterEach } from "vitest";
import { searchPlace } from "./geocode";

afterEach(() => vi.unstubAllGlobals());

describe("searchPlace", () => {
  it("returns the first match as numbers", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => [{ lat: "17.6868", lon: "83.2185", display_name: "Visakhapatnam, India" }] }));
    expect(await searchPlace("Vizag")).toEqual({ lat: 17.6868, lng: 83.2185, name: "Visakhapatnam, India" });
  });
  it("returns null for no match or a too-short query without calling the network", async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, json: async () => [] });
    vi.stubGlobal("fetch", f);
    expect(await searchPlace("zzzz")).toBeNull();
    expect(await searchPlace(" a ")).toBeNull();
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("throws when the service errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 429 }));
    await expect(searchPlace("Hyderabad")).rejects.toThrow("429");
  });
});
