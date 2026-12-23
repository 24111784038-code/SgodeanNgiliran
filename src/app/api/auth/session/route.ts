import {
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  createSessionToken,
  getSessionFromRequest,
  readCookieFromRequest,
  revokeSessionToken,
  SESSION_COOKIE_NAME,
  validateCsrfRequest,
  verifyCashierPassword,
} from '@/lib/cashier-auth'
import {
  getClientIp,
  peekRateLimit,
  recordRateLimitFailure,
  resetRateLimit,
} from '@/lib/rate-limit'

const LOGIN_MAX_ATTEMPTS = 5
const LOGIN_WINDOW_MS = 15 * 60 * 1000 // 15 menit

export async function GET(request: Request) {
  const session = await getSessionFromRequest(request)
  if (!session) {
    return Response.json(
      { authenticated: false },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  }

  return Response.json(
    {
      authenticated: true,
      role: session.role,
      username: session.username,
      name: session.name,
      expiresAt: session.exp * 1000,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}

export async function POST(request: Request) {
  const csrf = validateCsrfRequest(request)
  if (!csrf.ok) {
    return Response.json({ error: csrf.error }, { status: 403 })
  }

  const ip = getClientIp(request)
  const limitKey = `auth-login:${ip}`
  const limitStatus = await peekRateLimit(limitKey, LOGIN_MAX_ATTEMPTS)
  if (!limitStatus.allowed) {
    return Response.json(
      {
        error: `Terlalu banyak percobaan login gagal. Coba lagi dalam ${limitStatus.retryAfterSeconds} detik.`,
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(limitStatus.retryAfterSeconds),
          'Cache-Control': 'no-store',
        },
      },
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'Format permintaan tidak valid.' }, { status: 400 })
  }

  const password =
    body && typeof body === 'object'
      ? ((body as { password?: unknown; pin?: unknown }).password ??
        (body as { pin?: unknown }).pin)
      : undefined

  if (typeof password !== 'string' || password.trim().length === 0) {
    return Response.json({ error: 'PIN/Password pengelola wajib diisi.' }, { status: 400 })
  }

  const verification = verifyCashierPassword(password)
  if (verification.misconfigured) {
    return Response.json(
      { error: 'Layanan autentikasi belum siap. Hubungi administrator sistem.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  if (!verification.ok) {
    const failed = await recordRateLimitFailure(limitKey, LOGIN_MAX_ATTEMPTS, LOGIN_WINDOW_MS)
    if (!failed.allowed) {
      return Response.json(
        {
          error: `Terlalu banyak percobaan login gagal. Coba lagi dalam ${failed.retryAfterSeconds} detik.`,
        },
        {
          status: 429,
          headers: {
            'Retry-After': String(failed.retryAfterSeconds),
            'Cache-Control': 'no-store',
          },
        },
      )
    }

    return Response.json(
      { error: 'PIN/Password pengelola tidak sesuai.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  await resetRateLimit(limitKey)
  const { token, payload, maxAgeSeconds } = createSessionToken()

  return Response.json(
    {
      authenticated: true,
      role: payload.role,
      expiresAt: payload.exp * 1000,
    },
    {
      status: 200,
      headers: {
        'Set-Cookie': buildSessionCookieHeader(request, token, maxAgeSeconds),
        'Cache-Control': 'no-store',
      },
    },
  )
}

export async function DELETE(request: Request) {
  const csrf = validateCsrfRequest(request)
  if (!csrf.ok) {
    return Response.json({ error: csrf.error }, { status: 403 })
  }

  const token = readCookieFromRequest(request, SESSION_COOKIE_NAME)
  await revokeSessionToken(token)

  return Response.json(
    { authenticated: false },
    {
      status: 200,
      headers: [
        ['Set-Cookie', buildClearSessionCookieHeader(request)],
        ['Set-Cookie', 'payload-token=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'],
        ['Cache-Control', 'no-store'],
      ],
    },
  )
}
