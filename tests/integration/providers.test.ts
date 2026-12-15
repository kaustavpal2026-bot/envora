import { afterEach, describe, expect, it, vi } from "vitest";
import { airQuality } from "../../lib/api/air-quality";
import { earthquakes } from "../../lib/api/earthquake";
import { photon } from "../../lib/api/photon";
import { photonWalkability, walkability } from "../../lib/api/walkability";
import { geocode } from "../../lib/api/geocoding";
import { flood } from "../../lib/api/flood";
import { overpassQuery, overpassWalkability } from "../../lib/api/overpass";
import { jsonRequest, ProviderError } from "../../lib/api/request";
import { cached } from "../../lib/api/service";
import { distance, vellore } from "../../lib/location";
import { GET } from "../../app/api/[provider]/route";

const point = { lat: vellore.lat, lon: vellore.lon };
const respond = (data: unknown, status = 200, headers?: HeadersInit) => Response.json(data, { status, headers });
function fixture(data: unknown) { return vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respond(data))); }
const at = new Date("2026-12-15T10:00:00Z");
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("OpenCage", () => {
  it("returns multiple candidates with validated coordinates and region", async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond({ results: [
      { formatted: "Vellore, Tamil Nadu, India", geometry: { lat: 12.9165, lng: 79.1325 }, components: { city: "Vellore", state: "Tamil Nadu", country: "India" } },
      { formatted: "Vellore, Kerala, India", geometry: { lat: 10, lng: 76 } },
    ] }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await geocode("Vellore", "test-key");
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ ...point, region: "Vellore · Tamil Nadu · India" });
    expect(fetchMock.mock.calls[0][0].searchParams.get("q")).toBe("Vellore");
  });
  it("accepts a valid empty list", async () => { fixture({ results: [] }); expect(await geocode("ZZZ-INVALID", "test-key")).toEqual([]); });
  it("rejects out-of-range provider coordinates", async () => {
    fixture({ results: [{ formatted: "Invalid", geometry: { lat: 999, lng: 0 } }] });
    await expect(geocode("Invalid", "test-key")).rejects.toMatchObject({ code: "malformed" });
  });
  it("reports missing credentials before fetching", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(geocode("Vellore", "")).rejects.toMatchObject({ code: "credentials" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("reports rejected credentials", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respond({}, 401)));
    await expect(geocode("Vellore", "wrong")).rejects.toMatchObject({ code: "credentials" });
  });
});

