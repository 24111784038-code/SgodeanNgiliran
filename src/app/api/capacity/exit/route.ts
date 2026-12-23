import { getSessionFromRequest, validateCsrfRequest } from '@/lib/cashier-auth'
import { canRecordExit } from '@/lib/cashier-role'
import {
  CapacityError, readCapacity, readCapacityEvent, readRecentCapacityEvents, recordCapacityExit,
} from '@/lib/capacity-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'no-store' }

async function authorize(request: Request) {
  const session = await getSessionFromRequest(request)
  if (!session) return { ok: false as const, response: Response.json({ error: 'Sesi kasir berakhir. Masuk kembali.' }, { status: 401, headers }) }
  if (!canRecordExit(session.role) || !session.username) {
    return { ok: false as const, response: Response.json({ error: 'Hanya Kasir OUT dapat mengakses pencatatan keluar.' }, { status: 403, headers }) }
  }
  return {
    ok: true as const,
    actor: { username: session.username, name: session.name || session.username, role: session.role },
  }
}

export async function GET(request: Request) {
  const access = await authorize(request)
  if (!access.ok) return access.response
  try {
    const eventId = new URL(request.url).searchParams.get('eventId')
    const event = eventId ? await readCapacityEvent(eventId) : null
    const matched = event && event.kind === 'OUT' && event.username === access.actor.username
      ? { eventId: event.eventId, amount: event.amount }
      : null
    const history = (await readRecentCapacityEvents(100)).filter(row => row.kind === 'OUT').slice(0, 30)
      .map(row => ({
        eventId: row.eventId,
        occurredAt: row.occurredAt,
        cashierName: row.cashierName,
        amount: row.amount,
        insideAfter: row.insideAfter,
        synced: row.logSynced === 1,
      }))
    return Response.json({ snapshot: await readCapacity(), history, matched }, { headers })
  } catch {
    return Response.json({ error: 'Data kapasitas lokal tidak tersedia.' }, { status: 503, headers })
  }
}

export async function POST(request: Request) {
  const csrf = validateCsrfRequest(request)
  if (!csrf.ok) return Response.json({ error: csrf.error }, { status: 403, headers })
  const access = await authorize(request)
  if (!access.ok) return access.response

  let body: unknown
  try { body = await request.json() } catch {
    return Response.json({ error: 'Format permintaan tidak valid.' }, { status: 400, headers })
  }
  const { eventId, quantity } = (body && typeof body === 'object' ? body : {}) as { eventId?: unknown; quantity?: unknown }
  if (typeof eventId !== 'string' || typeof quantity !== 'number' || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 800) {
    return Response.json({ error: 'Jumlah atau ID pencatatan tidak valid.' }, { status: 400, headers })
  }
  try {
    // A valid signed session remains usable on the LAN when Sheets is offline.
    // No Sheets request is needed for this local commit.
    const result = await recordCapacityExit(eventId, access.actor, quantity)
    return Response.json({
      recorded: true,
      duplicate: result.duplicate,
      eventId: result.event.eventId,
      snapshot: result.snapshot,
    }, { headers })
  } catch (error) {
    if (error instanceof CapacityError) {
      return Response.json({ error: error.message, rejected: true }, { status: error.status, headers })
    }
    return Response.json({ error: 'Pencatatan belum dapat dikonfirmasi. Periksa status sebelum mengirim ulang.' }, { status: 503, headers })
  }
}
