import { z } from "zod";
import { coordinates, type Location } from "../location";
import { endpoint, jsonRequest, malformed, ProviderError } from "./request";

const response = z.object({ results: z.array(z.object({
  formatted: z.string().trim().min(1).max(300),
  geometry: coordinates.extend({ lng: coordinates.shape.lon }).omit({ lon: true }),
  components: z.record(z.string(), z.unknown()).optional(),
})) });

export async function geocode(query: string, key = process.env.OPENCAGE_API_KEY): Promise<Location[]> {
  if (!key) throw new ProviderError("credentials", "Address search needs an OpenCage key. You can analyze coordinates now.");
  const parsed = response.safeParse(await jsonRequest(endpoint("https://api.opencagedata.com/geocode/v1/json", {
    q: query, key, limit: 6, no_annotations: 1, no_record: 1, language: "en",
  })));
  if (!parsed.success) throw malformed();
  return parsed.data.results.map(({ geometry, formatted, components = {} }) => {
    const city = components.city ?? components.town ?? components.village ?? components.municipality;
    const region = [...new Set([city, components.state, components.country].filter((item): item is string => typeof item === "string"))].join(" · ");
    return { lat: geometry.lat, lon: geometry.lng, name: formatted.split(",")[0].trim().slice(0, 180) || formatted.slice(0, 180),
      address: formatted, ...(region ? { region: region.slice(0, 180) } : {}) };
  });
}
