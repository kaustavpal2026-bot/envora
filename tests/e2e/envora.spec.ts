import { expect, test, type Page } from "@playwright/test";
import { locationUrl, vellore } from "../../lib/location";

const chennai = { name: "Chennai", address: "Chennai, Tamil Nadu, India", lat: 13.0827, lon: 80.2707 };
const ok = (data: unknown) => ({ status: "ok", data, fetchedAt: "2026-12-15T10:00:00.000Z", stale: false });
const day = "2026-12-15";

async function fixtures(page: Page, failWalk = false) {
  let fail = failWalk;
  const calls: URL[] = [];
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url());
    calls.push(url);
    const lat = Number(url.searchParams.get("lat"));
    const lon = Number(url.searchParams.get("lon"));
    const second = lat === chennai.lat;
    switch (url.pathname) {
      case "/api/geocode": return route.fulfill({ json: ok([vellore, chennai]) });
      case "/api/suggest": return route.fulfill({ json: ok(url.searchParams.get("q")?.toLowerCase().startsWith("che") ? [chennai] : [vellore]) });
      case "/api/air-quality": return route.fulfill({ json: ok({
        score: 73, aqi: second ? 94 : 81, classification: "Moderate", current: { time: day + "T10:00", us_aqi: 81, pm2_5: 21.4, pm10: 42.3, ozone: 33 },
        trend: [{ time: day + "T09:00", aqi: 80, pm25: 20 }, { time: day + "T10:00", aqi: 81, pm25: 21.4 }, { time: day + "T11:00", aqi: 83, pm25: 22 }],
      }) });
      case "/api/walkability": {
        if (fail) {
          fail = false;
          return route.fulfill({ status: 504, json: { status: "error", code: "timeout", message: "Overpass timed out." } });
        }
        const radius = Number(url.searchParams.get("radius"));
        return route.fulfill({ json: ok({ radius, source: "photon", capped: false, score: radius === 1500 ? 75 : 68, total: radius === 1500 ? 2 : 1,
          summary: [{ category: "grocery", count: 1, nearest: 100 }], osmTime: null, amenities: [
            { id: "node/1", name: "Test Market", category: "grocery", kind: "supermarket", lat: lat + 0.0019, lon, distance: 211 },
            ...(radius === 1500 ? [{ id: "node/2", name: "Test Clinic", category: "health", kind: "clinic", lat: lat + 0.009, lon, distance: 1001 }] : []),
          ] }) });
      }
      case "/api/earthquake": return route.fulfill({ json: ok({
        events: [], count: 2, max: 4.8, nearest: 30000, score: 92, start: "2016-12-15T10:00:00.000Z", end: day + "T10:00:00.000Z",
        minMagnitude: 4, radiusKm: 200, years: 10, trend: [{ time: "2025", count: 2 }], distribution: [{ band: "4–<5", count: 2 }],
      }) });
      case "/api/flood": return route.fulfill({ json: ok({
        date: day, discharge: 13.2, rank: 82, score: 64, classification: "Elevated", samples: 600, years: 10, baselineIssue: null,
        trend: [{ time: "2026-12-14", discharge: 10 }, { time: day, discharge: 13.2 }, { time: "2026-12-16", discharge: 14 }],
      }) });
      default: return route.continue();
    }
  });
  return calls;
}

