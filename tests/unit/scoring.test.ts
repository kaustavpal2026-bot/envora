import { describe, expect, it } from "vitest";
import { coordinates, distance, readCoordinates } from "../../lib/location";
import { airScore, aqiClass, classify, defaults, earthquakeScore, floodClass, floodScore, normalize, overall, percentile, walkScore } from "../../lib/scoring";
import { classifyAmenity, deduplicate, type Amenity } from "../../lib/api/amenities";

describe("Geospatial calculations", () => {
  it("validates coordinates, including zero and geographic boundaries", () => {
    expect(coordinates.safeParse({ lat: -90, lon: 180 }).success).toBe(true);
    expect(coordinates.safeParse({ lat: 91, lon: 5 }).success).toBe(false);
    expect(readCoordinates(new URLSearchParams("lat=0&lon=0")).success).toBe(true);
    expect(readCoordinates(new URLSearchParams("lat=&lon=0")).success).toBe(false);
    expect(readCoordinates(new URLSearchParams("lat=0xff&lon=0")).success).toBe(false);
  });
  it("computes Haversine distances across the dateline", () => {
    expect(distance({ lat: 0, lon: 0 }, { lat: 0, lon: 0 })).toBe(0);
    expect(distance({ lat: 0, lon: 179 }, { lat: 0, lon: -179 })).toBeCloseTo(222389.85, 1);
    expect(distance({ lat: 0, lon: 0 }, { lat: 0, lon: 180 })).toBeCloseTo(20015086.8, 1);
  });
  it("recognizes correct transport, grocery, leisure and healthcare tags", () => {
    expect(classifyAmenity({ shop: "supermarket" })?.category).toBe("grocery");
    expect(classifyAmenity({ highway: "bus_stop" })?.category).toBe("transport");
    expect(classifyAmenity({ railway: "station" })?.category).toBe("transport");
    expect(classifyAmenity({ public_transport: "platform" })?.category).toBe("transport");
    expect(classifyAmenity({ leisure: "park" })?.category).toBe("recreation");
    expect(classifyAmenity({ healthcare: "clinic" })?.category).toBe("health");
    expect(classifyAmenity({ shop: "constructor" })).toBeNull();
  });
  it("deduplicates matching IDs and nearby named representations", () => {
    const item: Amenity = { id: "node/1", category: "grocery", kind: "supermarket", name: "Metro Market", lat: 12, lon: 79, distance: 2 };
    expect(deduplicate([item, item, { ...item, id: "way/2", lat: 12.0001, name: "Metro-Market", distance: 10 },
      { ...item, id: "relation/3", lat: 12.01, distance: 1100 }]).map(row => row.id)).toEqual(["node/1", "relation/3"]);
  });
});

describe("Scores", () => {
  it.each([[0, "Good"], [50, "Good"], [51, "Moderate"], [100, "Moderate"], [101, "Unhealthy for Sensitive Groups"],
    [150, "Unhealthy for Sensitive Groups"], [151, "Unhealthy"], [200, "Unhealthy"], [201, "Very Unhealthy"],
    [300, "Very Unhealthy"], [301, "Hazardous"]] as const)("classifies AQI %s", (aqi, label) => expect(aqiClass(aqi)).toBe(label));
  it("keeps AQI normalization monotonic and bounded", () => {
    for (let i = 0; i < 600; i++) expect(airScore(i)).toBeGreaterThanOrEqual(airScore(i + 1));
    expect(airScore(0)).toBe(100);
    expect(airScore(75)).toBe(75);
    expect(airScore(500)).toBe(0);
  });
  it("uses category caps, density and distance in walkability", () => {
    const nearby = { category: "grocery" as const, distance: 50 };
    expect(walkScore([])).toBe(0);
    expect(walkScore([nearby])).toBeGreaterThan(walkScore([{ ...nearby, distance: 1000 }]));
    expect(walkScore([nearby, nearby])).toBeGreaterThan(walkScore([nearby]));
    expect(walkScore(Array.from({ length: 30 }, () => nearby))).toBeLessThanOrEqual(20);
  });
  it("reduces earthquake scores as historical activity, magnitude and proximity increase", () => {
    const event = { magnitude: 5, distance: 500 };
    expect(earthquakeScore([])).toBe(100);
    expect(earthquakeScore([event, event])).toBeLessThan(earthquakeScore([event]));
    expect(earthquakeScore([{ ...event, magnitude: 8 }])).toBeLessThan(earthquakeScore([event]));
    expect(earthquakeScore([{ ...event, distance: 200000 }])).toBeGreaterThan(earthquakeScore([event]));
    expect(earthquakeScore(Array(5000).fill(event))).toBeGreaterThanOrEqual(0);
  });
  it("calculates flood percentiles and preserves documented boundaries", () => {
    expect(percentile(2, [1, 2, 2, 3])).toBe(50);
    expect(percentile(2, [])).toBeNull();
    expect([74, 75, 90, 95, 96].map(floodClass)).toEqual(["Normal", "Elevated", "High", "High", "Very High"]);
    expect(floodScore(0)).toBe(100);
    expect(floodScore(100)).toBeLessThan(floodScore(90));
    expect(floodScore(100)).toBeGreaterThanOrEqual(0);
  });
  it("weights and rounds all available pillars", () => {
    expect(overall({ air: 80, walk: 70, quake: 90, flood: 40 })).toMatchObject({ score: 71, originalCoverage: 100, provisional: false });
    expect(overall({ air: 0, walk: 0, quake: 0, flood: 0 }).score).toBe(0);
  });
  it("renormalizes at 60% coverage and suppresses incomplete scores below the threshold", () => {
    expect(overall({ air: 100, walk: 40, quake: null, flood: null })).toMatchObject({ score: 70, originalCoverage: 60, provisional: true });
    expect(overall({ air: 100, walk: null, quake: 40, flood: null })).toMatchObject({ score: null, originalCoverage: 50, provisional: false });
    expect(overall({ air: NaN, walk: null, quake: null, flood: null }).score).toBeNull();
  });
  it("normalizes personalized weights, including all-zero and invalid inputs", () => {
    expect(normalize({ air: 50, walk: 50, quake: 0, flood: 0 })).toEqual({ air: 50, walk: 50, quake: 0, flood: 0 });
    expect(normalize({ air: 0, walk: 0, quake: -10, flood: NaN })).toEqual(defaults);
    expect(overall({ air: 20, walk: 100, quake: 50, flood: 70 }, { air: 70, walk: 0, quake: 0, flood: 0 }).score).toBe(20);
  });
  it("classifies both ends and all index thresholds", () => {
    expect([0, 19, 20, 39, 40, 59, 60, 79, 80, 100].map(classify)).toEqual([
      "Very Poor", "Very Poor", "Poor", "Poor", "Moderate", "Moderate", "Good", "Good", "Excellent", "Excellent",
    ]);
  });
});
