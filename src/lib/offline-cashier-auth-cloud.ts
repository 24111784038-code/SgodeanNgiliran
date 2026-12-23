import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto'
import { withCloudDb, type CloudDb } from './cloud-db'
import { isCashierRole, type CashierRole } from './cashier-role'

if (typeof window !== 'undefined') throw new Error('Server only')

const TTL = 24 * 60 * 60 * 1000
const LOCK_MS = 15 * 60 * 1000
type Profile = { id: string; username: string; email: string; name: string; role: CashierRole; passwordHash: string }
type Cached = Profile & { verifiedAt: number; validUntil: number }
type Row = { key: string; sealed: string; validUntil: number; failures: number; lockedUntil: number }
export type OfflineRef = { key: string; version: string }

function context() {
  const secret = process.env.CASHIER_SESSION_SECRET?.trim()
  const sheet = process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim()
  if (!secret || secret.length < 32 || !sheet) throw new Error('Offline auth config unavailable')
  const derive = (label: string) => createHmac('sha256', secret).update(label + '\0' + sheet).digest()
  const key = derive('sgodean-offline-aes-v1')
  const indexKey = derive('sgodean-offline-index-v1')
  const hash = (label: string, value: string) => createHmac('sha256', indexKey).update(label + '\0' + value).digest('hex')
  return { key, hash }
}
type Context = ReturnType<typeof context>
function dbRun<T>(fn: (db: CloudDb, ctx: Context) => Promise<T>) {
  const ctx = context()
  return withCloudDb(81003, async db => {
    await db.prepare('DELETE FROM offline_cashiers WHERE validUntil<=?').run(Date.now())
    await db.prepare('DELETE FROM offline_revoked WHERE expiresAt<=?').run(Date.now())
    return fn(db, ctx)
  })
}
function seal(profile: Cached, ctx: Context, key: string) {
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm',ctx.key,nonce)
  cipher.setAAD(Buffer.from(key))
  return Buffer.concat([nonce,cipher.update(JSON.stringify(profile),'utf8'),cipher.final(),cipher.getAuthTag()]).toString('base64')
}
function unseal(row: Row, ctx: Context): Cached {
  const bytes = Buffer.from(row.sealed,'base64')
  if(bytes.length < 29) throw new Error('Invalid encrypted cache')
  const decipher = createDecipheriv('aes-256-gcm',ctx.key,bytes.subarray(0,12))
  decipher.setAAD(Buffer.from(row.key))
  decipher.setAuthTag(bytes.subarray(-16))
  const record = JSON.parse(Buffer.concat([decipher.update(bytes.subarray(12,-16)),decipher.final()]).toString('utf8')) as Cached
  const now = Date.now()
  if (!isCashierRole(record.role) || !record.id || !record.username ||
    !Number.isSafeInteger(record.verifiedAt) || record.verifiedAt > now ||
    record.validUntil !== record.verifiedAt + TTL ||
    record.validUntil !== row.validUntil || record.validUntil <= now) throw new Error('Invalid/expired cache')
  return record
}
function version(p: Profile, ctx: Context) {
  return ctx.hash('version',JSON.stringify([p.id,p.username,p.email,p.name,p.role,p.passwordHash]))
}
async function rowsFor(db: CloudDb, ctx: Context, id: string) {
  const hash = ctx.hash('identifier', id.trim().toLowerCase())
  return (await db.prepare('SELECT * FROM offline_cashiers WHERE usernameKey=? OR emailKey=?').all(hash,hash)) as Row[]
}
// A successful online read is authoritative, even when the submitted password is wrong.
export async function reconcileOnlineCashier(identifier: string, profile: Profile | null, known?: Pick<Profile,'id' | 'username' | 'email'>) {
  await dbRun(async (db,ctx) => {
    const rows = new Map((await rowsFor(db,ctx,identifier)).map(row=>[row.key,row]))
    const identity=known??profile
    if(identity) {
      for(const alias of [identity.username,identity.email]) for(const row of await rowsFor(db,ctx,alias)) rows.set(row.key,row)
      const byId=(await db.prepare('SELECT * FROM offline_cashiers WHERE key=?').get(ctx.hash('user',identity.id))) as Row|undefined
      if(byId)rows.set(byId.key,byId)
    }
    for(const row of rows.values()) {
      let keep=false
      try { keep=!!profile && version(unseal(row,ctx),ctx)===version(profile,ctx) } catch {}
      if(!keep) (await db.prepare('DELETE FROM offline_cashiers WHERE key=?').run(row.key))
    }
  })
}
// Called only after Google verified credentials and role.
export async function rememberOnlineCashier(profile: Profile) {
  await dbRun(async (db,ctx)=>{
    if(!profile.id || !profile.username || !profile.email || !isCashierRole(profile.role)) throw new Error('Invalid user')
    const key=ctx.hash('user',profile.id)
    const usernameKey=ctx.hash('identifier',profile.username.toLowerCase())
    const emailKey=ctx.hash('identifier',profile.email.toLowerCase())
    const verifiedAt=Date.now(),validUntil=verifiedAt+TTL
    // Only the confirmed online record may replace matching identities.
    ;(await db.prepare('DELETE FROM offline_cashiers WHERE key=? OR usernameKey IN (?,?) OR emailKey IN (?,?)').run(key,usernameKey,emailKey,usernameKey,emailKey))
    ;(await db.prepare('INSERT INTO offline_cashiers(key,usernameKey,emailKey,sealed,validUntil) VALUES(?,?,?,?,?)')
      .run(key,usernameKey,emailKey,seal({...profile,verifiedAt,validUntil},ctx,key),validUntil))
  })
}

