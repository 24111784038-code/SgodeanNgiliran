import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

export class MemoryError extends Error {
  constructor(public status: number, message: string) { super(message) }
}
export type MemoryStatus = 'pending' | 'approved' | 'rejected'
type Row = { id: string; name: string; city: string; rating: number; quote: string; status: MemoryStatus; createdAt: string; hasPhoto: number }
const columns = 'id,name,city,rating,quote,status,createdAt,photo IS NOT NULL AS hasPhoto'
function useDb<T>(work: (db: DatabaseSync) => T): T {
  const dir = path.join(process.cwd(), '.sgodean-data')
  mkdirSync(dir, { recursive: true })
  const db = new DatabaseSync(path.join(dir, 'memories.sqlite'))
  try {
    db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS memories (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, city TEXT NOT NULL, rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
        quote TEXT NOT NULL, photo BLOB, status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected')),
        createdAt TEXT NOT NULL, moderatedAt TEXT, moderator TEXT
      );`)
    return work(db)
  } finally { db.close() }
}
export function addMemory(input: {name:string;city:string;rating:number;quote:string;photo:Buffer}) {
  return useDb(db => {
    db.exec('BEGIN IMMEDIATE')
    try {
      const counts = db.prepare("SELECT count(*) AS total, sum(status='pending') AS pending FROM memories").get() as {total:number;pending:number|null}
      if (counts.total >= 500 || (counts.pending ?? 0) >= 100) throw new MemoryError(429,'Kotak kenangan penuh. Silakan coba lagi nanti.')
      const id = randomUUID()
      db.prepare("INSERT INTO memories(id,name,city,rating,quote,photo,status,createdAt) VALUES(?,?,?,?,?,?,'pending',?)")
        .run(id,input.name,input.city,input.rating,input.quote,input.photo,new Date().toISOString())
      db.exec('COMMIT')
      return id
    } catch (e) { db.exec('ROLLBACK'); throw e }
  })
}
function picture(id: string) { return '/api/kenangan/foto?id='+id }
export function publicMemories() {
  return useDb(db => {
    const rows = db.prepare("SELECT "+columns+" FROM memories WHERE status='approved' AND photo IS NOT NULL ORDER BY createdAt DESC").all() as unknown as Row[]
    return {items:rows.map(({id,name,city,rating,quote})=>({id,name,city,rating,quote,photos:1,image:picture(id)})),
      count:rows.length,average:rows.length ? rows.reduce((n,r)=>n+r.rating,0)/rows.length : null}
  })
}
export function moderationMemories() {
  return useDb(db => (db.prepare('SELECT '+columns+' FROM memories ORDER BY createdAt DESC').all() as unknown as Row[])
    .map(({hasPhoto,...row})=>({...row,image:hasPhoto?picture(row.id):null})))
}
export function readMemoryPhoto(id:string,manager:boolean) {
  return useDb(db => {
    const row = db.prepare('SELECT photo FROM memories WHERE id=? AND photo IS NOT NULL AND (status=\'approved\' OR ?=1)').get(id,manager?1:0) as {photo:Uint8Array}|undefined
    return row ? Buffer.from(row.photo) : null
  })
}
export function moderateMemory(id:string,action:'approve'|'reject'|'delete',actor:string) {
  return useDb(db => {
    const result = action==='delete'
      ? db.prepare('DELETE FROM memories WHERE id=?').run(id)
      : action==='approve'
      ? db.prepare("UPDATE memories SET status='approved',moderator=?,moderatedAt=? WHERE id=? AND status='pending' AND photo IS NOT NULL").run(actor,new Date().toISOString(),id)
      : db.prepare("UPDATE memories SET status='rejected',photo=NULL,moderator=?,moderatedAt=? WHERE id=? AND status='pending'").run(actor,new Date().toISOString(),id)
    if (!result.changes) throw new MemoryError(409,'Kenangan sudah diproses atau tidak ditemukan. Perbarui daftar.')
  })
}
export function validMemoryId(id: unknown): id is string {
  return typeof id==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)
}
