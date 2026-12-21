import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

if (typeof window !== 'undefined') {
  throw new Error('capacity-store hanya boleh dijalankan di server.')
}

export const MAX_VISITOR_CAPACITY = 800
const DATA_DIR = path.join(process.cwd(), '.sgodean-data')
const DATABASE_PATH = path.join(DATA_DIR, 'capacity.sqlite')

export type CapacitySnapshot = {
  inside: number
  enteredToday: number
  exitedToday: number
  updatedAt: string
  revision: number
}
export type CapacityActor = {
  username: string
  name: string
  role: 'pengelola' | 'kasir_in' | 'kasir_out'
}
export type CapacityTicket = {
  id: string
  timestamp: string
  ticketId: 'TKT-001' | 'TKT-002'
  category: 'Dewasa' | 'Anak-anak'
  unitPrice: number
  quantity: number
  payment: 'Tunai' | 'QRIS'
  total: number
  status: 'Valid' | 'Canceled'
}
export type CapacityEvent = {
  seq: number
  eventId: string
  kind: 'OPENING' | 'IN' | 'OUT' | 'CORRECTION'
  occurredAt: string
  dateKey: string
  username: string
  cashierName: string
  station: CapacityActor['role']
  amount: number
  delta: number
  insideAfter: number
  reason: string | null
  ticketId: string | null // Unique transaction ID, not the category ID.
  ticketJson: string | null
  logSynced: number
  transactionSynced: number
}
export class CapacityError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
    this.name = 'CapacityError'
  }
}

function openDatabase() {
  mkdirSync(DATA_DIR, { recursive: true })
  const db = new DatabaseSync(DATABASE_PATH)
  try {
    db.exec(`
      PRAGMA busy_timeout = 5000;
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      CREATE TABLE IF NOT EXISTS capacity_events (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        eventId TEXT NOT NULL UNIQUE,
        kind TEXT NOT NULL CHECK (kind IN ('OPENING','IN','OUT','CORRECTION')),
        occurredAt TEXT NOT NULL,
        dateKey TEXT NOT NULL,
        username TEXT NOT NULL,
        cashierName TEXT NOT NULL,
        station TEXT NOT NULL CHECK (station IN ('pengelola','kasir_in','kasir_out')),
        amount INTEGER NOT NULL CHECK (amount BETWEEN 0 AND 800),
        delta INTEGER NOT NULL CHECK (delta BETWEEN -800 AND 800),
        insideAfter INTEGER NOT NULL CHECK (insideAfter BETWEEN 0 AND 800),
        reason TEXT,
        ticketId TEXT,
        ticketJson TEXT,
        logSynced INTEGER NOT NULL DEFAULT 0 CHECK (logSynced IN (0,1)),
        transactionSynced INTEGER NOT NULL DEFAULT 0 CHECK (transactionSynced IN (0,1))
      );
      CREATE UNIQUE INDEX IF NOT EXISTS one_opening ON capacity_events(kind) WHERE kind='OPENING';
      CREATE UNIQUE INDEX IF NOT EXISTS one_entry_per_ticket ON capacity_events(ticketId) WHERE kind='IN';
      CREATE INDEX IF NOT EXISTS events_by_day ON capacity_events(dateKey, kind);
      CREATE TABLE IF NOT EXISTS capacity_sync_state (
        id INTEGER PRIMARY KEY CHECK (id=1),
        owner TEXT,
        leaseUntil INTEGER NOT NULL DEFAULT 0,
        retryAt INTEGER NOT NULL DEFAULT 0,
        failures INTEGER NOT NULL DEFAULT 0
      );
      INSERT OR IGNORE INTO capacity_sync_state(id) VALUES (1);
      CREATE TABLE IF NOT EXISTS capacity_ticket_cancellations (
        ticketId TEXT PRIMARY KEY,
        canceledAt TEXT NOT NULL,
        username TEXT NOT NULL,
        cashierName TEXT NOT NULL
      );
    `)
    return db
  } catch (error) {
    db.close()
    throw error
  }
}

