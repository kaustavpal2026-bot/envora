export type Failure = "invalid" | "credentials" | "rate-limit" | "timeout" | "upstream" | "malformed" | "unavailable";
export class ProviderError extends Error {
  constructor(public code: Failure, message: string, public retryAfter?: number) { super(message); }
}
export const malformed = () => new ProviderError("malformed", "The provider returned an invalid or incomplete response.");

export async function jsonRequest(url: URL | string, init: RequestInit = {}, timeout = 8500): Promise<unknown> {
  const signal = AbortSignal.timeout(timeout);
  try {
    const response = await fetch(url, { ...init, signal, cache: "no-store" });
    if (!response.ok) {
      if ([401, 403].includes(response.status)) throw new ProviderError("credentials", "Provider access was denied.");
      if ([402, 429].includes(response.status)) {
        const header = response.headers.get("retry-after");
        const delay = header === null ? undefined : /^\d+$/.test(header) ? Number(header) : (Date.parse(header) - Date.now()) / 1000;
        throw new ProviderError("rate-limit", "The provider is rate limited. Try again shortly.", Number.isFinite(delay) ? Math.max(1, Math.ceil(delay!)) : undefined);
      }
      if ([408, 504].includes(response.status)) throw new ProviderError("timeout", "The provider timed out.");
      throw new ProviderError("upstream", "The provider is temporarily unavailable.");
    }
    try { return await response.json(); }
    catch { if (signal.aborted) throw new ProviderError("timeout", "The provider timed out."); throw malformed(); }
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    if (signal.aborted) throw new ProviderError("timeout", "The provider timed out.");
    throw new ProviderError("upstream", "The provider could not be reached.");
  }
}

export function endpoint(base: string, values: Record<string, string | number>) {
  const url = new URL(base);
  Object.entries(values).forEach(([key, value]) => url.searchParams.set(key, String(value)));
  return url;
}
