import { z } from "zod";
import { airQuality } from "@/lib/api/air-quality";
import { walkability, walkabilityProvider } from "@/lib/api/walkability";
import { earthquakes } from "@/lib/api/earthquake";
import { flood, type BaselineLoader } from "@/lib/api/flood";
import { geocode } from "@/lib/api/geocoding";
import { photon } from "@/lib/api/photon";
import { paths, ttl, type Envelope } from "@/lib/api/modules";
import { sharedCache } from "@/lib/api/data-cache";
import { ProviderError } from "@/lib/api/request";
import { cached, failure, limited, status } from "@/lib/api/service";
import { radii, readCoordinates } from "@/lib/location";
import { overall, pillarKeys, type Pillar, type Scores } from "@/lib/scoring";

export const maxDuration = 40;

function reply(result: Envelope<unknown>, geocoder?: "opencage" | "photon") {
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (geocoder) headers.set("X-Envora-Geocoder", geocoder);
  if (result.status === "error" && result.retryAfter) headers.set("Retry-After", String(result.retryAfter));
  return Response.json(result, { status: result.status === "ok" ? 200 : status(result.code), headers });
}

export async function GET(request: Request, { params }: { params: Promise<{ provider: string }> }) {
  try {
    const { provider } = await params;
    const query = new URL(request.url).searchParams;
    const client = (request.headers.get("x-vercel-forwarded-for") ?? "local").split(",")[0].slice(0, 80);
    if (provider === "geocode" || provider === "suggest") {
      const minLength = provider === "suggest" ? 3 : 2;
      const parsed = z.string().trim().min(minLength).max(180).safeParse(query.get("q"));
      if (!parsed.success) throw new ProviderError("invalid", `Enter between ${minLength} and 180 characters.`);
      limited(`${client}:${provider}`, provider === "suggest" ? 24 : 12);
      const text = parsed.data.replace(/\s+/g, " ");
      const key = text.toLowerCase();
      const suggest = () => cached(`photon:${key}`, 21600, false, "photon", () => photon(text));
      if (provider === "suggest" || !process.env.OPENCAGE_API_KEY) return reply(await suggest(), "photon");

      const primary = await cached(`geo:${key}`, 86400, false, "geocode", () => geocode(text));
      if (primary.status === "ok" && primary.data.length) return reply(primary, "opencage");
      const fallback = await suggest();
      if (fallback.status === "error" && primary.status === "ok") return reply(primary, "opencage");
      return reply(fallback, "photon");
    }
    limited(`${client}:data`, 75);
    const key = pillarKeys.find(item => paths[item] === provider);
    if (!key && provider !== "analyze") return Response.json({ message: "Unknown API endpoint." }, { status: 404 });
    const position = readCoordinates(query);
    const rawRadius = query.get("radius") ?? "1000";
    const radius = radii.find(value => String(value) === rawRadius);
    if (!position.success || !radius) throw new ProviderError("invalid", "Enter valid coordinates and a supported radius.");
    if (key === "walk" || provider === "analyze") limited(`${client}:amenities`, 12);
    const coordKey = `${position.data.lat},${position.data.lon}`;
    const baseline: BaselineLoader = async fetchHistory => {
      const tag = `baseline:${coordKey}`;
      const expiry = 30 * 24 * 3600;
      const result = await cached(tag, expiry, false, "baseline", fetchHistory, sharedCache(tag, expiry, fetchHistory));
      if (result.status === "error") throw new ProviderError(result.code, result.message, result.retryAfter);
      return result.data;
    };
    const modules = { air: () => airQuality(position.data), walk: () => walkability(position.data, radius),
      quake: () => earthquakes(position.data), flood: () => flood(position.data, new Date(), baseline) };
    const load = (pillar: Pillar) => {
      const cacheKey = `${pillar}:${coordKey}:${pillar === "walk" ? `${walkabilityProvider()}:${radius}` : ""}`;
      const cachedLoad = () => modules[pillar]();
      // The baseline has its own cache and must stay reusable when today's discharge is refreshed.
      const persistent = pillar === "flood" ? undefined : sharedCache<{ score: number | null }>(cacheKey, ttl[pillar], cachedLoad);
      return cached<{ score: number | null }>(cacheKey, ttl[pillar], query.get("refresh") === "1", pillar, cachedLoad, persistent);
    };
    if (key) return reply(await load(key));
    const settled = await Promise.allSettled(pillarKeys.map(load));
    const data = Object.fromEntries(settled.map((result, index) =>
      [pillarKeys[index], result.status === "fulfilled" ? result.value : failure(result.reason)]));
    const scores = Object.fromEntries(pillarKeys.map(pillar => {
      const result = data[pillar];
      return [pillar, result.status === "ok" ? result.data.score : null];
    })) as Scores;
    return Response.json({ data, index: overall(scores) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return reply(failure(error));
  }
}