function jakartaDate(date: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date)
  const value = (type: string) => parts.find(part => part.type === type)?.value
  return `${value('year')}-${value('month')}-${value('day')}`
}

function checkedAmount(amount: number, allowZero = false) {
  if (!Number.isSafeInteger(amount) || amount < (allowZero ? 0 : 1) || amount > MAX_VISITOR_CAPACITY) {
    throw new CapacityError(400, 'Jumlah pengunjung tidak valid.')
  }
}
function checkedActor(actor: CapacityActor) {
  if (!actor.username?.trim() || !actor.name?.trim() ||
    !['pengelola', 'kasir_in', 'kasir_out'].includes(actor.role)) {
    throw new CapacityError(403, 'Identitas kasir tidak valid.')
  }
}
function checkedEventId(id: string) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{12,96}$/.test(id)) {
    throw new CapacityError(400, 'ID pencatatan tidak valid.')
  }
}

const selectLast = 'SELECT * FROM capacity_events ORDER BY seq DESC LIMIT 1'

function snapshotFrom(db: DatabaseSync): CapacitySnapshot | null {
  const last = db.prepare(selectLast).get() as CapacityEvent | undefined
  if (!last) return null
  const totals = db.prepare(`
    SELECT COALESCE(SUM(CASE WHEN kind='IN' THEN amount ELSE 0 END),0) AS enteredToday,
           COALESCE(SUM(CASE WHEN kind='OUT' THEN amount ELSE 0 END),0) AS exitedToday
    FROM capacity_events WHERE dateKey=?
  `).get(jakartaDate(new Date())) as { enteredToday: number; exitedToday: number }
  return {
    inside: last.insideAfter,
    enteredToday: totals.enteredToday,
    exitedToday: totals.exitedToday,
    updatedAt: last.occurredAt,
    revision: last.seq,
  }
}

function withDatabase<T>(fn: (db: DatabaseSync) => T): T {
  const db = openDatabase()
  try { return fn(db) } finally { db.close() }
}

function atomic<T>(fn: (db: DatabaseSync) => T): T {
  return withDatabase(db => {
    // All readers/writers across devices use this file on a single server.
    // BEGIN IMMEDIATE acquires the writer lock before reading current occupancy.
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn(db)
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  })
}