describe("Photon location search", () => {
  const match = { geometry: { type: "Point", coordinates: [79.13, 12.91] },
    properties: { type: "house", housenumber: "5", street: "Station Road", city: "Vellore",
      county: "Vellore", state: "Tamil Nadu", country: "India" } };
  const matches = { type: "FeatureCollection", features: [match] };

  it("validates GeoJSON coordinate order and composes a deduplicated address", async () => {
    fixture(matches);
    expect(await photon("Station Road, Vellore")).toEqual([{
      name: "5 Station Road", address: "5 Station Road, Vellore, Tamil Nadu, India",
      region: "Vellore · Tamil Nadu · India", kind: "house", lat: 12.91, lon: 79.13,
    }]);
  });

  it("distinguishes no matches from invalid provider coordinates", async () => {
    fixture({ ...matches, features: [] });
    await expect(photon("unmatched")).resolves.toEqual([]);
    fixture({ ...matches, features: [{ ...match, geometry: { ...match.geometry, coordinates: [200, 200] } }] });
    await expect(photon("invalid")).rejects.toMatchObject({ code: "malformed" });
  });

  it("can return suggestions and submitted results without an OpenCage key, sharing the Photon cache", async () => {
    vi.stubEnv("OPENCAGE_API_KEY", "");
    const fetchMock = vi.fn().mockResolvedValue(respond(matches));
    vi.stubGlobal("fetch", fetchMock);
    const suggest = await GET(new Request("http://localhost/api/suggest?q=station+road"), { params: Promise.resolve({ provider: "suggest" }) });
    const search = await GET(new Request("http://localhost/api/geocode?q=station+road"), { params: Promise.resolve({ provider: "geocode" }) });
    expect(suggest.headers.get("X-Envora-Geocoder")).toBe("photon");
    expect(await search.json()).toMatchObject({ status: "ok", data: [{ name: "5 Station Road" }] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("keeps submitted OpenCage results when a configured key succeeds", async () => {
    vi.stubEnv("OPENCAGE_API_KEY", "test-key");
    const fetchMock = vi.fn().mockResolvedValue(respond({ results: [{ formatted: "Tokyo, Japan", geometry: { lng: 139.69, lat: 35.68 } }] }));
    vi.stubGlobal("fetch", fetchMock);
    const search = await GET(new Request("http://localhost/api/geocode?q=Tokyo"), { params: Promise.resolve({ provider: "geocode" }) });
    expect(search.headers.get("X-Envora-Geocoder")).toBe("opencage");
    expect(fetchMock.mock.calls[0][0].hostname).toBe("api.opencagedata.com");
  });
});

describe("Open-Meteo air quality", () => {
  it("preserves modeled AQI, pollutants and null hourly values", async () => {
    fixture({ current: { time: "2026-12-15T09:45", us_aqi: 61, pm2_5: 19.5, pm10: null }, hourly: {
      time: ["2026-12-15T09:00", "2026-12-15T10:00"], us_aqi: [61, null], pm2_5: [19.5, 20],
    } });
    const result = await airQuality(point);
    expect(result).toMatchObject({ aqi: 61, classification: "Moderate", current: { pm2_5: 19.5, pm10: null } });
    expect(result.trend[1]).toMatchObject({ aqi: null, pm25: 20 });
  });
  it("leaves a null AQI score unavailable", async () => {
    fixture({ current: { time: "2026-12-15T09:45", us_aqi: null }, hourly: { time: [] } });
    expect(await airQuality(point)).toMatchObject({ score: null, aqi: null, trend: [] });
  });
  it("rejects misaligned hourly series", async () => {
    fixture({ hourly: { time: ["2026-12-15T09:00"], us_aqi: [] } });
    await expect(airQuality(point)).rejects.toMatchObject({ code: "malformed" });
  });
});

describe("Overpass", () => {
  it("queries all element types and selects relevant non-amenity tags", () => {
    const query = overpassQuery(point, 1500);
    for (const tag of ["shop", "leisure", "highway", "railway", "public_transport", "amenity"])
      expect(query).toContain(`nwr["${tag}"`);
    expect(query).toContain("(around:1500,12.9165,79.1325)");
    expect(query).toContain("out center");
  });
  it("parses nodes, ways and relations, removes duplicates and filters centers by radius", async () => {
    const data = { elements: [
      { type: "node", id: 1, ...point, tags: { shop: "supermarket", name: "Market" } },
      { type: "way", id: 2, center: { lat: 12.9166, lon: point.lon }, tags: { shop: "supermarket", name: "Market" } },
      { type: "way", id: 3, center: { lat: 12.917, lon: point.lon }, tags: { railway: "station" } },
      { type: "relation", id: 4, center: { lat: 12.922, lon: point.lon }, tags: { leisure: "park" } },
      { type: "relation", id: 5, center: { lat: 13.5, lon: point.lon }, tags: { leisure: "park" } },
    ] };
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => respond(data)));
    const wide = await overpassWalkability(point, 1000);
    expect(wide.amenities.map(item => item.id)).toEqual(["node/1", "way/3", "relation/4"]);
    expect(wide.amenities[1].distance).toBeCloseTo(distance(point, data.elements[2].center!), 2);
    expect(wide.amenities.every(item => item.distance <= 1000)).toBe(true);
    const narrow = await overpassWalkability(point, 500);
    expect(narrow.total).toBe(2);
  });
  it("distinguishes a valid empty search from unavailable data", async () => {
    fixture({ elements: [] });
    expect(await overpassWalkability(point, 1000)).toMatchObject({ total: 0, score: 0 });
  });
  it("rejects an incomplete response even when elements are present", async () => {
    fixture({ elements: [], remark: "runtime error: out of memory" });
    await expect(overpassWalkability(point, 1000)).rejects.toMatchObject({ code: "unavailable" });
  });
  it("honors Retry-After beyond the retry budget", async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond({}, 429, { "Retry-After": "60" }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(overpassWalkability(point, 1000)).rejects.toMatchObject({ code: "rate-limit", retryAfter: 60 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("retries once and preserves timeout as an error", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockImplementation(async () => respond({ elements: [], remark: "Query timed out" }));
    vi.stubGlobal("fetch", fetchMock);
    const assertion = expect(overpassWalkability(point, 1000)).rejects.toMatchObject({ code: "timeout" });
    await vi.advanceTimersByTimeAsync(1500);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("falls back once when Overpass returns a server error page with HTTP 200", async () => {
    vi.useFakeTimers();
    vi.stubEnv("ENVORA_OVERPASS_INSTANCE", "private-coffee");
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response("<html>server error</html>"))
      .mockResolvedValueOnce(respond({ elements: [{ type: "node", id: 8, ...point, tags: { shop: "convenience" } }] }));
    vi.stubGlobal("fetch", fetchMock);
    const assertion = expect(overpassWalkability(point, 500)).resolves.toMatchObject({ total: 1 });
    await vi.advanceTimersByTimeAsync(1500);
    await assertion;
    expect(fetchMock.mock.calls[1][0]).toBe("https://overpass.kumi.systems/api/interpreter");
  });
  it("retries one upstream 503 and can recover", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockResolvedValueOnce(respond({}, 503)).mockResolvedValueOnce(respond({ elements: [] }));
    vi.stubGlobal("fetch", fetchMock);
    const assertion = expect(overpassWalkability(point, 500)).resolves.toMatchObject({ total: 0, score: 0 });
    await vi.advanceTimersByTimeAsync(1500);
    await assertion;
  });
});

describe("Photon walkability", () => {
  const poi = (id: number, lat: number, osm_key: string, osm_value: string, name: string) => ({
    geometry: { type: "Point", coordinates: [point.lon, lat] },
    properties: { osm_type: "N", osm_id: id, osm_key, osm_value, name },
  });
  const features = [
    poi(1, 12.917, "shop", "supermarket", "Groceries"),
    poi(2, 12.9171, "shop", "supermarket", "Groceries"),
    poi(3, 12.9217, "highway", "bus_stop", "Bus stop"),
    poi(4, 12.917, "amenity", "theatre", "Theatre"),
  ];
  const collection = (items: unknown[]) => ({ type: "FeatureCollection", features: items });

  it("queries nearby indexed amenities, deduplicates and enforces the radius again locally", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => respond(collection(features)));
    vi.stubGlobal("fetch", fetchMock);
    const narrow = await photonWalkability(point, 500);
    const wide = await photonWalkability(point, 1000);
    expect(fetchMock.mock.calls[0][0].searchParams.get("radius")).toBe("0.5");
    expect(fetchMock.mock.calls[0][0].searchParams.getAll("osm_tag")).toContain("highway:bus_stop");
    expect(narrow).toMatchObject({ source: "photon", total: 1, radius: 500 });
    expect(wide).toMatchObject({ source: "photon", total: 2, radius: 1000, capped: false });
    expect(wide.amenities.map(item => item.category)).toEqual(["grocery", "transport"]);
    expect(wide.amenities.every(item => item.distance <= wide.radius)).toBe(true);
    expect(wide.score).toBeGreaterThan(narrow.score ?? 0);
  });

  it("labels capped results and leaves an empty sample unscored", async () => {
    fixture(collection(Array.from({ length: 50 }, (_, i) => poi(i + 1, 12.917, "amenity", "school", `School ${i}`))));
    await expect(photonWalkability(point, 1000)).resolves.toMatchObject({ capped: true, total: 50 });
    fixture(collection([]));
    await expect(photonWalkability(point, 1000)).resolves.toMatchObject({ total: 0, score: null, capped: false });
  });

  it("keeps failures separate from successful empty searches", async () => {
    fixture(collection([{ geometry: { type: "Point", coordinates: [999, 999] }, properties: features[0].properties }]));
    await expect(photonWalkability(point, 1000)).rejects.toMatchObject({ code: "malformed" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respond({}, 429, { "Retry-After": "60" })));
    await expect(photonWalkability(point, 1000)).rejects.toMatchObject({ code: "rate-limit", retryAfter: 60 });
  });

  it("retries a transient Photon error only once", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockResolvedValueOnce(respond({}, 503))
      .mockResolvedValueOnce(respond(collection(features)));
    vi.stubGlobal("fetch", fetchMock);
    const result = expect(photonWalkability(point, 1000)).resolves.toMatchObject({ total: 2 });
    await vi.advanceTimersByTimeAsync(1000);
    await result;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("falls back to Photon when the configured Overpass instance is unavailable", async () => {
    vi.stubEnv("ENVORA_WALKABILITY_PROVIDER", "overpass");
    const fetchMock = vi.fn().mockResolvedValueOnce(respond({}, 429, { "Retry-After": "15" }))
      .mockResolvedValueOnce(respond(collection(features)));
    vi.stubGlobal("fetch", fetchMock);
    await expect(walkability(point, 1000)).resolves.toMatchObject({ source: "photon", total: 2 });
    expect(fetchMock.mock.calls[1][0].hostname).toBe("photon.komoot.io");
  });

  it("serves Photon on the normal walkability route without contacting the failing instance", async () => {
    vi.stubEnv("ENVORA_WALKABILITY_PROVIDER", "photon");
    const fetchMock = vi.fn().mockResolvedValue(respond(collection(features)));
    vi.stubGlobal("fetch", fetchMock);
    const result = await GET(new Request("http://localhost/api/walkability?lat=12.9165&lon=79.1325&radius=1000"), {
      params: Promise.resolve({ provider: "walkability" }),
    });
    expect(await result.json()).toMatchObject({ status: "ok", data: { source: "photon", total: 2 } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0].hostname).toBe("photon.komoot.io");
  });
});

describe("USGS", () => {
  it("reports catalog dates, event distances, largest magnitude and distribution", async () => {
    fixture({ type: "FeatureCollection", features: [
      { id: "test", properties: { mag: 5.3, place: "Sample event", time: Date.parse("2020-03-01T00:00:00Z") }, geometry: { coordinates: [79.13, 12.92, 5] } },
    ] });
    const result = await earthquakes(point, at);
    expect(result).toMatchObject({ count: 1, max: 5.3, radiusKm: 200, minMagnitude: 4, start: "2016-12-15T10:00:00.000Z" });
    expect(result.nearest).toBeGreaterThan(0);
    expect(result.distribution[1].count).toBe(1);
    expect(result.trend.find(row => row.time === "2020")?.count).toBe(1);
  });
  it("treats valid empty results and null magnitudes separately", async () => {
    fixture({ type: "FeatureCollection", features: [] });
    expect(await earthquakes(point, at)).toMatchObject({ count: 0, score: 100, nearest: null, max: null });
    fixture({ type: "FeatureCollection", features: [
      { id: "test", properties: { mag: null, place: null, time: 1600000000000 }, geometry: { coordinates: [79.13, 12.92, 5] } },
    ] });
    expect(await earthquakes(point, at)).toMatchObject({ count: 1, max: null, score: null });
  });
  it("rejects malformed catalog responses", async () => {
    fixture({ features: [] });
    await expect(earthquakes(point, at)).rejects.toMatchObject({ code: "malformed" });
  });
});

describe("GloFAS", () => {
  const short = { latitude: 12.9, longitude: 79.1, daily: { time: ["2026-12-14", "2026-12-15", "2026-12-16"], river_discharge: [null, 7, 8] } };
  it("uses a comparable seasonal baseline and preserves null chart points", async () => {
    const dates = Array.from({ length: 3653 }, (_, index) => new Date(Date.UTC(2012, 0, 1 + index)).toISOString().slice(0, 10));
    const baseline = { ...short, daily: { time: dates, river_discharge: dates.map((_, i) => i % 2 + 1) } };
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async (url: URL) => respond(url.searchParams.has("start_date") ? baseline : short)));
    const result = await flood(point, at);
    expect(result).toMatchObject({ discharge: 7, rank: 100, classification: "Very High" });
    expect(result.trend[0].discharge).toBeNull();
  });
  it("preserves short-range data when the historical provider request fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async (url: URL) => url.searchParams.has("start_date") ? respond({}, 500) : respond(short)));
    expect(await flood(point, at)).toMatchObject({ discharge: 7, score: null, baselineIssue: "Historical baseline could not be fetched." });
  });
  it("returns an unavailable indicator for a mismatched grid cell", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async (url: URL) => respond(url.searchParams.has("start_date") ? { ...short, latitude: 13 } : short)));
    expect(await flood(point, at)).toMatchObject({ discharge: 7, score: null, baselineIssue: "The historical and current model cells differ." });
  });
});

