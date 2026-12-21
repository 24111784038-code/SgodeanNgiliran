'use client'

export type SyncQueueResult = {
  status: 'idle' | 'ok' | 'pending' | 'busy' | 'cooldown'
  pendingEvents: number
  pendingLogs: number
  pendingTickets: number
  logsSynced: number
  ticketsSynced: number
  retryAfterSeconds?: number
  error?: string
}

let activeSync: Promise<SyncQueueResult> | null = null
export function syncCapacityQueue(): Promise<SyncQueueResult> {
  if (activeSync) return activeSync
  activeSync = (async () => {
    const response = await fetch('/api/capacity/sync', {
      method:'POST', credentials:'same-origin',
      headers:{'X-Requested-With':'Segodean-POS'},
    })
    const data = await response.json() as SyncQueueResult
    if (response.status === 401) {
      window.location.replace('/login')
      throw new Error('Sesi kasir berakhir.')
    }
    if (!response.ok || !data.status) throw new Error(data.error || 'Antrean belum dapat disinkronkan.')
    return data
  })().finally(() => { activeSync = null })
  return activeSync
}

export function syncQueueMessage(result: SyncQueueResult) {
  if(result.status === 'idle') return 'Tidak ada antrean server lokal.'
  if(result.status === 'busy') return 'Sinkronisasi sedang dijalankan oleh perangkat lain.'
  if(result.status === 'cooldown') return 'Menunggu koneksi Google Sheets; coba lagi dalam ' + (result.retryAfterSeconds ?? 15) + ' detik.'
  if(result.status === 'pending') return (result.error || 'Google Sheets belum tersedia.') + ' Data tetap tersimpan di server lokal.'
  return result.ticketsSynced + ' transaksi dan ' + result.logsSynced + ' catatan kapasitas tersinkron. Sisa antrean: ' + result.pendingEvents + '.'
}