export function readCapacity(): CapacitySnapshot | null {
  // Read both the count and daily totals in the same SQLite snapshot.
  return withDatabase(db => {
    db.exec('BEGIN')
    try {
      const value = snapshotFrom(db)
      db.exec('COMMIT')
      return value
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  })
}

type EventInput = {
  eventId: string
  kind: CapacityEvent['kind']
  actor: CapacityActor
  amount: number
  reason?: string
  expectedRevision?: number
  ticket?: CapacityTicket
}

function addEvent(input: EventInput): { event: CapacityEvent; snapshot: CapacitySnapshot; duplicate: boolean } {
  const { actor, kind, eventId, amount } = input
  checkedActor(actor)
  checkedEventId(eventId)
  checkedAmount(amount, kind === 'OPENING' || kind === 'CORRECTION')
  // Fixed field order keeps payload identity stable when an API retries.
  const ticket = input.ticket
  const ticketJson = ticket ? JSON.stringify({
    id: ticket.id, timestamp: ticket.timestamp, ticketId: ticket.ticketId,
    category: ticket.category, unitPrice: ticket.unitPrice, quantity: ticket.quantity,
    payment: ticket.payment, total: ticket.total, status: ticket.status,
  }) : null
  const reason = input.reason?.trim() || null
  return atomic(db => {
    const existing = db.prepare('SELECT * FROM capacity_events WHERE eventId=?').get(eventId) as CapacityEvent | undefined
    if (existing) {
      if (existing.kind !== kind || existing.amount !== amount ||
        existing.username !== actor.username || existing.station !== actor.role ||
        existing.reason !== reason || existing.ticketJson !== ticketJson) {
        throw new CapacityError(409, 'ID pencatatan sudah dipakai untuk data yang berbeda.')
      }
      const snapshot = snapshotFrom(db)
      if (!snapshot) throw new Error('Snapshot database tidak konsisten.')
      return { event: existing, snapshot, duplicate: true }
    }
    const last = db.prepare(selectLast).get() as CapacityEvent | undefined
    if (kind === 'OPENING' && last) throw new CapacityError(409, 'Kapasitas awal sudah ditetapkan. Gunakan koreksi jika diperlukan.')
    if (!last && kind !== 'OPENING') throw new CapacityError(409, 'Jumlah awal pengunjung belum ditetapkan oleh pengelola.')
    if (kind === 'CORRECTION' && last?.seq !== input.expectedRevision) {
      throw new CapacityError(409, 'Jumlah pengunjung berubah sejak data dibaca. Hentikan pencatatan loket, hitung ulang dan coba lagi.')
    }
    const current = last?.insideAfter ?? 0
    const delta = kind === 'OUT' ? -amount : kind === 'CORRECTION' ? amount - current : amount
    const next = current + delta
    if (next < 0) throw new CapacityError(409, 'Jumlah keluar melebihi pengunjung yang masih berada di dalam.')
    if (next > MAX_VISITOR_CAPACITY) throw new CapacityError(409, 'Kuota tidak mencukupi. Sisa kapasitas: ' + (MAX_VISITOR_CAPACITY - current) + ' orang.')
    if (ticket && db.prepare("SELECT eventId FROM capacity_events WHERE kind='IN' AND ticketId=?").get(ticket.id)) {
      throw new CapacityError(409, 'ID transaksi tiket sudah digunakan.')
    }
    const now = new Date()
    db.prepare(`
      INSERT INTO capacity_events (
        eventId,kind,occurredAt,dateKey,username,cashierName,station,
        amount,delta,insideAfter,reason,ticketId,ticketJson,logSynced,transactionSynced
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,0,?)
    `).run(eventId,kind,now.toISOString(),jakartaDate(now),actor.username,actor.name,actor.role,
      amount,delta,next,reason,ticket?.id ?? null,ticketJson,ticket ? 0 : 1)
    const event = db.prepare('SELECT * FROM capacity_events WHERE eventId=?').get(eventId) as CapacityEvent
    const snapshot = snapshotFrom(db)
    if (!snapshot) throw new Error('Snapshot database tidak konsisten.')
    return { event, snapshot, duplicate: false }
  })
}

// Only an explicitly authenticated and authorized server call should invoke these functions.
export function initializeCapacity(eventId: string, actor: CapacityActor, inside: number) {
  if (actor.role !== 'pengelola') throw new CapacityError(403, 'Hanya pengelola dapat menetapkan kapasitas awal.')
  return addEvent({ eventId, actor, amount: inside, kind: 'OPENING', reason: 'Penghitungan aktual awal sistem' })
}
export function recordCapacityEntry(eventId: string, actor: CapacityActor, ticket: CapacityTicket) {
  if (actor.role !== 'pengelola' && actor.role !== 'kasir_in') throw new CapacityError(403, 'Hanya kasir IN dapat mencatat tiket masuk.')
  if (!ticket || ticket.status !== 'Valid' || !/^TRX-\d{8}-\d{3,}$/.test(ticket.id) ||
    !Number.isSafeInteger(ticket.unitPrice) || ticket.unitPrice <= 0 ||
    ticket.total !== ticket.unitPrice * ticket.quantity) {
    throw new CapacityError(400, 'Data tiket masuk tidak valid.')
  }
  // Caller must additionally validate server tariff, category, time, and payment.
  return addEvent({ eventId, actor, amount: ticket.quantity, kind: 'IN', ticket })
}
export function recordCapacityExit(eventId: string, actor: CapacityActor, amount: number) {
  if (actor.role !== 'kasir_out') throw new CapacityError(403, 'Hanya kasir OUT dapat mencatat pengunjung keluar.')
  return addEvent({ eventId, actor, amount, kind: 'OUT' })
}
export function correctCapacity(eventId: string, actor: CapacityActor, inside: number, reason: string, expectedRevision: number) {
  if (actor.role !== 'pengelola') throw new CapacityError(403, 'Hanya pengelola dapat melakukan koreksi.')
  if (typeof reason !== 'string' || reason.trim().length < 3 || reason.length > 200) {
    throw new CapacityError(400, 'Tuliskan alasan koreksi.')
  }
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1) {
    throw new CapacityError(400, 'Versi kapasitas tidak valid.')
  }
  return addEvent({ eventId, actor, amount: inside, kind: 'CORRECTION', reason, expectedRevision })
}

