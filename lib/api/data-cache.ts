import { revalidateTag, unstable_cache } from "next/cache";

export type Snapshot<T> = { data: T; timestamp: number };

export function sharedCache<T>(key: string, seconds: number, load: () => Promise<T>) {
  return async (refresh: boolean): Promise<Snapshot<T>> => {
    const fetchSnapshot = async () => ({ data: await load(), timestamp: Date.now() });
    if (process.env.NODE_ENV !== "production") return fetchSnapshot();
    const tag = `envora-v1:${key}`;
    if (refresh) revalidateTag(tag, { expire: 0 });
    return unstable_cache(fetchSnapshot, [tag], { revalidate: seconds, tags: [tag] })();
  };
}
