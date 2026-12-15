import { z } from "zod";
import { coordinates, distance, type Coordinates, type Radius } from "../location";
import { amenityTags, classifyAmenity, summarizeAmenities, type Amenity } from "./amenities";
import { overpassWalkability } from "./overpass";
import { photonCollection } from "./photon";
import { endpoint, jsonRequest, malformed, ProviderError } from "./request";
import { limited } from "./service";

const maxResults = 50;
const tagFilters = Object.entries(amenityTags)
  .flatMap(([tag, values]) => Object.keys(values).map(value => `${tag}:${value}`));
const feature = z.object({
  geometry: z.object({
    type: z.literal("Point"),
    coordinates: z.tuple([coordinates.shape.lon, coordinates.shape.lat]),
  }),
  properties: z.object({
    osm_type: z.enum(["N", "W", "R"]), osm_id: z.number().int().positive(),
    osm_key: z.string(), osm_value: z.string(), name: z.string().nullish(),
  }),
});

export async function photonWalkability(position: Coordinates, radius: Radius, retry = true) {
  const url = endpoint("https://photon.komoot.io/reverse", {
    ...position, radius: radius / 1000, limit: maxResults, lang: "en",
  });
  for (const filter of tagFilters) url.searchParams.append("osm_tag", filter);
  const load = () => {
    limited("photon-upstream", 45);
    return jsonRequest(url, {}, 7000);
  };
  let response;
  try { response = await load(); }
  catch (error) {
    if (!retry || !(error instanceof ProviderError) || (error.code !== "upstream" && error.code !== "timeout")) throw error;
    await new Promise(resolve => setTimeout(resolve, 450 + Math.floor(Math.random() * 200)));
    response = await load();
  }
  const data = photonCollection.safeParse(response);
  if (!data.success) throw malformed();

  const items: Amenity[] = [];
  for (const item of data.data.features) {
    const parsed = feature.safeParse(item);
    if (!parsed.success) throw malformed();
    const { geometry, properties } = parsed.data;
    const [lon, lat] = geometry.coordinates;
    const classification = classifyAmenity({ [properties.osm_key]: properties.osm_value });
    if (!classification) continue;
    const meters = distance(position, { lat, lon });
    if (meters > radius) continue;
    items.push({ lat, lon, ...classification, id: `${properties.osm_type}/${properties.osm_id}`,
      name: properties.name?.trim() ?? "", distance: meters });
  }
  return summarizeAmenities(items, radius, "photon", null, data.data.features.length >= maxResults);
}

export const walkabilityProvider = () => process.env.ENVORA_WALKABILITY_PROVIDER === "overpass" ? "overpass" : "photon";

export async function walkability(position: Coordinates, radius: Radius) {
  if (walkabilityProvider() === "photon") return photonWalkability(position, radius);
  try {
    const result = await overpassWalkability(position, radius);
    if (result.osmTime && Date.now() - Date.parse(result.osmTime) > 7 * 86400000)
      throw new ProviderError("unavailable", "The Overpass snapshot is more than seven days old.");
    return result;
  } catch (error) {
    if (!(error instanceof ProviderError)) throw error;
    return photonWalkability(position, radius, false);
  }
}
