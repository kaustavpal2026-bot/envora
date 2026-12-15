import { spawn } from "node:child_process";

const external = process.env.ENVORA_BASE_URL;
const base = external ?? "http://127.0.0.1:3788";
const child = external ? null : spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", "3788"], { stdio: "inherit" });
const locations = [
  ["Vellore, Tamil Nadu, India", 12.9165, 79.1325],
  ["Chennai, India", 13.0827, 80.2707],
  ["New Delhi, India", 28.6139, 77.209],
  ["Mumbai, India", 19.076, 72.8777],
  ["Bengaluru, India", 12.9716, 77.5946],
  ["Tokyo, Japan", 35.6762, 139.6503],
  ["London, United Kingdom", 51.5074, -0.1278],
  ["Kinlochbervie, Scotland (rural)", 58.457, -5.05],
];
let passed = 0;
let failed = 0;
let skipped = 0;
const pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
async function ready() {
  for (let attempt = 0; attempt < 18; attempt++) {
    try { if ((await fetch(base, { signal: AbortSignal.timeout(1000) })).ok) return; }
    catch {}
    if (child?.exitCode != null) break;
    await pause(300);
  }
  throw Error("The local production server did not start.");
}
async function request(provider, params) {
  const response = await fetch(`${base}/api/${provider}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(42000) });
  return { status: response.status, provider: response.headers.get("X-Envora-Geocoder"), json: await response.json() };
}
function report(label, outcome, detail) {
  if (outcome === "PASS") passed++;
  if (outcome === "FAIL") failed++;
  if (outcome === "SKIP") skipped++;
  console.log(`${outcome} ${label} — ${detail}`);
}
async function probe([name, lat, lon], provider) {
  const results = await request(provider, { lat, lon, radius: 1000 });
  if (results.json.status !== "ok") {
    report(`${name} / ${provider}`, "FAIL", `HTTP ${results.status}, ${results.json.code ?? "unknown"}`);
    return;
  }
  const data = results.json.data;
  if (provider === "air-quality" && (data.aqi === null || data.current?.pm2_5 == null || data.trend.length === 0))
    throw Error("Valid provider response without usable AQI/PM2.5 series.");
  if (provider === "walkability" && data.amenities.some(item => item.distance > 1000))
    throw Error("An amenity is outside the selected radius.");
  if (provider === "flood" && data.discharge === null) throw Error("The provider supplied no modeled discharge for today.");
  const summary = provider === "air-quality" ? `AQI ${data.aqi}, PM2.5 ${data.current.pm2_5}` :
    provider === "walkability" ? `${data.total} matching amenities inside 1000 m via ${data.source}${data.capped ? " (sample limit reached)" : ""}` :
    provider === "earthquake" ? `${data.count} recorded earthquakes` :
    `discharge ${data.discharge} m³/s, ${data.rank === null ? "baseline unavailable" : "seasonal baseline available"}`;
  report(`${name} / ${provider}`, "PASS", summary);
}
try {
  await ready();
  const nearVellore = item => Math.abs(item.lat - 12.9165) < 0.15 && Math.abs(item.lon - 79.1325) < 0.15;
  const suggested = await request("suggest", { q: "Vellore" });
  const suggestedMatch = (suggested.json.data ?? []).some(nearVellore);
  report("Photon / Vellore autocomplete", suggestedMatch ? "PASS" : "FAIL", suggestedMatch ? "Candidate near expected coordinates." : `HTTP ${suggested.status}, no matching candidate.`);
  const address = await request("geocode", { q: "Vellore, India" });
  const matched = (address.json.data ?? []).some(nearVellore);
  report(`Address search / ${address.provider ?? "unknown"}`, matched ? "PASS" : "FAIL", matched ? "Candidate near expected coordinates." : `HTTP ${address.status}, no matching candidate.`);
  if (address.provider !== "opencage") report("OpenCage", "SKIP", "Address search used its Photon fallback.");
  const invalid = await request("air-quality", { lat: 91, lon: 79 });
  report("Invalid coordinates", invalid.status === 400 ? "PASS" : "FAIL", `HTTP ${invalid.status}`);

  const providers = ["air-quality", "walkability", "earthquake", "flood"];
  await Promise.all(providers.map(provider => probe(locations[0], provider).catch(error => report(provider, "FAIL", error.message))));
  const cacheParams = { lat: locations[0][1], lon: locations[0][2] };
  const first = await request("air-quality", cacheParams);
  const started = performance.now();
  const again = await request("air-quality", cacheParams);
  const reused = first.json.fetchedAt && again.json.fetchedAt === first.json.fetchedAt;
  report("Repeated Vellore air request", reused ? "PASS" : "FAIL", reused ? `Same cached fetch timestamp; ${Math.round(performance.now() - started)} ms.` : "Fresh result did not match the previous fetch timestamp.");
  if (process.argv.includes("--geography")) {
    for (const location of locations.slice(1)) {
      try { await probe(location, "air-quality"); }
      catch (error) { report(location[0], "FAIL", error.message); }
    }
  }
} catch (error) {
  report("Smoke environment", "FAIL", error.message);
} finally {
  child?.kill("SIGTERM");
  console.log(`${passed} passed, ${failed} failed, ${skipped} skipped`);
}
process.exitCode = failed ? 1 : 0;
