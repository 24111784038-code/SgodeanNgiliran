if (typeof window !== 'undefined') {
  throw new Error('src/lib/rate-limit.ts hanya boleh dijalankan di server.')
}

type BucketEntry = {
  count: number
  resetAt: number
}

const buckets = new Map<string, BucketEntry>()

function pruneExpired(now: number) {
  if (buckets.size < 500) return
  for (const [key, entry] of buckets.entries()) {
    if (entry.resetAt <= now) {
      buckets.delete(key)
    }
  }
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first) return first
  }
  const realIp = request.headers.get('x-real-ip')?.trim()
  if (realIp) return realIp
  return 'local-client'
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): {
  allowed: boolean
  remaining: number
  retryAfterSeconds: number
} {
  const now = Date.now()
  pruneExpired(now)

  const existing = buckets.get(key)
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs })
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      retryAfterSeconds: Math.ceil(windowMs / 1000),
    }
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    }
  }

  existing.count += 1
  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  }
}

export function peekRateLimit(
  key: string,
  limit: number,
): {
  allowed: boolean
  retryAfterSeconds: number
} {
  const now = Date.now()
  const existing = buckets.get(key)
  if (!existing || existing.resetAt <= now) {
    return { allowed: true, retryAfterSeconds: 0 }
  }
  if (existing.count >= limit) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    }
  }
  return { allowed: true, retryAfterSeconds: 0 }
}

export function recordRateLimitFailure(key: string, limit: number, windowMs: number) {
  return checkRateLimit(key, limit, windowMs)
}

export function resetRateLimit(key: string) {
  buckets.delete(key)
}
