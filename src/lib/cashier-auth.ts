import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { isCashierRole, type CashierRole } from './cashier-role'
import { canUseOfflineSession, revokeOfflineSession, type OfflineRef } from './offline-cashier-auth'
import { useCloudStorage, isCloudSessionRevoked } from './cloud-db'

if (typeof window !== 'undefined') {
  throw new Error('src/lib/cashier-auth.ts hanya boleh dijalankan di server.')
}

export const SESSION_COOKIE_NAME = 'segodean_cashier_session'
const DEFAULT_SESSION_TTL_SECONDS = 8 * 60 * 60 // 8 jam (1 shift kasir)
const MIN_SESSION_TTL_SECONDS = 300
const MAX_SESSION_TTL_SECONDS = 86400

export type CashierSessionPayload = {
  sub: 'cashier-admin'
  role: CashierRole
  username?: string
  name?: string
  iat: number
  exp: number
  jti: string
  offlineRef?: OfflineRef
}

// Daftar JTI sesi yang sudah logout sebelum waktu kedaluwarsa (in-memory per instance)
const revokedTokens = new Map<string, number>()

function pruneRevokedTokens(nowMs: number) {
  for (const [jti, expMs] of revokedTokens.entries()) {
    if (expMs <= nowMs) {
      revokedTokens.delete(jti)
    }
  }
}

function getSessionSecret(): string | null {
  const secret = process.env.CASHIER_SESSION_SECRET?.trim()
  if (!secret || secret.length < 32) {
    return null
  }
  return secret
}

function getSessionTtlSeconds(): number {
  const raw = process.env.CASHIER_SESSION_TTL_SECONDS
  if (!raw) return DEFAULT_SESSION_TTL_SECONDS
  const parsed = Number.parseInt(raw, 10)
  if (!Number.isFinite(parsed)) return DEFAULT_SESSION_TTL_SECONDS
  return Math.min(MAX_SESSION_TTL_SECONDS, Math.max(MIN_SESSION_TTL_SECONDS, parsed))
}

export function isCashierAuthConfigured(): boolean {
  const hash = process.env.CASHIER_ADMIN_PASSWORD_HASH?.trim()
  const secret = getSessionSecret()
  return Boolean(hash && parseScryptHash(hash) && secret)
}

function parseScryptHash(stored: string): { salt: Buffer; key: Buffer } | null {
  const parts = stored.trim().split('$')
  if (parts.length !== 3 || parts[0] !== 'scrypt') return null
  const [, saltHex, keyHex] = parts
  if (!saltHex || !keyHex || !/^[0-9a-f]+$/i.test(saltHex) || !/^[0-9a-f]+$/i.test(keyHex)) {
    return null
  }
  const salt = Buffer.from(saltHex, 'hex')
  const key = Buffer.from(keyHex, 'hex')
  if (salt.length < 8 || key.length < 32) return null
  return { salt, key }
}

