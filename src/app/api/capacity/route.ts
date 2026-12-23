import { readCapacity, MAX_VISITOR_CAPACITY } from '@/lib/capacity-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Public, read-only aggregate. No account or transaction data is exposed.
export async function GET() {
  const headers = { 'Cache-Control': 'no-store' }
  try {
    const snapshot = await readCapacity()
    return Response.json({
      localConnected: true,
      initialized: snapshot !== null,
      maxCapacity: MAX_VISITOR_CAPACITY,
      snapshot,
    }, { headers })
  } catch {
    return Response.json({
      localConnected: false,
      initialized: false,
      maxCapacity: MAX_VISITOR_CAPACITY,
      snapshot: null,
      error: 'Penyimpanan kapasitas lokal belum dapat digunakan.',
    }, { status: 503, headers })
  }
}
