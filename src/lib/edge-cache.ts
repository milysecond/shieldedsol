/**
 * Short TTL cache used on the Worker (and locally).
 * L1: in-isolate memory. L2: Cache API (caches.default) when the runtime
 * provides it, so other isolates in the same colo can reuse the result.
 *
 * Never throws from the cache layer; a miss just calls `load`.
 */
const memory = new Map<string, { exp: number; value: unknown }>();

const CACHE_ORIGIN = 'https://www.shieldedsol.com';

function memoryGet<T>(key: string): T | undefined {
  const hit = memory.get(key);
  if (!hit) return undefined;
  if (Date.now() > hit.exp) {
    memory.delete(key);
    return undefined;
  }
  return hit.value as T;
}

function memorySet<T>(key: string, value: T, ttlMs: number) {
  memory.set(key, { exp: Date.now() + ttlMs, value });
}

function cfCache(): Cache | undefined {
  try {
    const c = (globalThis as { caches?: { default?: Cache } }).caches?.default;
    return c;
  } catch {
    return undefined;
  }
}

function cacheRequest(key: string): Request {
  return new Request(`${CACHE_ORIGIN}/__cache/${encodeURIComponent(key)}`);
}

export async function cachedJson<T>(
  key: string,
  ttlMs: number,
  load: () => Promise<T | null>
): Promise<T | null> {
  const mem = memoryGet<T>(key);
  if (mem !== undefined) return mem;

  const cache = cfCache();
  if (cache) {
    try {
      const hit = await cache.match(cacheRequest(key));
      if (hit && hit.ok) {
        const value = (await hit.json()) as T;
        memorySet(key, value, ttlMs);
        return value;
      }
    } catch (err) {
      console.error('edge-cache match failed:', err);
    }
  }

  const value = await load();
  if (value == null) return null;
  memorySet(key, value, ttlMs);
  if (cache) {
    try {
      const ttlSec = Math.max(1, Math.ceil(ttlMs / 1000));
      await cache.put(
        cacheRequest(key),
        new Response(JSON.stringify(value), {
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': `public, max-age=${ttlSec}`,
          },
        })
      );
    } catch (err) {
      console.error('edge-cache put failed:', err);
    }
  }
  return value;
}

/** Cache a Response (e.g. a generated OG PNG). Returns a fresh clone. */
export async function cachedResponse(
  key: string,
  ttlMs: number,
  load: () => Promise<Response>
): Promise<Response> {
  const cache = cfCache();
  if (cache) {
    try {
      const hit = await cache.match(cacheRequest(key));
      if (hit && hit.ok) return hit.clone();
    } catch (err) {
      console.error('edge-cache response match failed:', err);
    }
  }
  const res = await load();
  if (cache && res.ok) {
    try {
      const ttlSec = Math.max(1, Math.ceil(ttlMs / 1000));
      const headers = new Headers(res.headers);
      if (!headers.has('Cache-Control')) {
        headers.set(
          'Cache-Control',
          `public, max-age=${ttlSec}, s-maxage=${ttlSec}, stale-while-revalidate=${ttlSec * 2}`
        );
      }
      const stored = new Response(await res.clone().arrayBuffer(), {
        status: res.status,
        headers,
      });
      await cache.put(cacheRequest(key), stored);
    } catch (err) {
      console.error('edge-cache response put failed:', err);
    }
  }
  return res;
}