export function hashPasswordScrypt(password: string): string {
  const salt = randomBytes(16)
  const key = scryptSync(password, salt, 64)
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`
}

export function verifyPasswordScrypt(candidate: string, storedHash: string): boolean {
  const parsed = parseScryptHash(storedHash)
  if (!parsed) return false
  if (typeof candidate !== 'string' || candidate.length === 0 || candidate.length > 128) {
    return false
  }
  const derived = scryptSync(candidate, parsed.salt, parsed.key.length)
  if (derived.length !== parsed.key.length) {
    return false
  }
  return timingSafeEqual(derived, parsed.key)
}

export function verifyCashierPassword(candidate: string): {
  ok: boolean
  misconfigured?: boolean
} {
  const storedHash = process.env.CASHIER_ADMIN_PASSWORD_HASH?.trim()
  const sessionSecret = getSessionSecret()
  if (!storedHash || !sessionSecret) {
    console.error('[cashier-auth] Konfigurasi autentikasi server belum lengkap atau tidak valid.')
    return { ok: false, misconfigured: true }
  }

  const parsed = parseScryptHash(storedHash)
  if (!parsed) {
    console.error('[cashier-auth] Format hash password pengelola tidak valid.')
    return { ok: false, misconfigured: true }
  }

  if (typeof candidate !== 'string' || candidate.length === 0 || candidate.length > 128) {
    return { ok: false }
  }

  const derived = scryptSync(candidate, parsed.salt, parsed.key.length)
  if (derived.length !== parsed.key.length) {
    return { ok: false }
  }

  return { ok: timingSafeEqual(derived, parsed.key) }
}

function signPayload(encodedPayload: string, secret: string): string {
  return createHmac('sha256', secret).update(encodedPayload).digest('base64url')
}

export function createSessionToken(meta?: { username?: string; name?: string; role?: CashierRole; offlineRef?: OfflineRef; validUntil?: number }): {
  token: string
  payload: CashierSessionPayload
  maxAgeSeconds: number
} {
  const secret = getSessionSecret()
  if (!secret) {
    throw new Error('Session secret belum dikonfigurasi.')
  }

  const nowSeconds = Math.floor(Date.now() / 1000)
  const maxAgeSeconds = meta?.offlineRef
    ? Math.min(getSessionTtlSeconds(), Math.floor((meta.validUntil ?? 0) / 1000) - nowSeconds)
    : getSessionTtlSeconds()
  if (!Number.isSafeInteger(maxAgeSeconds) || maxAgeSeconds < 1) throw new Error('Validasi offline kedaluwarsa.')
  const payload: CashierSessionPayload = {
    sub: 'cashier-admin',
    role: meta?.role ?? 'pengelola',
    ...(meta?.username ? { username: meta.username } : {}),
    ...(meta?.name ? { name: meta.name } : {}),
    iat: nowSeconds,
    exp: nowSeconds + maxAgeSeconds,
    jti: randomBytes(16).toString('hex'),
    ...(meta?.offlineRef ? { offlineRef: meta.offlineRef } : {}),
  }

  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  const signature = signPayload(encodedPayload, secret)

  return {
    token: `${encodedPayload}.${signature}`,
    payload,
    maxAgeSeconds,
  }
}

export async function verifySessionToken(token: string | undefined | null): Promise<CashierSessionPayload | null> {
  if (!token || typeof token !== 'string') return null
  const secret = getSessionSecret()
  if (!secret) return null

  const dotIndex = token.indexOf('.')
  if (dotIndex <= 0 || dotIndex === token.length - 1) return null

  const encodedPayload = token.slice(0, dotIndex)
  const providedSig = token.slice(dotIndex + 1)
  if (!encodedPayload || !providedSig) return null

  const expectedSig = signPayload(encodedPayload, secret)
  const providedBuf = Buffer.from(providedSig, 'utf8')
  const expectedBuf = Buffer.from(expectedSig, 'utf8')
  if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
    return null
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
    ) as Partial<CashierSessionPayload>

    if (
      decoded.sub !== 'cashier-admin' ||
      !isCashierRole(decoded.role) ||
      typeof decoded.iat !== 'number' ||
      typeof decoded.exp !== 'number' ||
      typeof decoded.jti !== 'string' ||
      decoded.jti.length < 16
    ) {
      return null
    }

    const nowMs = Date.now()
    if (nowMs >= decoded.exp * 1000) {
      return null
    }

    pruneRevokedTokens(nowMs)
    if (revokedTokens.has(decoded.jti) || (useCloudStorage() && await isCloudSessionRevoked(decoded.jti))) {
      return null
    }

    if (decoded.offlineRef && (!decoded.username ||
      !await canUseOfflineSession(decoded.offlineRef, decoded.username, decoded.role, decoded.jti))) return null
    return decoded as CashierSessionPayload
  } catch {
    return null
  }
}

export async function revokeSessionToken(token: string | undefined | null): Promise<void> {
  const payload = await verifySessionToken(token)
  if (!payload) return
  pruneRevokedTokens(Date.now())
  revokedTokens.set(payload.jti, payload.exp * 1000)
  if (payload.offlineRef || useCloudStorage()) {
    // Persist logout of offline-issued sessions across local server restarts.
    await revokeOfflineSession(payload.jti, payload.exp * 1000)
  }
}

export function readCookieFromRequest(request: Request, cookieName: string): string | null {
  const cookieHeader = request.headers.get('cookie')
  if (!cookieHeader) return null

  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=')
    if (eqIndex <= 0) continue
    const name = part.slice(0, eqIndex).trim()
    if (name === cookieName) {
      const rawValue = part.slice(eqIndex + 1).trim()
      try {
        return decodeURIComponent(rawValue)
      } catch {
        return rawValue
      }
    }
  }
  return null
}

export async function getSessionFromRequest(request: Request): Promise<CashierSessionPayload | null> {
  const token = readCookieFromRequest(request, SESSION_COOKIE_NAME)
  return await verifySessionToken(token)
}

function shouldUseSecureCookie(request: Request): boolean {
  if (process.env.NODE_ENV !== 'production') return false
  try {
    const url = new URL(request.url)
    const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim()
    if (forwardedProto === 'https' || url.protocol === 'https:') return true
    // Pada host non-lokal di produksi, wajib Secure
    return url.hostname !== 'localhost' && url.hostname !== '127.0.0.1'
  } catch {
    return true
  }
}

export function buildSessionCookieHeader(
  request: Request,
  token: string,
  maxAgeSeconds: number,
): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${maxAgeSeconds}`,
  ]
  if (shouldUseSecureCookie(request)) {
    parts.push('Secure')
  }
  return parts.join('; ')
}

