import { hashPasswordScrypt, validateCsrfRequest } from '@/lib/cashier-auth'
import { classifyGoogleSheetsError, getGoogleSheetsClient } from '@/lib/google-sheets'
import { createSheetUser } from '@/lib/google-sheets-users'
import { checkRateLimit, getClientIp } from '@/lib/rate-limit'

const REGISTER_LIMIT = 10
const REGISTER_WINDOW_MS = 15 * 60 * 1000

export async function POST(request: Request) {
  const csrf = validateCsrfRequest(request)
  if (!csrf.ok) {
    return Response.json({ error: csrf.error }, { status: 403 })
  }

  const ip = getClientIp(request)
  const limit = await checkRateLimit(`auth-register:${ip}`, REGISTER_LIMIT, REGISTER_WINDOW_MS)
  if (!limit.allowed) {
    return Response.json(
      { error: `Terlalu banyak percobaan pendaftaran. Coba lagi dalam ${limit.retryAfterSeconds} detik.` },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } },
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'Format permintaan tidak valid.' }, { status: 400 })
  }

  const data = (body && typeof body === 'object' ? body : {}) as {
    name?: unknown
    username?: unknown
    email?: unknown
    password?: unknown
  }

  const name = typeof data.name === 'string' ? data.name.trim() : ''
  const username = typeof data.username === 'string' ? data.username.trim().toLowerCase() : ''
  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : ''
  const password = typeof data.password === 'string' ? data.password : ''

  if (!name || !username || !email || password.length < 6 || password.length > 128) {
    return Response.json(
      { error: 'Nama, username, email, dan password (6-128 karakter) wajib diisi.' },
      { status: 400 },
    )
  }

  if (!/^[a-z0-9_.-]{3,30}$/.test(username)) {
    return Response.json(
      { error: 'Username hanya boleh berisi huruf kecil, angka, titik, atau underscore (3-30 karakter).' },
      { status: 400 },
    )
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return Response.json({ error: 'Format email tidak valid.' }, { status: 400 })
  }

  const client = getGoogleSheetsClient()
  if (!client.ok) {
    return Response.json({ error: client.error }, { status: client.status })
  }

  try {
    const passwordHash = hashPasswordScrypt(password)
    const created = await createSheetUser(client.auth, client.spreadsheetId, {
      name,
      username,
      email,
      passwordHash,
    })

    if (!created.ok) {
      return Response.json({ error: created.error }, { status: 409 })
    }

    return Response.json(
      {
        ok: true,
        user: created.user,
      },
      { status: 201, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    const classified = classifyGoogleSheetsError(error)
    return Response.json({ error: classified.error }, { status: classified.status })
  }
}
