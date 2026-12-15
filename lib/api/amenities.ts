import { distance, type Coordinates, type Radius } from "../location";
import { categories, walkScore, type Category } from "../scoring";

export const amenityTags = {
  shop: { supermarket: "grocery", grocery: "grocery", convenience: "grocery", greengrocer: "grocery" },
  highway: { bus_stop: "transport" },
  railway: { station: "transport", halt: "transport", tram_stop: "transport", subway_entrance: "transport", platform: "transport" },
  public_transport: { platform: "transport", station: "transport" },
  leisure: { park: "recreation", playground: "recreation", recreation_ground: "recreation" },
  healthcare: { hospital: "health", clinic: "health", pharmacy: "health", doctor: "health" },
  amenity: { restaurant: "dining", cafe: "dining", fast_food: "dining", hospital: "health", clinic: "health",
    doctors: "health", pharmacy: "health", school: "education", college: "education", university: "education",
    kindergarten: "education", bus_station: "transport", bank: "services", atm: "services", post_office: "services",
    library: "services", police: "services", community_centre: "services" },
} satisfies Record<string, Record<string, Category>>;
const dictionaries: Record<string, Record<string, Category>> = amenityTags;
export function classifyAmenity(values: Record<string, string>) {
  for (const [key, map] of Object.entries(dictionaries)) {
    const category = Object.hasOwn(map, values[key]) ? map[values[key]] : undefined;
    if (category) return { category, kind: values[key].replaceAll("_", " ") };
  }
  return null;
}

export type Amenity = Coordinates & { id: string; name: string; category: Category; kind: string; distance: number };

export function deduplicate(items: Amenity[]) {
  const result: Amenity[] = [];
  const ids = new Set<string>();
  const named = new Map<string, Amenity[]>();
  for (const item of items.toSorted((a, b) => a.distance - b.distance)) {
    if (ids.has(item.id)) continue;
    ids.add(item.id);
    const name = item.name.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
    const key = `${item.category}:${name}`;
    const candidates = name ? named.get(key) ?? [] : [];
    if (candidates.some(other => distance(item, other) <= 30)) continue;
    if (name) named.set(key, [...candidates, item]);
    result.push(item);
  }
  return result;
}

export function summarizeAmenities(raw: Amenity[], radius: Radius, source: "overpass" | "photon", osmTime: string | null = null, capped = false) {
  const amenities = deduplicate(raw);
  const summary = categories.map(category => {
    const items = amenities.filter(item => item.category === category);
    return { category, count: items.length, nearest: items[0]?.distance ?? null };
  });
  return { amenities, summary, total: amenities.length, radius, source, osmTime, capped,
    score: source === "photon" && !amenities.length ? null : walkScore(amenities) };
}
