// In-memory request de-duplication, so an AI agent stuck in a loop can't spam
// identical requests upstream. Identical (tool, params) calls share one
// in-flight request, and its outcome (success or error) is reused for ttlMs
// after it settles.

interface Entry<T> {
  promise: Promise<T>;
  /** Epoch ms after which the entry is stale; Infinity while in flight. */
  expires: number;
}

export class DedupCache<T> {
  private readonly entries = new Map<string, Entry<T>>();

  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries = 500,
  ) {}

  /** Runs fn, or returns the shared result of an identical call made within ttlMs. */
  async run(key: string, fn: () => Promise<T>): Promise<{ value: T; cached: boolean }> {
    const now = Date.now();
    const hit = this.entries.get(key);
    if (hit && now < hit.expires) return { value: await hit.promise, cached: true };

    this.prune(now);
    const entry: Entry<T> = { promise: fn(), expires: Infinity };
    this.entries.set(key, entry);
    try {
      return { value: await entry.promise, cached: false };
    } catch (e) {
      this.entries.delete(key); // never cache a thrown error past the requests already waiting on it
      throw e;
    } finally {
      if (this.entries.get(key) === entry) entry.expires = Date.now() + this.ttlMs;
    }
  }

  private prune(now: number): void {
    for (const [k, e] of this.entries) if (now >= e.expires) this.entries.delete(k);
    // Still full (many distinct in-flight keys): drop the oldest.
    while (this.entries.size >= this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }
}

/** Order-independent cache key for a tool call. */
export function dedupKey(tool: string, params: Record<string, unknown>): string {
  const sorted = Object.keys(params)
    .sort()
    .filter((k) => params[k] !== undefined)
    .map((k) => [k, params[k]]);
  return `${tool}:${JSON.stringify(sorted)}`;
}
