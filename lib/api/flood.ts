import { z } from "zod";
import type { Coordinates } from "../location";
import { floodClass, floodScore, percentile } from "../scoring";
import { endpoint, jsonRequest, malformed } from "./request";

const response = z.object({ latitude: z.number(), longitude: z.number(), daily: z.object({
  time: z.array(z.iso.date()), river_discharge: z.array(z.number().nonnegative().nullable()),
}) });
const isoDate = (date: Date) => date.toISOString().slice(0, 10);
const baselineStart = "2012-01-01";
const baselineEnd = "2021-12-31";

type FloodSeries = z.infer<typeof response>;
export type BaselineLoader = (load: () => Promise<FloodSeries>) => Promise<FloodSeries>;

export async function flood(position: Coordinates, now = new Date(), baseline: BaselineLoader = load => load()) {
  const settings = { latitude: position.lat, longitude: position.lon, timezone: "GMT", daily: "river_discharge" };
  const base = "https://flood-api.open-meteo.com/v1/flood";
  async function request(options: Record<string, string | number>, timeout: number) {
    const parsed = response.safeParse(await jsonRequest(endpoint(base, { ...settings, ...options }), {}, timeout));
    if (!parsed.success || parsed.data.daily.time.length !== parsed.data.daily.river_discharge.length) throw malformed();
    return parsed.data;
  }
  const [short, historical] = await Promise.allSettled([
    request({ past_days: 7, forecast_days: 8 }, 22000),
    baseline(() => request({ start_date: baselineStart, end_date: baselineEnd }, 30000)),
  ]);
  if (short.status === "rejected") throw short.reason;
  const today = isoDate(now);
  const trend = short.value.daily.time.map((time, index) => ({ time, discharge: short.value.daily.river_discharge[index] }));
  const discharge = trend.find(item => item.time === today)?.discharge ?? null;
  const sameCell = historical.status === "fulfilled" && short.value.latitude === historical.value.latitude && short.value.longitude === historical.value.longitude;
  const baselineDaily = historical.status === "fulfilled" && sameCell ? historical.value.daily : null;
  const dateSeason = (iso: string) => {
    const date = new Date(`2000-${iso.slice(5)}T00:00:00Z`);
    return Math.floor((date.getTime() - Date.UTC(2000, 0, 1)) / 86400000);
  };
  const day = dateSeason(today);
  const picks = baselineDaily?.time.flatMap((time, index) => {
    const delta = Math.abs(dateSeason(time) - day);
    const value = baselineDaily.river_discharge[index];
    return value !== null && Math.min(delta, 366 - delta) <= 30 ? [{ time, value }] : [];
  }) ?? [];
  const samples = picks.map(item => item.value);
  const years = new Set(picks.map(item => item.time.slice(0, 4))).size;
  const rank = discharge !== null && samples.length >= 180 && years >= 5 && samples.some(value => value !== samples[0]) ?
    percentile(discharge, samples) : null;
  return { date: today, discharge, trend, rank, samples: samples.length, years, baselineStart, baselineEnd,
    classification: rank === null ? null : floodClass(rank), score: rank === null ? null : floodScore(rank),
    baselineIssue: historical.status === "rejected" ? "Historical baseline could not be fetched." :
      !sameCell ? "The historical and current model cells differ." :
      rank === null && discharge !== null ? "The seasonal baseline has insufficient comparable data." : null };
}
