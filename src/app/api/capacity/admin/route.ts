import { getSessionFromRequest, validateCsrfRequest } from '@/lib/cashier-auth'
import {
  CapacityError, initializeCapacity, correctCapacity, readCapacity,
  readRecentCapacityEvents, readCapacityEvent, readCapacitySyncCounts, MAX_VISITOR_CAPACITY,
} from '@/lib/capacity-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'no-store' }

async function authorize(request: Request) {
  const session = await getSessionFromRequest(request)
  if (!session) return { ok: false as const, response: Response.json({ error: 'Sesi pengelola berakhir.' }, { status: 401, headers }) }
  if (session.role !== 'pengelola' || !session.username) {
    return { ok: false as const, response: Response.json({ error: 'Hanya akun Pengelola terdaftar dapat mengatur kapasitas.' }, { status: 403, headers }) }
  }
  return { ok: true as const, actor: { username: session.username, name: session.name || session.username, role: 'pengelola' as const } }
}

export async function GET(request: Request) {
  const access = await authorize(request)
  if (!access.ok) return access.response
  try {
    const eventId = new URL(request.url).searchParams.get('eventId')
    const event = eventId && /^adm-[a-f0-9]{32}$/.test(eventId) ? await readCapacityEvent(eventId) : null
    const matched = event && event.username === access.actor.username &&
      (event.kind === 'OPENING' || event.kind === 'CORRECTION') ? { eventId: event.eventId } : null
    const history = (await readRecentCapacityEvents(100)).filter(row => row.kind === 'OPENING' || row.kind === 'CORRECTION').slice(0, 30).map(row => ({
      eventId: row.eventId, kind: row.kind, occurredAt: row.occurredAt,
      cashierName: row.cashierName, delta: row.delta, insideAfter: row.insideAfter,
      reason: row.reason, synced: row.logSynced === 1,
    }))
    return Response.json({
      snapshot: await readCapacity(), maxCapacity: MAX_VISITOR_CAPACITY,
      history, pendingEvents: (await readCapacitySyncCounts()).pendingEvents, matched,
    }, { headers })
  } catch {
    return Response.json({ error: 'Database lokal belum dapat dibaca.' }, { status: 503, headers })
  }
}

export async function POST(request: Request) {
  const csrf = validateCsrfRequest(request)
  if (!csrf.ok) return Response.json({ error: csrf.error }, { status: 403, headers })
  const access = await authorize(request)
  if (!access.ok) return access.response
  try {
    const raw: unknown = await request.json().catch(() => null)
    const data = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const { action, eventId, inside, expectedRevision, reason, confirmed } = data
    if ((action !== 'initialize' && action !== 'correct') ||
      typeof eventId !== 'string' || !/^adm-[a-f0-9]{32}$/.test(eventId) ||
      typeof inside !== 'number' || !Number.isSafeInteger(inside) || inside < 0 || inside > MAX_VISITOR_CAPACITY ||
      confirmed !== true ||
      (action === 'initialize' && expectedRevision !== null) ||
      (action === 'correct' && (typeof reason !== 'string' || reason.trim().length < 3 || reason.length > 200 ||
        typeof expectedRevision !== 'number' || !Number.isSafeInteger(expectedRevision) || expectedRevision < 1))) {
      throw new CapacityError(400, 'Data kapasitas atau konfirmasi tidak valid.')
    }
    const result = action === 'initialize'
      ? await initializeCapacity(eventId, access.actor, inside)
      : await correctCapacity(eventId, access.actor, inside, reason as string, expectedRevision as number)
    return Response.json({ recorded: true, duplicate: result.duplicate, eventId, snapshot: result.snapshot }, { headers })
  } catch (error) {
    if (error instanceof CapacityError) return Response.json({ error: error.message, rejected: true }, { status: error.status, headers })
    return Response.json({ error: 'Pencatatan belum dapat dikonfirmasi. Gunakan ID yang sama untuk mencoba kembali.' }, { status: 503, headers })
  }
}
