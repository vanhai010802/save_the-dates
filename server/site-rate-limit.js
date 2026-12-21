import { createHash } from 'node:crypto';
import { redisConfigured, redisCommand, redisKey } from '../api/_redis.js';

const WINDOW_MS = 10 * 60 * 1000, LIMIT = 10, buckets = new Map();
const increment = `local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return {n, redis.call('PTTL', KEYS[1])}`;

export async function siteLoginLimit(ip, now = Date.now()) {
  const key = createHash('sha256').update(String(ip || 'unknown')).digest('hex');
  if (redisConfigured()) {
    const [count, ttl] = await redisCommand(['EVAL', increment, 1, redisKey(`login:${key}`), WINDOW_MS]);
    return { allowed: count <= LIMIT, retryAfter: Math.max(1, Math.ceil(ttl / 1000)) };
  }
  // Local/instance fallback. Redis, when configured, enforces the same limit
  // across all production function instances. Generated passwords have 128 bits.
  for (const [id, bucket] of buckets) if (bucket.until <= now) buckets.delete(id);
  if (!buckets.has(key) && buckets.size >= 10000) return {allowed:false, retryAfter:600};
  let bucket = buckets.get(key);
  if (!bucket) { bucket = {count:0, until:now + WINDOW_MS}; buckets.set(key, bucket); }
  bucket.count++;
  return {allowed:bucket.count <= LIMIT, retryAfter:Math.max(1, Math.ceil((bucket.until - now) / 1000))};
}
