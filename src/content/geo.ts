/** City search via the free Open-Meteo geocoding API (no key needed). */

export interface Place {
  name: string;
  admin?: string;
  country?: string;
  cc: string;
  lat: number;
  lon: number;
  tz: string;
}

interface OpenMeteoResult {
  name: string;
  latitude: number;
  longitude: number;
  timezone?: string;
  country?: string;
  country_code?: string;
  admin1?: string;
}

export async function searchPlaces(query: string, lang: string, count = 10): Promise<Place[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=${count}&language=${encodeURIComponent(lang)}&format=json`;
  const res = await fetch(url, { cf: { cacheTtl: 7 * 86_400, cacheEverything: true } } as RequestInit);
  if (!res.ok) return [];
  const body = (await res.json()) as { results?: OpenMeteoResult[] };
  return (body.results ?? [])
    .filter((r) => r.timezone)
    .map((r) => ({
      name: r.name,
      admin: r.admin1,
      country: r.country,
      cc: (r.country_code ?? "").toUpperCase(),
      lat: Math.round(r.latitude * 1e4) / 1e4,
      lon: Math.round(r.longitude * 1e4) / 1e4,
      tz: r.timezone!,
    }));
}

export const placeLabel = (p: Place) =>
  [p.name, p.admin && p.admin !== p.name ? p.admin : null, p.country].filter(Boolean).join(", ");

/**
 * Autocomplete values carry the resolved place so we don't geocode twice:
 * "geo:<lat>;<lon>;<tz>;<cc>;<name>" (max 100 chars).
 */
export function encodePlace(p: Place): string {
  const head = `geo:${p.lat};${p.lon};${p.tz};${p.cc};`;
  return head + p.name.replace(/;/g, ",").slice(0, 100 - head.length);
}

export function decodePlace(value: string): Place | null {
  if (!value.startsWith("geo:")) return null;
  const [lat, lon, tz, cc, ...rest] = value.slice(4).split(";");
  const place = { lat: Number(lat), lon: Number(lon), tz: tz ?? "", cc: cc ?? "", name: rest.join(";") };
  if (!Number.isFinite(place.lat) || !Number.isFinite(place.lon) || !place.tz || !place.name) return null;
  return place;
}

/** Resolve an option value: an encoded autocomplete pick, or free text geocoded to the best match. */
export async function resolvePlace(value: string, lang: string): Promise<Place | null> {
  return decodePlace(value) ?? (await searchPlaces(value, lang, 1))[0] ?? null;
}
