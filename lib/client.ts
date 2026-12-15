"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { z } from "zod";
import { paths, type Analysis } from "./api/modules";
import { locationId, locationSchema, type Location, type Radius } from "./location";
import { defaults, pillarKeys, type Pillar, type Scores } from "./scoring";

const savedSchema = z.array(locationSchema.extend({ nickname: z.string().max(100) }));
const historySchema = z.array(locationSchema);
const preferencesSchema = z.object({ personal: z.boolean(), weights: z.object({
  air: z.number().min(0).max(100), walk: z.number().min(0).max(100), quake: z.number().min(0).max(100), flood: z.number().min(0).max(100),
}) });
const initialPreferences = { personal: false, weights: defaults };
const emptySaved: z.infer<typeof savedSchema> = [];
const emptyHistory: Location[] = [];
const memo = new Map<string, { raw: string; value: unknown }>();
function subscribe(callback: () => void) {
  window.addEventListener("envora-storage", callback);
  window.addEventListener("storage", callback);
  return () => { window.removeEventListener("envora-storage", callback); window.removeEventListener("storage", callback); };
}
function useLocal<T>(key: string, schema: z.ZodType<T>, fallback: T) {
  const read = (): T => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const cached = memo.get(key);
      if (cached?.raw === raw) return cached.value as T;
      const value = schema.safeParse(JSON.parse(raw));
      if (!value.success) return fallback;
      memo.set(key, { raw, value: value.data });
      return value.data;
    } catch { return fallback; }
  };
  const value = useSyncExternalStore(subscribe, read, () => fallback);
  const write = (next: T | ((current: T) => T)) => {
    const data = typeof next === "function" ? (next as (current: T) => T)(read()) : next;
    try {
      localStorage.setItem(key, JSON.stringify(data));
      window.dispatchEvent(new Event("envora-storage"));
      return true;
    } catch { return false; }
  };
  return [value, write] as const;
}
export const useSaved = () => useLocal("envora.saved", savedSchema, emptySaved);
export const useHistory = () => useLocal("envora.history", historySchema, emptyHistory);
export const usePreferences = () => useLocal("envora.preferences", preferencesSchema, initialPreferences);
export const remember = (location: Location) => (history: Location[]) =>
  [location, ...history.filter(item => locationId(item) !== locationId(location))].slice(0, 8);

export function useAnalysis(location: Location | null, radius: Radius = 1000) {
  const [versions, setVersions] = useState<Record<Pillar, number>>({ air: 0, walk: 0, quake: 0, flood: 0 });
  const lat = location?.lat;
  const lon = location?.lon;
  const air = useModule("air", lat, lon, 1000, versions.air);
  const walk = useModule("walk", lat, lon, radius, versions.walk);
  const quake = useModule("quake", lat, lon, 1000, versions.quake);
  const flood = useModule("flood", lat, lon, 1000, versions.flood);
  const data = { air, walk, quake, flood };
  return { data, scores: Object.fromEntries(pillarKeys.map(key => {
    const result = data[key];
    return [key, result?.status === "ok" ? result.data.score : null];
  })) as Scores,
  retry: (pillar?: Pillar) => setVersions(current => Object.fromEntries(pillarKeys.map(key => [key, current[key] + Number(!pillar || key === pillar)])) as Record<Pillar, number>) };
}

function useModule<K extends Pillar>(key: K, lat: number | undefined, lon: number | undefined, radius: Radius, revision: number): Analysis[K] {
  const [result, setResult] = useState<{ id: string; value: Analysis[K] }>();
  const query = new URLSearchParams({ lat: String(lat), lon: String(lon), radius: String(radius) }).toString();
  const id = `${query}:${revision}`;
  useEffect(() => {
    if (lat === undefined || lon === undefined) return;
    const controller = new AbortController();
    const load = async () => {
      try {
        const response = await fetch(`/api/${paths[key]}?${query}${revision ? "&refresh=1" : ""}`, { signal: controller.signal });
        const value = await response.json();
        if (value.status !== "ok" && value.status !== "error") throw Error("Invalid response");
        if (!controller.signal.aborted) setResult({ id, value });
      } catch {
        if (!controller.signal.aborted) setResult({ id, value: { status: "error", code: "upstream", message: "Envora could not load this data." } });
      }
    };
    void load();
    return () => controller.abort();
  }, [key, lat, lon, query, id, revision]);
  return result?.id === id ? result.value : undefined;
}