export async function authenticateOffline(identifier: string,password: string,verify: (pwd:string,hash:string)=>boolean) {
  return await dbRun(async (db,ctx)=>{
    const rows=await rowsFor(db,ctx,identifier)
    if(rows.length!==1) return { status:'unavailable' as const }
    const row=rows[0]
    let profile: Cached
    try {profile=unseal(row,ctx)} catch {return {status:'unavailable' as const}}
    const now=Date.now()
    if(row.lockedUntil>now) return {status:'locked' as const,retryAfter:Math.ceil((row.lockedUntil-now)/1000)}
    // Failed attempts accumulate until success or completion of a lock period.
    const failures=row.lockedUntil && row.lockedUntil<=now ? 0 : row.failures
    if(!verify(password,profile.passwordHash)){
      const count=failures+1
      const lock=count>=5?now+LOCK_MS:0
      ;(await db.prepare('UPDATE offline_cashiers SET failures=?,lockedUntil=? WHERE key=?').run(count,lock,row.key))
      return lock ? {status:'locked' as const,retryAfter:Math.ceil(LOCK_MS/1000)} : {status:'bad-password' as const}
    }
    ;(await db.prepare('UPDATE offline_cashiers SET failures=0,lockedUntil=0 WHERE key=?').run(row.key))
    return {status:'ok' as const,user:profile,ref:{key:row.key,version:version(profile,ctx)},validUntil:profile.validUntil}
  })
}
// Revalidate cached credential metadata and local logout for every offline session.
export async function canUseOfflineSession(ref: OfflineRef, username: string, role: CashierRole, jti: string) {
  try {
    if(!ref || !/^[a-f0-9]{64}$/.test(ref.key) || !/^[a-f0-9]{64}$/.test(ref.version)) return false
    return await dbRun(async (db,ctx)=>{
      if((await db.prepare('SELECT jti FROM offline_revoked WHERE jti=?').get(jti))) return false
      const row=(await db.prepare('SELECT * FROM offline_cashiers WHERE key=?').get(ref.key)) as Row | undefined
      if(!row)return false
      const profile=unseal(row,ctx)
      return profile.username===username && profile.role===role && version(profile,ctx)===ref.version
    })
  } catch {return false}
}
export async function revokeOfflineSession(jti: string, expiresAt: number) {
  await dbRun(async db=>{(await db.prepare('INSERT INTO offline_revoked(jti,expiresAt) VALUES(?,?) ON CONFLICT DO NOTHING').run(jti,expiresAt))})
}
