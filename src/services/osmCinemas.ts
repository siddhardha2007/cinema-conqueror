import type { Theater, Showtime } from "./theaterService";
import { seeded } from "@/lib/seeded";
import { inferScreenSize } from "@/data/screenSize";

/**
 * Real cinemas near a point, from OpenStreetMap (Overpass API). Free, no API key.
 * OpenStreetMap lists cinemas but not showtimes, so showtimes are generated (clearly a demo).
 */
const ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

interface OsmElement {
  id: number;
  type: "node" | "way" | "relation";
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

const km = (lat1: number, lng1: number, lat2: number, lng2: number) => {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 +
    Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lng2 - lng1) * r) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

async function query(lat: number, lng: number, radiusM: number): Promise<OsmElement[]> {
  const q = `[out:json][timeout:20];(nwr["amenity"="cinema"](around:${radiusM},${lat},${lng}););out center tags 60;`;
  let lastError: unknown;
  for (const url of ENDPOINTS) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 15000);
      const res = await fetch(url, {
        method: "POST",
        body: "data=" + encodeURIComponent(q),
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`Overpass ${res.status}`);
      const json = await res.json();
      return json.elements ?? [];
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError;
}

const address = (t: Record<string, string>) =>
  [t["addr:housenumber"], t["addr:street"], t["addr:suburb"] || t["addr:neighbourhood"], t["addr:city"] || t["addr:district"]]
    .filter(Boolean).join(", ");

/** Demo showtimes: the same for a given cinema + movie every time. */
export function demoShowtimes(theaterId: string, movieId: string): Showtime[] {
  const rnd = seeded(`${theaterId}|${movieId}`);
  const slots = ["09:30 AM", "12:45 PM", "04:00 PM", "07:15 PM", "10:30 PM"];
  const types = ["2D", "2D", "2D", "3D", "IMAX"];
  return slots.map((time, i) => ({
    id: `${theaterId}-${movieId}-${i}`,
    time,
    type: types[Math.floor(rnd() * types.length)],
    price: Math.round((130 + rnd() * 60) * (time.includes("PM") && !time.startsWith("09") ? 1.25 : 1) / 10) * 10,
    availableSeats: 40 + Math.floor(rnd() * 140),
    movieId,
  }));
}

export async function fetchRealCinemas(lat: number, lng: number, movieId?: string): Promise<Theater[]> {
  let elements: OsmElement[] = [];
  for (const radius of [10000, 25000, 50000]) {
    elements = (await query(lat, lng, radius)).filter(e => e.tags?.name || e.tags?.brand || e.tags?.operator);
    if (elements.length >= 3) break;
  }

  return elements
    .map(e => {
      const t = e.tags!;
      const clat = e.lat ?? e.center?.lat;
      const clng = e.lon ?? e.center?.lon;
      if (clat == null || clng == null) return null;
      const id = `osm-${e.type[0]}${e.id}`;
      const amenities = ["Online Booking"];
      if (t.wheelchair === "yes") amenities.push("Wheelchair Accessible");
      if (t.air_conditioning === "yes") amenities.push("AC");
      if (t.parking === "yes" || t["parking:fee"]) amenities.push("Parking");
      const theater: Theater & { _km: number } = {
        id,
        name: t.name || t.brand || t.operator,
        location: address(t) || `${clat.toFixed(3)}, ${clng.toFixed(3)}`,
        distance: `${km(lat, lng, clat, clng).toFixed(1)} km`,
        rating: 0, // OpenStreetMap has no ratings; the UI hides the badge
        amenities,
        showtimes: movieId ? demoShowtimes(id, movieId) : [],
        coordinates: { lat: clat, lng: clng },
        screenSize: inferScreenSize(t.name || t.brand || t.operator || "", parseInt(t.screen, 10) || undefined),
        phone: t.phone || t["contact:phone"],
        website: t.website || t["contact:website"],
        _km: km(lat, lng, clat, clng),
      };
      return theater;
    })
    .filter((x): x is Theater & { _km: number } => x !== null)
    .sort((a, b) => a._km - b._km)
    .slice(0, 12)
    .map(({ _km, ...rest }) => rest);
}
