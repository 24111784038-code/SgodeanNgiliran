import { getSessionFromRequest, validateCsrfRequest } from '@/lib/cashier-auth'
import { readLocalCapacityTicket } from '@/lib/capacity-store'
import { canSellTickets, normalizeCashierRole } from '@/lib/cashier-role'
import { findSheetUserByIdentifier } from '@/lib/google-sheets-users'
import {
  checkGoogleSheetsHealth,
  classifyGoogleSheetsError,
  getGoogleSheetsClient,
  isValidTransaction,
  syncTransactionsToSpreadsheet,
} from '@/lib/google-sheets'
import { checkRateLimit, getClientIp } from '@/lib/rate-limit'

const SHEETS_RATE_LIMIT = 30
const SHEETS_WINDOW_MS = 60 * 1000 // 1 menit

async function authorizeRequest(request: Request, options: { requireCsrf: boolean; bucket: string }) {
  if (options.requireCsrf) {
    const csrf = validateCsrfRequest(request)
    if (!csrf.ok) {
      return {
        ok: false as const,
        response: Response.json(
          { error: csrf.error },
          { status: 403, headers: { 'Cache-Control': 'no-store' } },
        ),
      }
    }
  }

  const session = await getSessionFromRequest(request)
  if (!session) {
    return {
      ok: false as const,
      response: Response.json(
        { error: 'Sesi pengelola tidak valid atau sudah berakhir. Silakan masuk kembali.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } },
      ),
    }
  }

  if (!canSellTickets(session.role)) {
    return {
      ok: false as const,
      response: Response.json(
        { error: 'Kasir OUT tidak memiliki akses transaksi tiket.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } },
      ),
    }
  }

  const ip = getClientIp(request)
  const limit = await checkRateLimit(
    `${options.bucket}:${ip}:${session.sub}`,
    SHEETS_RATE_LIMIT,
    SHEETS_WINDOW_MS,
  )
  if (!limit.allowed) {
    return {
      ok: false as const,
      response: Response.json(
        { error: 'Terlalu banyak permintaan sinkronisasi. Silakan tunggu sebentar.' },
        {
          status: 429,
          headers: {
            'Retry-After': String(limit.retryAfterSeconds),
            'Cache-Control': 'no-store',
          },
        },
      ),
    }
  }

  const client = getGoogleSheetsClient()
  if (!client.ok) {
    return {
      ok: false as const,
      response: Response.json(
        {
          connected: false,
          reason: client.reason,
          error: client.error,
        },
        { status: client.status, headers: { 'Cache-Control': 'no-store' } },
      ),
    }
  }

  // Verifikasi izin terkini sebelum transaksi mutasi. Token lama dari
  // akun yang dipindah menjadi Kasir OUT tidak boleh digunakan untuk menjual tiket.
  if (options.requireCsrf && session.username) {
    try {
      const user = await findSheetUserByIdentifier(client.auth, client.spreadsheetId, session.username)
      const role = user && user.username === session.username
        ? normalizeCashierRole(user.role)
        : null
      if (!role || !canSellTickets(role)) {
        return {
          ok: false as const,
          response: Response.json(
            { error: 'Hak akses telah berubah. Silakan masuk kembali.' },
            { status: 403, headers: { 'Cache-Control': 'no-store' } },
          ),
        }
      }
    } catch (error) {
      const classified = classifyGoogleSheetsError(error)
      return {
        ok: false as const,
        response: Response.json(
          { error: classified.error },
          { status: classified.status, headers: { 'Cache-Control': 'no-store' } },
        ),
      }
    }
  }

  return {
    ok: true as const,
    auth: client.auth,
    spreadsheetId: client.spreadsheetId,
  }
}

export async function GET(request: Request) {
  const access = await authorizeRequest(request, { requireCsrf: false, bucket: 'sheets-read' })
  if (!access.ok) return access.response

  try {
    const health = await checkGoogleSheetsHealth(access.auth, access.spreadsheetId)
    return Response.json(health, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    const classified = classifyGoogleSheetsError(error)
    return Response.json(
      {
        connected: false,
        reason: classified.reason,
        error: classified.error,
      },
      { status: classified.status, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}

export async function POST(request: Request) {
  const access = await authorizeRequest(request, { requireCsrf: true, bucket: 'sheets-write' })
  if (!access.ok) return access.response

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'Format permintaan tidak valid.' }, { status: 400 })
  }

  const requestedTransactions =
    body && typeof body === 'object' ? (body as { transactions?: unknown }).transactions : undefined

  if (
    !Array.isArray(requestedTransactions) ||
    requestedTransactions.length < 1 ||
    requestedTransactions.length > 100 ||
    !requestedTransactions.every(isValidTransaction)
  ) {
    return Response.json(
      { error: 'Data transaksi tidak valid atau melebihi batas batch.' },
      { status: 400 },
    )
  }

  try {
    if ((await Promise.all(requestedTransactions.map(transaction => readLocalCapacityTicket(transaction.id)))).some(Boolean)) {
      return Response.json(
        { error: 'Tiket lokal harus dikirim dari antrean sinkronisasi server.' },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      )
    }
    const result = await syncTransactionsToSpreadsheet(
      access.auth,
      access.spreadsheetId,
      requestedTransactions,
    )
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    const classified = classifyGoogleSheetsError(error)
    return Response.json(
      {
        reason: classified.reason,
        error: classified.error,
      },
      { status: classified.status, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
