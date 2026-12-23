import postgres from 'postgres'

if (typeof window !== 'undefined') throw new Error('Server only database')
export function useCloudStorage() {
  if (process.env.DATABASE_URL?.trim()) return true
  // Never silently create a temporary SQLite database on the deployment.
  if (process.env.VERCEL === '1') throw new Error('DATABASE_URL belum tersedia')
  return false
}
let client: ReturnType<typeof postgres> | undefined
function connection() {
  const url = process.env.DATABASE_URL?.trim()
  if (!url) throw new Error('DATABASE_URL belum tersedia')
  return client ??= postgres(url, { prepare: false, max: 2, idle_timeout: 20, connect_timeout: 10, ssl: { rejectUnauthorized: true, ...(process.env.SUPABASE_CA_CERT_BASE64 ? { ca: Buffer.from(process.env.SUPABASE_CA_CERT_BASE64, "base64") } : {}) } })
}

const names = ['eventId','occurredAt','dateKey','cashierName','insideAfter','ticketId','ticketJson',
  'logSynced','transactionSynced','leaseUntil','retryAt','canceledAt','enteredToday','exitedToday',
  'pendingEvents','pendingLogs','pendingTickets','createdAt','moderatedAt','hasPhoto','usernameKey',
  'emailKey','validUntil','lockedUntil','expiresAt','resetAt']
const camel = new Map(names.map(n=>[n.toLowerCase(),n]))
const numeric = new Set(['seq','enteredToday','exitedToday','pendingEvents','pendingLogs','pendingTickets',
 'total','pending','leaseUntil','retryAt','validUntil','lockedUntil','expiresAt','resetAt','count'])
const tables = /\b(capacity_events|capacity_sync_state|capacity_ticket_cancellations|memories|offline_cashiers|offline_revoked|rate_limits)\b/g
// Only static application SQL reaches this adapter. Values always use bound parameters.
function queryText(source: string) {
  let i=0
  return source.replace(tables,'sgodean_private.$1').replace(/\?/g,()=>'$'+(++i))
}
function normalize(row: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(row).map(([k,v]) => {
    const name=camel.get(k) ?? k
    if (numeric.has(name) && typeof v==='string') {
      const n=Number(v)
      if (!Number.isSafeInteger(n)) throw new Error('Database numeric overflow')
      return [name,n]
    }
    return [name, v]
  }))
}
type Parameter=string|number|boolean|Buffer|null
export type CloudDb = {
  prepare: (query: string) => {
    get: (...args: Parameter[])=>Promise<unknown>
    all: (...args: Parameter[])=>Promise<unknown[]>
    run: (...args: Parameter[])=>Promise<{changes:number}>
  }
}

export async function withCloudDb<T>(lock: number, work:(db:CloudDb)=>Promise<T>):Promise<T> {
  const result = await connection().begin(async tx=>{
    // Transaction-scoped locks work with PgBouncer transaction pooling. All
    // occupancy updates share one lock, so two cashiers cannot overbook.
    await tx.unsafe('SELECT pg_advisory_xact_lock($1::bigint)', [lock])
    const db:CloudDb = { prepare(query) {
      const sql=queryText(query)
      return {
        async get(...args) { const rows=await tx.unsafe(sql,args); return rows[0] ? normalize(rows[0]) : undefined },
        async all(...args) { const rows=await tx.unsafe(sql,args); return rows.map(normalize) },
        async run(...args) { const rows=await tx.unsafe(sql,args); return {changes:rows.count} },
      }
    }}
    return work(db)
  })
  return result as T
}
export async function isCloudSessionRevoked(jti:string) {
  return withCloudDb(81003, async db=>!!(await db.prepare('SELECT jti FROM offline_revoked WHERE jti=? AND expiresAt>?').get(jti,Date.now())))
}

