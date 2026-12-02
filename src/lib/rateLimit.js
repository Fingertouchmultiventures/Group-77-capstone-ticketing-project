// A small fixed-window rate limiter kept in memory, keyed by IP + action.
export function createRateLimiter({ clock, max, windowMs }) {
  const hits = new Map();
  return {
    // Returns true if the request is allowed.
    allow(key) {
      const now = clock.now();
      const entry = hits.get(key);
      if (!entry || now >= entry.resetAt) {
        hits.set(key, { count: 1, resetAt: now + windowMs });
        return true;
      }
      entry.count += 1;
      return entry.count <= max;
    },
    sweep() {
      const now = clock.now();
      for (const [key, entry] of hits) if (now >= entry.resetAt) hits.delete(key);
    },
  };
}
