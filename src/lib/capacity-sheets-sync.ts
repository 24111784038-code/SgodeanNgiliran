import { randomUUID } from 'node:crypto'
import type { JWT } from 'google-auth-library'
import {
  ensureTabsExist, quoteSheetTitle, getGoogleSheetsClient, classifyGoogleSheetsError,
  getJakartaDateKey, getJakartaTimeLabel, syncTransactionsToSpreadsheet, isValidTransaction,
} from '@/lib/google-sheets'
import {
  type CapacityEvent, CapacityError, readCapacitySyncCounts, readPendingCapacityEvents,
  claimCapacitySync, renewCapacitySync, finishCapacitySync, markCapacityEventSynced,
  readLocalCapacityTicket, markLocalTicketSynced,
} from '@/lib/capacity-store'

const LOG_TAB = 'Log Kapasitas'
const LOG_HEADERS = [
  'ID Pencatatan', 'Tanggal', 'Waktu (WIB)', 'Jenis', 'Pos', 'Username', 'Nama Kasir',
  'Jumlah', 'Perubahan Kapasitas', 'Pengunjung di Dalam', 'ID Transaksi', 'Catatan',
] as const
type BatchGet = { valueRanges?: { values?: string[][] }[] }

async function syncLogs(auth: JWT, spreadsheetId: string, events: CapacityEvent[], owner: string) {
  if (!events.length) return 0
  const base = 'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(spreadsheetId)
  const tab = quoteSheetTitle(LOG_TAB)
  await ensureTabsExist(auth, base, [LOG_TAB])
  const ranges = [tab + '!A1:L1', tab + '!A2:A'].map(range => 'ranges=' + encodeURIComponent(range)).join('&')
  const response = await auth.request<BatchGet>({ url: base + '/values:batchGet?' + ranges })
  const header = response.data.valueRanges?.[0]?.values?.[0] ?? []
  const ids = new Set((response.data.valueRanges?.[1]?.values ?? []).map(row => String(row[0] ?? '').trim()).filter(Boolean))
  if (!header.length && ids.size === 0) {
    await auth.request({
      url: base + '/values/' + encodeURIComponent(tab + '!A1:L1') + '?valueInputOption=RAW',
      method:'PUT', data:{values:[[...LOG_HEADERS]]},
    })
  } else if (!LOG_HEADERS.every((value,index) => header[index] === value)) {
    // Do not overwrite a user-created tab with a different schema.
    throw new CapacityError(409, 'Tab Log Kapasitas sudah ada dengan header berbeda. Periksa tab tanpa menghapus data.')
  }
  const rows = events.filter(event => !ids.has(event.eventId)).map(event => {
    const date = new Date(event.occurredAt)
    return [
      event.eventId, getJakartaDateKey(date), getJakartaTimeLabel(date), event.kind,
      event.station, event.username, event.cashierName, event.amount, event.delta,
      event.insideAfter, event.ticketId ?? '', event.reason ?? '',
    ]
  })
  if (rows.length) {
    await auth.request({
      url: base + '/values/' + encodeURIComponent(tab + '!A:L') + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',
      method:'POST', data:{values:rows},
    })
  }
  // A retry after an ambiguous response re-reads IDs before appending.
  await renewCapacitySync(owner)
  for (const event of events) await markCapacityEventSynced(event.eventId, 'log')
  return events.length
}

export async function synchronizeCapacityQueue() {
  const counts = await readCapacitySyncCounts()
  if (!counts.pendingEvents) return { status:'idle' as const, logsSynced: 0, ticketsSynced: 0, ...counts }
  const owner = randomUUID()
  const claim = await claimCapacitySync(owner)
  if (!claim.acquired) return { status: claim.reason, retryAfterSeconds: claim.retryAfterSeconds, logsSynced:0, ticketsSynced:0, ...counts }

  let success = false
  let logsSynced = 0
  let ticketsSynced = 0
  try {
    const client = getGoogleSheetsClient()
    if (!client.ok) throw new CapacityError(client.status, client.error)

    // Bound requests and renew the shared server-side lease before each one.
    // Also used by the existing transaction synchronization helper.
    const auth = client.auth
    const originalRequest = auth.request.bind(auth)
    auth.request = (async (options: Parameters<typeof auth.request>[0]) => {
      await renewCapacitySync(owner)
      return originalRequest({ ...options, timeout: 15000, retry: false })
    }) as typeof auth.request

    const events = await readPendingCapacityEvents(25)
    logsSynced = await syncLogs(auth, client.spreadsheetId, events.filter(row => row.logSynced === 0), owner)
    const tickets = (await Promise.all(events.map(async event => {
      if (event.transactionSynced || !event.ticketId) return []
      const ticket = await readLocalCapacityTicket(event.ticketId)
      if (!ticket) throw new Error('Tiket lokal tidak konsisten.')
      if (!isValidTransaction(ticket)) throw new CapacityError(409, 'Ada tiket lokal yang belum lolos validasi tarif. Data tetap disimpan.')
      return [{ eventId: event.eventId, ticket }]
    }))).flat()
    if (tickets.length) {
      await renewCapacitySync(owner)
      const result = await syncTransactionsToSpreadsheet(auth, client.spreadsheetId, tickets.map(item => item.ticket))
      await renewCapacitySync(owner)
      const ids = new Set(result.syncedIds)
      for (const { eventId, ticket } of tickets) {
        if (ids.has(ticket.id) && await markLocalTicketSynced(eventId, ticket.status)) ticketsSynced += 1
      }
    }
    success = true
    return { status:'ok' as const, logsSynced, ticketsSynced, ...(await readCapacitySyncCounts()) }
  } catch(error) {
    const message = error instanceof CapacityError ? error.message : classifyGoogleSheetsError(error).error
    return { status:'pending' as const, error:message, logsSynced, ticketsSynced, ...(await readCapacitySyncCounts()) }
  } finally {
    await finishCapacitySync(owner, success)
  }
}
