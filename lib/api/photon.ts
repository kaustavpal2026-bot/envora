import { z } from "zod";
import { coordinates, locationSchema, type Location } from "../location";
import { endpoint, jsonRequest, malformed } from "./request";
import { limited } from "./service";

const field = z.string().trim().nullish();
const properties = z.object({
  name: field, type: field, city: field, county: field, district: field, locality: field,
  street: field, housenumber: field, postcode: field, state: field, country: field,
});
const feature = z.object({
  geometry: z.object({
    type: z.literal("Point"),
    coordinates: z.tuple([coordinates.shape.lon, coordinates.shape.lat]),
  }),
  properties,
});
export const photonCollection = z.object({ type: z.literal("FeatureCollection"), features: z.array(z.unknown()) });

function unique(values: (string | null | undefined)[]) {
  const seen = new Set<string>();
  return values.filter((value): value is string => {
    const key = value?.toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function photon(query: string): Promise<Location[]> {
  limited("photon-upstream", 45);
  const url = endpoint("https://photon.komoot.io/api/", { q: query, limit: 6, lang: "en" });
  const raw = photonCollection.safeParse(await jsonRequest(url, {}, 7000));
  if (!raw.success) throw malformed();
  const locations: Location[] = [];
  for (const item of raw.data.features) {
    const parsed = feature.safeParse(item);
    if (!parsed.success) continue;
    const { geometry, properties: place } = parsed.data;
    const [lon, lat] = geometry.coordinates;
    const street = unique([place.housenumber, place.street]).join(" ");
    const name = place.name || street || place.postcode || place.locality || place.district || place.city || place.county;
    if (!name) continue;
    const address = unique([name, street, place.locality, place.district, place.city, place.county, place.state, place.postcode, place.country]).join(", ");
    const region = unique([place.city || place.county, place.state, place.country]).join(" · ");
    const result = locationSchema.safeParse({
      lat, lon, name: name.slice(0, 180), address: address.slice(0, 300),
      region: region ? region.slice(0, 180) : undefined, kind: place.type?.slice(0, 40) || undefined,
    });
    if (result.success) locations.push(result.data);
  }
  if (raw.data.features.length && !locations.length) throw malformed();
  return locations;
}
