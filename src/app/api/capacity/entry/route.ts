import { getSessionFromRequest, validateCsrfRequest } from '@/lib/cashier-auth'
import { canSellTickets } from '@/lib/cashier-role'
import { getSgodeanTariff, getTariffDateKey } from '@/lib/ticket-tariff'
import {
  CapacityError, type CapacityTicket, type CapacityActor, readCapacity,
  readCapacityEvent, readLocalCapacityTicket, readLocalCapacityTickets,
  recordCapacityEntry, cancelLocalCapacityTicket,
} from '@/lib/capacity-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'no-store' }
async function authorize(request: Request) {
  const session = await getSessionFromRequest(request)
  if (!session) return { ok: false as const, response: Response.json({ error: 'Sesi kasir berakhir.' }, { status: 401, headers }) }
  if (!canSellTickets(session.role) || !session.username) return { ok: false as const, response: Response.json({ error: 'Masuk dengan akun terdaftar Kasir IN atau Pengelola.' }, { status: 403, headers }) }
  return { ok: true as const, actor: { username: session.username, name: session.name || session.username, role: session.role } }
}
type Intent = {
  eventId: string
  ticketId: 'TKT-001' | 'TKT-002'
  quantity: number
  payment: 'Tunai' | 'QRIS'
  expectedPrice: number
}
function readIntent(value: Record<string, unknown>): Intent {
  const { eventId, ticketId, quantity, payment, expectedPrice } = value
  if (typeof eventId !== 'string' || !/^in-[a-f0-9]{32}$/.test(eventId) ||
    (ticketId !== 'TKT-001' && ticketId !== 'TKT-002') ||
    typeof quantity !== 'number' || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 800 ||
    (payment !== 'Tunai' && payment !== 'QRIS') ||
    typeof expectedPrice !== 'number' || !Number.isSafeInteger(expectedPrice) || expectedPrice <= 0) {
    throw new CapacityError(400, 'Permintaan tiket tidak valid.')
  }
  return { eventId, ticketId, quantity, payment, expectedPrice }
}
async function readDuplicate(intent: Intent, actor: CapacityActor) {
  const event = await readCapacityEvent(intent.eventId)
  if (!event) return null
  if (event.kind !== 'IN' || !event.ticketJson || !event.ticketId || event.username !== actor.username) {
    throw new CapacityError(409, 'ID transaksi sudah digunakan.')
  }
  const original = JSON.parse(event.ticketJson) as CapacityTicket
  if (original.ticketId !== intent.ticketId || original.payment !== intent.payment ||
    original.quantity !== intent.quantity || original.unitPrice !== intent.expectedPrice) {
    throw new CapacityError(409, 'ID transaksi sudah digunakan untuk pilihan tiket yang berbeda.')
  }
  const transaction = await readLocalCapacityTicket(event.ticketId)
  if (!transaction) throw new Error('Tiket lokal tidak konsisten.')
  return { recorded: true, duplicate: true, transaction, snapshot: await readCapacity() }
}

export async function GET(request: Request) {
  const access = await authorize(request)
  if (!access.ok) return access.response
  try {
    const id = new URL(request.url).searchParams.get('eventId')
    const event = id && /^in-[a-f0-9]{32}$/.test(id) ? await readCapacityEvent(id) : null
    const matched = event?.kind === 'IN' && event.username === access.actor.username && event.ticketId
      ? { eventId: event.eventId, transaction: await readLocalCapacityTicket(event.ticketId) }
      : null
    return Response.json({ username: access.actor.username, name: access.actor.name, role: access.actor.role, snapshot: await readCapacity(), transactions: await readLocalCapacityTickets(), matched }, { headers })
  } catch {
    return Response.json({ error: 'Database loket belum tersedia.' }, { status: 503, headers })
  }
}

export async function POST(request: Request) {
  const csrf = validateCsrfRequest(request)
  if (!csrf.ok) return Response.json({ error: csrf.error }, { status: 403, headers })
  const access = await authorize(request)
  if (!access.ok) return access.response
  let body: unknown
  try { body = await request.json() } catch {
    return Response.json({ error: 'Format permintaan tidak valid.', rejected: true }, { status: 400, headers })
  }
  const data = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  try {
    if (data.action === 'cancel') {
      if (typeof data.transactionId !== 'string') throw new CapacityError(400, 'ID tiket tidak valid.')
      const transaction = await cancelLocalCapacityTicket(data.transactionId, access.actor)
      return Response.json({ transaction, snapshot: await readCapacity() }, { headers })
    }
    if (data.action !== 'sale') throw new CapacityError(400, 'Aksi tidak valid.')
    const intent = readIntent(data)
    // A retry is checked before today's tariff and remaining capacity.
    const duplicate = await readDuplicate(intent, access.actor)
    if (duplicate) return Response.json(duplicate, { headers })

    const now = new Date()
    const dateKey = getTariffDateKey(now)
    const tariff = getSgodeanTariff(dateKey)
    if (tariff.price === null) throw new CapacityError(409, tariff.label)
    if (tariff.price !== intent.expectedPrice) throw new CapacityError(409, 'Tarif berubah. Pilih ulang tiket sebelum pembayaran.')
    const time = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
    }).format(now)
    // Generated from a 128-bit event ID. No dependence on local/browser history.
    const sequence = BigInt('0x' + intent.eventId.slice(3)).toString(10).padStart(3,'0')
    const transaction: CapacityTicket = {
      id: 'TRX-' + dateKey.replaceAll('-', '') + '-' + sequence,
      timestamp: dateKey + ' ' + time + ' WIB',
      ticketId: intent.ticketId,
      category: intent.ticketId === 'TKT-001' ? 'Dewasa' : 'Anak-anak',
      unitPrice: tariff.price,
      quantity: intent.quantity,
      payment: intent.payment,
      total: tariff.price * intent.quantity,
      status: 'Valid',
    }
    try {
      const result = await recordCapacityEntry(intent.eventId, access.actor, transaction)
      const saved = await readLocalCapacityTicket(result.event.ticketId!)
      if (!saved) throw new Error('Data tiket belum terbaca.')
      return Response.json({ recorded: true, duplicate: result.duplicate, transaction: saved, snapshot: result.snapshot }, { headers })
    } catch (error) {
      // If two requests with the same ID raced, the first committed ticket wins.
      const raced = await readDuplicate(intent, access.actor)
      if (raced) return Response.json(raced, { headers })
      throw error
    }
  } catch(error) {
    if (error instanceof CapacityError) return Response.json({ error: error.message, rejected: true }, { status: error.status, headers })
    return Response.json({ error: 'Pencatatan belum dapat dikonfirmasi. Coba ulang ID yang sama.' }, { status: 503, headers })
  }
}
