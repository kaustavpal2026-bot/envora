import { z } from "zod";
import { coordinates, distance, type Coordinates } from "../location";
import { earthquakeScore } from "../scoring";
import { endpoint, jsonRequest, malformed, ProviderError } from "./request";

const feature = z.object({ id: z.string(), properties: z.object({
  mag: z.number().nullable(), time: z.number().min(0).max(8640000000000000), place: z.string().nullable(),
}), geometry: z.object({ coordinates: z.tuple([coordinates.shape.lon, coordinates.shape.lat, z.number()]) }) });
const response = z.object({ type: z.literal("FeatureCollection"), features: z.array(feature) });
export const quakeWindow = { years: 10, radiusKm: 200, minMagnitude: 4 };

export async function earthquakes(position: Coordinates, now = new Date()) {
  const end = now.toISOString();
  const start = new Date(now);
  const month = start.getUTCMonth();
  start.setUTCFullYear(start.getUTCFullYear() - quakeWindow.years);
  if (month !== start.getUTCMonth()) start.setUTCDate(0);
  const startTime = start.toISOString();
  const limit = 5000;
  const records = new Map<string, z.infer<typeof feature>>();
  for (let page = 0; page < 4; page++) {
    const parsed = response.safeParse(await jsonRequest(endpoint("https://earthquake.usgs.gov/fdsnws/event/1/query", {
      format: "geojson", eventtype: "earthquake", latitude: position.lat, longitude: position.lon, maxradiuskm: quakeWindow.radiusKm,
      starttime: startTime, endtime: end, minmagnitude: quakeWindow.minMagnitude, limit, offset: page * limit + 1, orderby: "time-asc",
    })));
    if (!parsed.success) throw malformed();
    parsed.data.features.forEach(record => records.set(record.id, record));
    if (parsed.data.features.length < limit) break;
    if (page === 3) throw new ProviderError("unavailable", "The earthquake catalog exceeded the supported query size.");
  }
  const events = Array.from(records.values()).map(record => {
    const [lon, lat] = record.geometry.coordinates;
    return { id: record.id, lat, lon, magnitude: record.properties.mag, time: new Date(record.properties.time).toISOString(),
      place: record.properties.place, distance: distance(position, { lat, lon }) };
  }).sort((a, b) => a.distance - b.distance);
  const measured = events.flatMap(item => item.magnitude === null ? [] : [{ ...item, magnitude: item.magnitude }]);
  const max = measured.reduce<number | null>((value, event) => value === null ? event.magnitude : Math.max(value, event.magnitude), null);
  const yearly = new Map<string, number>();
  for (let year = start.getUTCFullYear(); year <= now.getUTCFullYear(); year++) yearly.set(String(year), 0);
  events.forEach(event => { const year = event.time.slice(0, 4); if (yearly.has(year)) yearly.set(year, (yearly.get(year) ?? 0) + 1); });
  const distribution = ["4–<5", "5–<6", "6–<7", "7+"].map((band, index) => ({
    band, count: measured.filter(event => Math.min(3, Math.floor(event.magnitude) - 4) === index).length,
  }));
  return { events: events.slice(0, 300), count: events.length, max, nearest: events[0]?.distance ?? null, start: startTime, end, ...quakeWindow,
    trend: Array.from(yearly, ([time, count]) => ({ time, count })), distribution,
    score: events.length === measured.length ? earthquakeScore(measured) : null };
}
