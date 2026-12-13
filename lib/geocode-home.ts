// The one lookup that turns a typed home address into a map point, done in the
// browser with a single request to OpenStreetMap's Nominatim. Only the point is
// kept (on this phone); the address itself is never stored.
import type { Point } from "./picker/geo";
import type { Area } from "./schema";

interface NominatimRow {
  lat: string;
  lon: string;
  address?: Record<string, string>;
}

export async function geocodeAddress(query: string, within: Pick<Area, "box" | "wideName" | "wideSaid">): Promise<{ point: Point; area: string } | null> {
  const url = `https://nominatim.openstreetmap.org/search?${new URLSearchParams({
    q: query,
    format: "jsonv2",
    limit: "1",
    countrycodes: "us",
    addressdetails: "1",
    // left, top, right, bottom: the area's own box, so the same street name in another town is not found
    viewbox: `${within.box.west},${within.box.north},${within.box.east},${within.box.south}`,
    bounded: "1",
  })}`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`lookup failed (${res.status})`);
  const rows = (await res.json()) as NominatimRow[];
  const row = rows[0];
  if (!row) return null;
  const a = row.address ?? {};
  return {
    // Four decimals is about 11 meters: plenty for drive estimates.
    point: { lat: Number(Number(row.lat).toFixed(4)), lng: Number(Number(row.lon).toFixed(4)) },
    area: a.city ?? a.town ?? a.village ?? a.suburb ?? a.county ?? within.wideSaid ?? within.wideName,
  };
}

export function currentPosition(): Promise<Point | null> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: Number(pos.coords.latitude.toFixed(4)), lng: Number(pos.coords.longitude.toFixed(4)) }),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 10 * 60_000 },
    );
  });
}