test("searches on submit, selects a match and renders all four providers", async ({ page }) => {
  const calls = await fixtures(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Discover what lies beyond the address." })).toBeVisible();
  await page.getByRole("combobox", { name: "Search a city, address or landmark" }).fill("Vellore");
  expect(calls).toHaveLength(0);
  await page.getByRole("button", { name: "Search locations" }).click();
  await page.getByRole("option", { name: /Vellore, Tamil Nadu/ }).click();
  await expect(page.getByRole("heading", { name: "Vellore", exact: true })).toBeVisible();
  await expect(page.getByRole("img", { name: "Envora Index 74 out of 100" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Air Quality", exact: true }).getByText("21.4", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Earthquake Activity", exact: true }).getByText("4.8", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Flood Indicator", exact: true }).getByText("13.2", { exact: true })).toBeVisible();
  await expect(page.getByText("100%", { exact: true })).toBeVisible();
});

test("autocompletes from the workspace and selects a result with the keyboard", async ({ page }) => {
  const calls = await fixtures(page);
  await page.goto("/dashboard");
  const input = page.getByRole("combobox", { name: "Search any location" });
  await input.fill("Ch");
  await expect(input).toHaveAttribute("aria-expanded", "false");
  await input.fill("Chen");
  await expect(page.getByRole("option", { name: /Chennai, Tamil Nadu/ })).toBeVisible();
  expect(calls.filter(call => call.pathname === "/api/suggest").map(call => call.searchParams.get("q"))).toEqual(["Chen"]);
  await input.press("ArrowDown");
  await expect(page.getByRole("option", { selected: true, name: /Chennai/ })).toBeVisible();
  await input.press("Enter");
  await expect(page.getByRole("heading", { name: "Chennai", exact: true })).toBeVisible();
  expect(calls.filter(call => call.pathname === "/api/geocode")).toHaveLength(0);
});

test("supports manual coordinates and rejects an invalid share link", async ({ page }) => {
  await fixtures(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Enter coordinates" }).click();
  await page.getByLabel("Latitude").fill("0");
  await page.getByLabel("Longitude").fill("0");
  await page.getByRole("button", { name: "Analyze", exact: true }).click();
  await expect(page.getByRole("heading", { name: "0.0000, 0.0000" })).toBeVisible();
  await page.goto("/dashboard?lat=91&lon=0");
  await expect(page.getByRole("heading", { name: "Invalid location link" })).toBeVisible();
});

test("changes radius and interacts with real Leaflet controls and amenity popups", async ({ page }) => {
  const calls = await fixtures(page);
  await page.goto(locationUrl(vellore));
  const map = page.getByRole("region", { name: "Interactive location map" });
  await expect(map.locator(".leaflet-container")).toBeVisible();
  await expect(map.getByRole("link", { name: "OpenStreetMap contributors" })).toBeVisible();
  await page.getByLabel("Amenity search radius").selectOption("1500");
  await expect(page.getByText("2 indexed amenities")).toBeVisible();
  await expect(page.getByText("OpenStreetMap · Photon · Straight-line distances.")).toBeVisible();
  expect(calls.some(call => call.pathname.endsWith("walkability") && call.searchParams.get("radius") === "1500")).toBe(true);
  await map.getByRole("button", { name: "Zoom in" }).click();
  await map.getByRole("button", { name: "Test Market" }).click();
  await expect(map.getByText("211 m straight-line", { exact: false })).toBeVisible();
  await map.getByRole("button", { name: "Fullscreen map" }).click();
  await expect(map).toHaveClass(/map-expanded/);
  await page.keyboard.press("Escape");
  await expect(map).not.toHaveClass(/map-expanded/);
});

test("keeps successful data visible during a partial failure and retries", async ({ page }) => {
  const calls = await fixtures(page, true);
  await page.goto(locationUrl(vellore));
  await expect(page.getByText("Overpass timed out.")).toBeVisible();
  await expect(page.getByText("Provisional Envora Index", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Air Quality", exact: true }).getByText("81", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.getByText("1 indexed amenity")).toBeVisible();
  await page.getByRole("button", { name: "Refresh data" }).click();
  await expect.poll(() => calls.filter(call => call.searchParams.get("refresh") === "1").length).toBeGreaterThanOrEqual(5);
});

test("persists a bookmark, renames it and reopens its report", async ({ page }) => {
  await fixtures(page);
  await page.goto(locationUrl(vellore));
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Location saved." })).toBeVisible();
  await page.getByRole("link", { name: "Saved Locations" }).click();
  await page.getByRole("textbox", { name: "Rename Vellore" }).fill("Potential home");
  await page.getByRole("button", { name: "Apply name for Vellore" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Potential home" })).toBeVisible();
  await page.getByRole("link", { name: "Open report" }).click();
  await expect(page.getByRole("heading", { name: "Vellore", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Saved Locations" }).click();
  await page.getByRole("button", { name: "Remove Potential home" }).click();
  await expect(page.getByRole("heading", { name: "No saved locations" })).toBeVisible();
});

test("compares two locations and renders both chart profiles", async ({ page }) => {
  await fixtures(page);
  await page.goto("/compare");
  await page.getByLabel("Choose first location").selectOption({ label: "Vellore" });
  await page.getByLabel("Choose second location").selectOption({ label: "Chennai" });
  const aqi = page.getByRole("row", { name: /Current US AQI/ });
  await expect(aqi.getByRole("cell", { name: "81" })).toBeVisible();
  await expect(aqi.getByRole("cell", { name: "94" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Score profile" })).toBeVisible();
  await expect(page.getByText("The complete indices have the same score.")).toBeVisible();
});

test("mobile layout stays within the viewport and supports navigation", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixtures(page);
  await page.goto(locationUrl(vellore));
  await expect(page.getByRole("heading", { name: "Vellore", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Interactive location map" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await page.getByLabel("Show a personalized score in location reports").check();
  await page.reload();
  await expect(page.getByLabel("Show a personalized score in location reports")).toBeChecked();
});