// Server-only queue: never return tickets/usernames through a public API.
export function readPendingCapacityEvents(limit = 50): CapacityEvent[] {
  const safeLimit = Math.max(1, Math.min(100, Number.isInteger(limit) ? limit : 50))
  return withDatabase(db => db.prepare(
    'SELECT * FROM capacity_events WHERE logSynced=0 OR transactionSynced=0 ORDER BY seq LIMIT ?'
  ).all(safeLimit) as CapacityEvent[])
}
export function markCapacityEventSynced(eventId: string, kind: 'log' | 'transaction') {
  return withDatabase(db => {
    const sql = kind === 'log'
      ? 'UPDATE capacity_events SET logSynced=1 WHERE eventId=?'
      : 'UPDATE capacity_events SET transactionSynced=1 WHERE eventId=?'
    db.prepare(sql).run(eventId)
  })
}
export function readRecentCapacityEvents(limit = 30): CapacityEvent[] {
  const safeLimit = Math.max(1, Math.min(100, Number.isInteger(limit) ? limit : 30))
  return withDatabase(db => db.prepare(
    'SELECT * FROM capacity_events ORDER BY seq DESC LIMIT ?'
  ).all(safeLimit) as CapacityEvent[])
}


export function readCapacityEvent(eventId: string): CapacityEvent | null {
  checkedEventId(eventId)
  return withDatabase(db =>
    (db.prepare('SELECT * FROM capacity_events WHERE eventId=?').get(eventId) as CapacityEvent | undefined) ?? null
  )
}

export type LocalCapacityTicket = CapacityTicket & {
  localManaged: true
  syncStatus: 'Pending' | 'Synced'
}

function localTicketFrom(row: { ticketJson: string; transactionSynced: number; canceled: number }): LocalCapacityTicket {
  const ticket = JSON.parse(row.ticketJson) as CapacityTicket
  return { ...ticket, status: row.canceled ? 'Canceled' : ticket.status, localManaged: true, syncStatus: row.transactionSynced === 1 ? 'Synced' : 'Pending' }
}

const ticketSelect = `
  SELECT e.ticketJson, e.transactionSynced, CASE WHEN c.ticketId IS NULL THEN 0 ELSE 1 END AS canceled
  FROM capacity_events e LEFT JOIN capacity_ticket_cancellations c ON e.ticketId=c.ticketId
  WHERE e.kind='IN'
`

export function readLocalCapacityTicket(ticketId: string): LocalCapacityTicket | null {
  return withDatabase(db => {
    const row = db.prepare(ticketSelect + ' AND e.ticketId=?').get(ticketId) as { ticketJson: string; transactionSynced: number; canceled: number } | undefined
    return row ? localTicketFrom(row) : null
  })
}

export function readLocalCapacityTickets(): LocalCapacityTicket[] {
  return withDatabase(db => (
    db.prepare(ticketSelect + ' ORDER BY e.seq DESC LIMIT 1000').all() as { ticketJson: string; transactionSynced: number; canceled: number }[]
  ).map(localTicketFrom))
}

export function cancelLocalCapacityTicket(ticketId: string, actor: CapacityActor) {
  checkedActor(actor)
  if (actor.role !== 'pengelola' && actor.role !== 'kasir_in') throw new CapacityError(403, 'Akun tidak dapat membatalkan tiket.')
  return atomic(db => {
    const event = db.prepare("SELECT * FROM capacity_events WHERE kind='IN' AND ticketId=?").get(ticketId) as CapacityEvent | undefined
    if (!event?.ticketJson) throw new CapacityError(404, 'Tiket lokal tidak ditemukan.')
    if (!db.prepare('SELECT ticketId FROM capacity_ticket_cancellations WHERE ticketId=?').get(ticketId)) {
      db.prepare('INSERT INTO capacity_ticket_cancellations(ticketId, canceledAt, username, cashierName) VALUES (?,?,?,?)')
        .run(ticketId, new Date().toISOString(), actor.username, actor.name)
      db.prepare('UPDATE capacity_events SET transactionSynced=0 WHERE eventId=?').run(event.eventId)
    }
    // A payment cancellation does not prove that a visitor physically left.
    const row = db.prepare(ticketSelect + ' AND e.ticketId=?').get(ticketId) as { ticketJson: string; transactionSynced: number; canceled: number }
    return localTicketFrom(row)
  })
}

