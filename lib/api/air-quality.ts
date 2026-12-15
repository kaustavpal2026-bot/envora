import { z } from "zod";
import type { Coordinates } from "../location";
import { aqiClass, airScore } from "../scoring";
import { endpoint, jsonRequest, malformed } from "./request";

export const pollutants = ["us_aqi", "pm2_5", "pm10", "carbon_monoxide", "nitrogen_dioxide", "sulphur_dioxide", "ozone"] as const;
const measure = z.number().nonnegative().nullable().optional();
const time = z.iso.datetime({ local: true });
const current = z.object({ time, us_aqi: measure, pm2_5: measure, pm10: measure, carbon_monoxide: measure,
  nitrogen_dioxide: measure, sulphur_dioxide: measure, ozone: measure });
const hourly = z.object({ time: z.array(time), us_aqi: z.array(measure).optional(), pm2_5: z.array(measure).optional() });
const response = z.object({ current: current.nullish(), hourly: hourly.nullish() });

export async function airQuality(position: Coordinates) {
  const parsed = response.safeParse(await jsonRequest(endpoint("https://air-quality-api.open-meteo.com/v1/air-quality", {
    latitude: position.lat, longitude: position.lon, timezone: "GMT", current: pollutants.join(","),
    hourly: "us_aqi,pm2_5", past_hours: 24, forecast_hours: 48,
  }), {}, 22000));
  if (!parsed.success || (!Object.hasOwn(parsed.data, "current") && !Object.hasOwn(parsed.data, "hourly"))) throw malformed();
  const now = parsed.data.current ?? null;
  const hours = parsed.data.hourly;
  if (hours && [hours.us_aqi, hours.pm2_5].some(values => values && values.length !== hours.time.length)) throw malformed();
  const aqi = now?.us_aqi ?? null;
  return { current: now, aqi, classification: aqi === null ? null : aqiClass(aqi), score: aqi === null ? null : airScore(aqi),
    trend: hours?.time.map((time, index) => ({ time, aqi: hours.us_aqi?.[index] ?? null, pm25: hours.pm2_5?.[index] ?? null })) ?? [] };
}
