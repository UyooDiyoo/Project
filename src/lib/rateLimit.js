export function createRateLimiter({ limit = 5, windowMs = 60 * 1000 } = {}) {
  const attempts = new Map();
  return {
    consume(ip, action = 'default') {
      const key = `${action}:${ip ?? 'unknown'}`;
      const now = Date.now();
      const bucket = attempts.get(key);
      if (!bucket || bucket.expiresAt <= now) {
        attempts.set(key, { count: 1, expiresAt: now + windowMs });
        return true;
      }
      if (bucket.count >= limit) return false;
      bucket.count += 1;
      return true;
    },
  };
}
