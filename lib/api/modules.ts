import type { airQuality } from "./air-quality";
import type { walkability } from "./walkability";
import type { earthquakes } from "./earthquake";
import type { flood } from "./flood";
import type { Failure } from "./request";
import type { Pillar } from "../scoring";

type Modules = { air: typeof airQuality; walk: typeof walkability; quake: typeof earthquakes; flood: typeof flood };
export const paths: Record<Pillar, string> = { air: "air-quality", walk: "walkability", quake: "earthquake", flood: "flood" };
export const ttl: Record<Pillar, number> = { air: 900, walk: 21600, quake: 3600, flood: 3600 };
export type Envelope<T> = { status: "ok"; data: T; fetchedAt: string; stale: boolean } |
  { status: "error"; code: Failure; message: string; retryAfter?: number };
export type Analysis = { [K in Pillar]?: Envelope<Awaited<ReturnType<Modules[K]>>> };
