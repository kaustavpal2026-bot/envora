import { ProviderError, type Failure } from "./request";
import type { Snapshot } from "./data-cache";
import type { Envelope } from "./modules";

const entries = new Map<string, { data: unknown; timestamp: number }>();
const inflight = new Map<string, Promise<Envelope<unknown>>>();
const cooldown = new Map<string, number>();
const budgets = new Map<string, { count: number; expires: number }>();
const maxEntries = 250;
const staleLimits = { air: 3600, walk: 86400, quake: 86400, flood: 10800, baseline: 5184000, photon: 86400 } as const;

export function limited(key: string, max: number, window = 60000) {
  const now = Date.now();
  for (const [id, record] of budgets) if (record.expires <= now) budgets.delete(id);
  const record = budgets.get(key) ?? { count: 0, expires: now + window };
  if (record.count >= max) throw new ProviderError("rate-limit", "Too many requests. Try again shortly.", Math.ceil((record.expires - now) / 1000));
  if (budgets.size >= 3000 && !budgets.has(key)) throw new ProviderError("rate-limit", "Envora is busy. Try again shortly.", 60);
  record.count++;
  budgets.set(key, record);
}

export function failure(error: unknown): Extract<Envelope<never>, { status: "error" }> {
  if (error instanceof ProviderError) return { status: "error", code: error.code, message: error.message, retryAfter: error.retryAfter };
  return { status: "error", code: "upstream", message: "Data could not be loaded. Try again shortly." };
}

export function status(code: Failure) {
  return { invalid: 400, credentials: 503, "rate-limit": 429, timeout: 504, malformed: 502, upstream: 502, unavailable: 503 }[code];
}

export async function cached<T>(key: string, lifetime: number, force: boolean, provider: keyof typeof staleLimits | "geocode", load: () => Promise<T>, shared?: (refresh: boolean) => Promise<Snapshot<T>>): Promise<Envelope<T>> {
  const previous = entries.get(key);
  const age = previous ? (Date.now() - previous.timestamp) / 1000 : Infinity;
  const fromCache = (stale: boolean): Envelope<T> => ({ status: "ok", data: previous!.data as T, fetchedAt: new Date(previous!.timestamp).toISOString(), stale });
  if (previous && age < (force ? Math.min(lifetime, 30) : lifetime)) return fromCache(false);
  const existing = inflight.get(key);
  if (existing) return existing as Promise<Envelope<T>>;
  if (inflight.size >= 35 || (provider === "walk" && Array.from(inflight.keys()).filter(item => item.startsWith("walk:")).length >= 4)) return failure(new ProviderError("rate-limit", "Envora is busy. Try again shortly.", 10));
  const task = (async (): Promise<Envelope<T>> => {
    try {
      const until = cooldown.get(provider) ?? 0;
      if (until > Date.now()) throw new ProviderError("rate-limit", "The provider is rate limited. Try again shortly.", Math.ceil((until - Date.now()) / 1000));
      if (provider === "geocode") limited("opencage", 1, 1000);
      if (provider === "photon") limited("photon-upstream", 45);
      const fresh = async () => ({ data: await load(), timestamp: Date.now() });
      let snapshot = shared ? await shared(force) : await fresh();
      if (provider !== "geocode" && Date.now() - snapshot.timestamp > staleLimits[provider] * 1000)
        snapshot = await fresh();
      const { data, timestamp } = snapshot;
      entries.delete(key);
      entries.set(key, { data, timestamp });
      if (entries.size > maxEntries) entries.delete(entries.keys().next().value!);
      return { status: "ok", data, fetchedAt: new Date(timestamp).toISOString(), stale: Date.now() - timestamp >= lifetime * 1000 };
    } catch (error) {
      const result = failure(error);
      if (result.code === "rate-limit" && result.retryAfter) cooldown.set(provider, Date.now() + result.retryAfter * 1000);
      if (previous && provider !== "geocode" && age <= staleLimits[provider] && ["rate-limit", "upstream", "timeout", "unavailable", "malformed"].includes(result.code))
        return fromCache(true);
      return result;
    }
  })();
  inflight.set(key, task);
  try { return await task; } finally { inflight.delete(key); }
}
