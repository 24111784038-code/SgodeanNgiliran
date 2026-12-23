import { getSessionFromRequest, validateCsrfRequest } from '@/lib/cashier-auth'
import { readCapacitySyncCounts } from '@/lib/capacity-store'
import { synchronizeCapacityQueue } from '@/lib/capacity-sheets-sync'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
const headers = { 'Cache-Control':'no-store' }

async function authorize(request: Request) {
  const session = await getSessionFromRequest(request)
  if (!session?.username) return Response.json({ error:'Masuk dengan akun kasir terdaftar.' }, { status:401, headers })
  return null
}
export async function GET(request: Request) {
  const denied = await authorize(request)
  if (denied) return denied
  try { return Response.json(await readCapacitySyncCounts(), { headers }) }
  catch { return Response.json({ error:'Antrean lokal belum tersedia.' }, { status:503, headers }) }
}
export async function POST(request: Request) {
  const csrf = validateCsrfRequest(request)
  if (!csrf.ok) return Response.json({ error:csrf.error }, { status:403, headers })
  const denied = await authorize(request)
  if (denied) return denied
  try {
    return Response.json(await synchronizeCapacityQueue(), { headers })
  } catch {
    return Response.json({ error:'Antrean belum dapat disinkronkan. Data lokal tetap tersimpan.' }, { status:503, headers })
  }
}