export function buildClearSessionCookieHeader(request: Request): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ]
  if (shouldUseSecureCookie(request)) {
    parts.push('Secure')
  }
  return parts.join('; ')
}

function getExpectedOrigins(request: Request): Set<string> {
  const allowed = new Set<string>()
  const host =
    request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
    request.headers.get('host')?.trim()
  const proto =
    request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() ||
    (request.url.startsWith('https://') ? 'https' : 'http')

  if (host) {
    allowed.add(`${proto}://${host}`)
    allowed.add(`https://${host}`)
    allowed.add(`http://${host}`)
  }

  try {
    allowed.add(new URL(request.url).origin)
  } catch {
    // Abaikan URL tidak valid
  }

  if (process.env.FIGMA_PUBLIC_URL) {
    try {
      allowed.add(new URL(process.env.FIGMA_PUBLIC_URL).origin)
    } catch {
      // Abaikan URL env tidak valid
    }
  }

  return allowed
}

/**
 * Validasi CSRF untuk request mutasi (POST/DELETE/PUT/PATCH).
 * Menolak request cross-site, mismatch Origin/Referer, serta memastikan
 * request mutasi membawa header fetch X-Requested-With saat datang dari browser.
 */
export function validateCsrfRequest(request: Request): { ok: true } | { ok: false; error: string } {
  const fetchSite = request.headers.get('sec-fetch-site')
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
    return { ok: false, error: 'Permintaan lintas situs ditolak.' }
  }

  const allowedOrigins = getExpectedOrigins(request)
  const origin = request.headers.get('origin')
  if (origin) {
    if (!allowedOrigins.has(origin)) {
      return { ok: false, error: 'Asal permintaan tidak valid.' }
    }
  } else {
    const referer = request.headers.get('referer')
    if (referer) {
      try {
        const refererOrigin = new URL(referer).origin
        if (!allowedOrigins.has(refererOrigin)) {
          return { ok: false, error: 'Referrer permintaan tidak valid.' }
        }
      } catch {
        return { ok: false, error: 'Referrer permintaan tidak valid.' }
      }
    }
  }

  const requestedWith = request.headers.get('x-requested-with')
  if (requestedWith !== 'Segodean-POS') {
    return { ok: false, error: 'Header keamanan permintaan tidak valid.' }
  }

  return { ok: true }
}
