import { z } from "zod";
import { coordinates, distance, type Coordinates, type Radius } from "../location";
import { amenityTags, classifyAmenity, summarizeAmenities, type Amenity } from "./amenities";
import { jsonRequest, malformed, ProviderError } from "./request";

const element = z.object({
  type: z.enum(["node", "way", "relation"]), id: z.number().int().positive(),
  lat: coordinates.shape.lat.optional(), lon: coordinates.shape.lon.optional(),
  center: coordinates.optional(), tags: z.record(z.string(), z.string()).optional(),
});
const response = z.object({ elements: z.array(element), remark: z.string().optional(),
  osm3s: z.object({ timestamp_osm_base: z.string().optional() }).optional() });

export function overpassQuery({ lat, lon }: Coordinates, radius: Radius) {
  const filters = Object.entries(amenityTags).map(([key, values]) =>
    `nwr["${key}"~"^(${Object.keys(values).join("|")})$"](around:${radius},${lat},${lon});`);
  return `[out:json][timeout:12][maxsize:33554432];(${filters.join("")});out center;`;
}

export async function overpassWalkability(position: Coordinates, radius: Radius) {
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
  return summarizeAmenities(raw, radius, "overpass", data.osm3s?.timestamp_osm_base ?? null);
}
