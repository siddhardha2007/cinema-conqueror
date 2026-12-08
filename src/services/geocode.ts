export interface Place { lat: number; lng: number; name: string }

/** Finds a place by name (OpenStreetMap Nominatim, free, no key). Returns null when nothing matches. */
export async function searchPlace(query: string): Promise<Place | null> {
  const q = query.trim();
  if (q.length < 2) return null;
  const res = await fetch(
    `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`,
    { headers: { Accept: "application/json" } },
  );
  if (!res.ok) throw new Error(`Place search failed (${res.status})`);
  const rows = (await res.json()) as Array<{ lat: string; lon: string; display_name: string }>;
  if (!rows.length) return null;
  return { lat: parseFloat(rows[0].lat), lng: parseFloat(rows[0].lon), name: rows[0].display_name };
}
