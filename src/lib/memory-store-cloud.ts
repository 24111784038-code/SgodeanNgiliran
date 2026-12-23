import { randomUUID } from 'node:crypto'
import { withCloudDb, type CloudDb } from './cloud-db'

import { MemoryError } from './memory-store-local'
export type MemoryStatus = 'pending' | 'approved' | 'rejected'
type Row = { id: string; name: string; city: string; rating: number; quote: string; status: MemoryStatus; createdAt: string; hasPhoto: number }
const columns = 'id,name,city,rating,quote,status,createdAt,photo IS NOT NULL AS hasPhoto'
function useDb<T>(work: (db: CloudDb) => Promise<T>) {
  return withCloudDb(81002, work)
}
export async function addMemory(input: {name:string;city:string;rating:number;quote:string;photo:Buffer}) {
  return useDb(async db => {
      const counts = (await db.prepare("SELECT count(*) AS total, sum(CASE WHEN status='pending' THEN 1 ELSE 0 END) AS pending FROM memories").get()) as {total:number;pending:number|null}
      if (counts.total >= 500 || (counts.pending ?? 0) >= 100) throw new MemoryError(429,'Kotak kenangan penuh. Silakan coba lagi nanti.')
      const id = randomUUID()
      ;(await db.prepare("INSERT INTO memories(id,name,city,rating,quote,photo,status,createdAt) VALUES(?,?,?,?,?,?,'pending',?)")
        .run(id,input.name,input.city,input.rating,input.quote,input.photo,new Date().toISOString()))
      return id
  })
}
function picture(id: string) { return '/api/kenangan/foto?id='+id }
export async function publicMemories() {
  return useDb(async db => {
    const rows = (await db.prepare("SELECT "+columns+" FROM memories WHERE status='approved' AND photo IS NOT NULL ORDER BY createdAt DESC").all()) as unknown as Row[]
    return {items:rows.map(({id,name,city,rating,quote})=>({id,name,city,rating,quote,photos:1,image:picture(id)})),
      count:rows.length,average:rows.length ? rows.reduce((n,r)=>n+r.rating,0)/rows.length : null}
  })
}
export async function moderationMemories() {
  return useDb(async db => ((await db.prepare('SELECT '+columns+' FROM memories ORDER BY createdAt DESC').all()) as unknown as Row[])
    .map(({hasPhoto,...row})=>({...row,image:hasPhoto?picture(row.id):null})))
}
export async function readMemoryPhoto(id:string,manager:boolean) {
  return useDb(async db => {
    const row = (await db.prepare('SELECT photo FROM memories WHERE id=? AND photo IS NOT NULL AND (status=\'approved\' OR ?=1)').get(id,manager?1:0)) as {photo:Uint8Array}|undefined
    return row ? Buffer.from(row.photo) : null
  })
}
export async function moderateMemory(id:string,action:'approve'|'reject'|'delete',actor:string) {
  return useDb(async db => {
    const result = action==='delete'
      ? (await db.prepare('DELETE FROM memories WHERE id=?').run(id))
      : action==='approve'
      ? (await db.prepare("UPDATE memories SET status='approved',moderator=?,moderatedAt=? WHERE id=? AND status='pending' AND photo IS NOT NULL").run(actor,new Date().toISOString(),id))
      : (await db.prepare("UPDATE memories SET status='rejected',photo=NULL,moderator=?,moderatedAt=? WHERE id=? AND status='pending'").run(actor,new Date().toISOString(),id))
    if (!result.changes) throw new MemoryError(409,'Kenangan sudah diproses atau tidak ditemukan. Perbarui daftar.')
  })
}
export function validMemoryId(id: unknown): id is string {
  return typeof id==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)
}