describe("HTTP integration", () => {
  it("detects a client-side timeout", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation((_url: URL, init: RequestInit) => new Promise((_, reject) => {
      const keepAlive = setTimeout(() => reject(Error("Timeout signal failed")), 150);
      init.signal?.addEventListener("abort", () => { clearTimeout(keepAlive); reject(init.signal?.reason); }, { once: true });
    })));
    await expect(jsonRequest("https://example.invalid", {}, 5)).rejects.toMatchObject({ code: "timeout" });
  });
  it("maps malformed JSON and server errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("invalid")).mockResolvedValueOnce(respond({}, 500)));
    await expect(jsonRequest("https://example.invalid")).rejects.toMatchObject({ code: "malformed" });
    await expect(jsonRequest("https://example.invalid")).rejects.toMatchObject({ code: "upstream" });
  });
  it("deduplicates requests and labels stale values", async () => {
    vi.useFakeTimers();
    const load = vi.fn().mockResolvedValueOnce(12).mockRejectedValueOnce(new ProviderError("timeout", "slow"));
    const results = await Promise.all([cached("cache-test", 2, false, "air", load), cached("cache-test", 2, false, "air", load)]);
    expect(results[0]).toMatchObject({ data: 12, stale: false });
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await cached("cache-test", 2, false, "air", load)).toMatchObject({ data: 12, stale: true });
  });
  it("rejects invalid coordinates and unbounded radius at the route", async () => {
    const context = { params: Promise.resolve({ provider: "walkability" }) };
    expect((await GET(new Request("http://localhost/api/walkability?lat=999&lon=0"), context)).status).toBe(400);
    expect((await GET(new Request("http://localhost/api/walkability?lat=0&lon=0&radius=8000"), context)).status).toBe(400);
  });
  it("preserves partial analysis when upstream requests fail", async () => {
    vi.stubEnv("ENVORA_WALKABILITY_PROVIDER", "overpass");
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async (url: URL | string) => {
      const name = String(url);
      if (name.includes("air-quality")) return respond({ current: { time: "2026-12-15T10:00", us_aqi: 20 } });
      if (name.includes("earthquake")) return respond({ type: "FeatureCollection", features: [] });
      if (name.includes("overpass")) return respond({ elements: [] });
      return respond({}, 500);
    }));
    const result = await GET(new Request("http://localhost/api/analyze?lat=48.8&lon=2.3"), { params: Promise.resolve({ provider: "analyze" }) });
    expect(await result.json()).toMatchObject({ data: { air: { status: "ok" }, flood: { status: "error" } }, index: { provisional: true, originalCoverage: 80 } });
  });
});
