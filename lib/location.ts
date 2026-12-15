import { z } from "zod";

export const coordinates = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) });
export const locationSchema = coordinates.extend({
  name: z.string().trim().min(1).max(180),
  address: z.string().trim().min(1).max(300),
  region: z.string().max(180).optional(),
  kind: z.string().max(40).optional(),
});
export type Coordinates = z.infer<typeof coordinates>;
export type Location = z.infer<typeof locationSchema>;
export const radii = [500, 1000, 1500, 2000] as const;
export type Radius = typeof radii[number];

export function readCoordinates(params: URLSearchParams) {
  const read = (key: string) => {
    const value = params.get(key)?.trim();
    return value && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) ? Number(value) : NaN;
  };
  return coordinates.safeParse({ lat: read("lat"), lon: read("lon") });
}

export function distance(a: Coordinates, b: Coordinates) {
  const rad = Math.PI / 180;
  const value = Math.sin((b.lat - a.lat) * rad / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lon - a.lon) * rad / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, value))));
}

export const vellore: Location = { name: "Vellore", address: "Vellore, Tamil Nadu, India", region: "Vellore · Tamil Nadu · India", lat: 12.9165, lon: 79.1325 };
export function locationUrl(location: Location, page = "/dashboard") {
  return page + "?" + new URLSearchParams({
    lat: String(location.lat), lon: String(location.lon), name: location.name, address: location.address,
    ...(location.region ? { region: location.region } : {}),
  });
}
export function locationFromParams(params: URLSearchParams) {
  const position = readCoordinates(params);
  if (!position.success) return null;
  const label = `${position.data.lat.toFixed(4)}, ${position.data.lon.toFixed(4)}`;
  const result = locationSchema.safeParse({
    ...position.data, name: params.get("name") || label, address: params.get("address") || label,
    region: params.get("region") || undefined,
  });
  return result.success ? result.data : null;
}
export const locationId = ({ lat, lon }: Coordinates) => `${lat.toFixed(5)},${lon.toFixed(5)}`;
