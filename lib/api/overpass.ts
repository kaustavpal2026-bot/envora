import { z } from "zod";
import { coordinates, distance, type Coordinates, type Radius } from "../location";
import { categories, walkScore, type Category } from "../scoring";
import { jsonRequest, malformed, ProviderError } from "./request";

const tags = {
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
const dictionaries: Record<string, Record<string, Category>> = tags;
export function classifyAmenity(values: Record<string, string>) {
  for (const [key, map] of Object.entries(dictionaries)) {
    const category = Object.hasOwn(map, values[key]) ? map[values[key]] : undefined;
    if (category) return { category, kind: values[key].replaceAll("_", " ") };
  }
  return null;
}

const element = z.object({
  type: z.enum(["node", "way", "relation"]), id: z.number().int().positive(),
  lat: coordinates.shape.lat.optional(), lon: coordinates.shape.lon.optional(),
  center: coordinates.optional(), tags: z.record(z.string(), z.string()).optional(),
});
const response = z.object({ elements: z.array(element), remark: z.string().optional(),
  osm3s: z.object({ timestamp_osm_base: z.string().optional() }).optional() });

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

export function overpassQuery({ lat, lon }: Coordinates, radius: Radius) {
  const filters = Object.entries(tags).map(([key, values]) =>
    `nwr["${key}"~"^(${Object.keys(values).join("|")})$"](around:${radius},${lat},${lon});`);
  return `[out:json][timeout:12][maxsize:33554432];(${filters.join("")});out center;`;
}

export async function walkability(position: Coordinates, radius: Radius) {
  const query = overpassQuery(position, radius);
  const fossgis = process.env.ENVORA_OVERPASS_INSTANCE === "fossgis";
  const url = fossgis ? "https://overpass-api.de/api/interpreter" : "https://overpass.private.coffee/api/interpreter";
  const production = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const contact = process.env.ENVORA_CONTACT_URL || (production ? `https://${production}` : "");
  const backup = fossgis ? url : "https://overpass.kumi.systems/api/interpreter";
  const init = { method: "POST", body: new URLSearchParams({ data: query }),
    headers: { "User-Agent": contact ? `Envora/0.1 (+${contact})` : "Envora/0.1 (ADG project, local development)" } };
  async function load(endpoint: string) {
    const data = await jsonRequest(endpoint, init, 14000);
    const parsed = response.safeParse(data);
    if (!parsed.success) throw malformed();
    if (parsed.data.remark) {
      if (/timed?\s*out|timeout/i.test(parsed.data.remark)) throw new ProviderError("timeout", "Overpass timed out.");
      throw new ProviderError("unavailable", "Overpass returned incomplete data.");
    }
    return parsed.data;
  }
  let data;
  try { data = await load(url); }
  catch (error) {
    if (!(error instanceof ProviderError) || !["timeout", "rate-limit", "upstream", "malformed"].includes(error.code) ||
        (error.retryAfter ?? 0) > 2 || (error.code === "rate-limit" && error.retryAfter === undefined)) throw error;
    const backoff = Math.max(600, (error.retryAfter ?? 0) * 1000) + Math.floor(Math.random() * 250);
    await new Promise(resolve => setTimeout(resolve, backoff));
    data = await load(error.code === "rate-limit" ? url : backup);
  }
  const raw: Amenity[] = data.elements.flatMap(item => {
    const point = item.type === "node" ? coordinates.safeParse(item) : coordinates.safeParse(item.center);
    const classification = classifyAmenity(item.tags ?? {});
    if (!classification) return [];
    if (!point.success) throw malformed();
    const meters = distance(position, point.data);
    if (meters > radius) return [];
    return [{ ...point.data, ...classification, id: `${item.type}/${item.id}`, name: item.tags?.name?.trim() ?? "", distance: meters }];
  });
  const amenities = deduplicate(raw);
  const summary = categories.map(category => {
    const items = amenities.filter(item => item.category === category);
    return { category, count: items.length, nearest: items[0]?.distance ?? null };
  });
  return { amenities, summary, total: amenities.length, radius, score: walkScore(amenities), osmTime: data.osm3s?.timestamp_osm_base ?? null };
}