// Compare the status actually written to Sheets before acknowledging a ticket.
// A concurrent cancellation keeps its queue entry pending if the upload was old.
export function markLocalTicketSynced(eventId: string, status: 'Valid' | 'Canceled') {
  return atomic(db => {
    const event = db.prepare("SELECT ticketId FROM capacity_events WHERE kind='IN' AND eventId=?").get(eventId) as { ticketId: string } | undefined
    if (!event) return false
    const canceled = !!db.prepare('SELECT ticketId FROM capacity_ticket_cancellations WHERE ticketId=?').get(event.ticketId)
    if ((canceled ? 'Canceled' : 'Valid') !== status) return false
    db.prepare('UPDATE capacity_events SET transactionSynced=1 WHERE eventId=?').run(eventId)
    return true
  })
}

export function readCapacitySyncCounts() {
  return withDatabase(db => db.prepare(`
    SELECT COUNT(*) AS pendingEvents,
           COALESCE(SUM(CASE WHEN logSynced=0 THEN 1 ELSE 0 END),0) AS pendingLogs,
           COALESCE(SUM(CASE WHEN transactionSynced=0 THEN 1 ELSE 0 END),0) AS pendingTickets
    FROM capacity_events WHERE logSynced=0 OR transactionSynced=0
  `).get() as { pendingEvents: number; pendingLogs: number; pendingTickets: number })
}

const SYNC_LEASE_MS = 5 * 60 * 1000

export function claimCapacitySync(owner: string) {
  return atomic(db => {
    const now = Date.now()
    const state = db.prepare('SELECT * FROM capacity_sync_state WHERE id=1').get() as {
      owner: string | null; leaseUntil: number; retryAt: number; failures: number
    }
    if (state.owner && state.leaseUntil > now) {
      return { acquired: false as const, reason: 'busy' as const, retryAfterSeconds: 5 }
    }
    if (state.retryAt > now) {
      return { acquired: false as const, reason: 'cooldown' as const, retryAfterSeconds: Math.ceil((state.retryAt - now) / 1000) }
    }
    db.prepare('UPDATE capacity_sync_state SET owner=?, leaseUntil=? WHERE id=1').run(owner, now + SYNC_LEASE_MS)
    return { acquired: true as const }
  })
}

export function renewCapacitySync(owner: string) {
  return atomic(db => {
    const now = Date.now()
    const result = db.prepare('UPDATE capacity_sync_state SET leaseUntil=? WHERE id=1 AND owner=? AND leaseUntil>?')
      .run(now + SYNC_LEASE_MS, owner, now)
    if (result.changes !== 1) throw new CapacityError(409, 'Sesi sinkronisasi berubah; coba lagi.')
  })
}

export function finishCapacitySync(owner: string, success: boolean) {
  return atomic(db => {
    const state = db.prepare('SELECT owner,failures FROM capacity_sync_state WHERE id=1').get() as { owner: string | null; failures: number }
    if (state.owner !== owner) return
    const failures = success ? 0 : Math.min(10, state.failures + 1)
    // Avoid repeatedly contacting Google when the internet is unavailable.
    const delay = success ? 0 : Math.min(300_000, 15_000 * (2 ** Math.min(failures - 1, 5)))
    db.prepare('UPDATE capacity_sync_state SET owner=NULL, leaseUntil=0, failures=?, retryAt=? WHERE id=1')
      .run(failures, success ? 0 : Date.now() + delay)
  })
}
