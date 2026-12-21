'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import CashierOutPanel, { type CapacitySnapshot } from '@/components/CashierOutPanel'
import { syncCapacityQueue, syncQueueMessage } from '@/lib/capacity-sync-client'

type Pending = { eventId: string; quantity: number }
type History = {
  eventId: string
  occurredAt: string
  cashierName: string
  amount: number
  insideAfter: number
  synced: boolean
}
function makeEventId() {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return 'out-' + Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('')
}
function timeLabel(value: string) {
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta', dateStyle: 'short', timeStyle: 'medium',
  }).format(date) + ' WIB' : value
}

export default function CashierOutScreen({ cashierName, cashierUsername }: { cashierName: string; cashierUsername: string }) {
  const [snapshot, setSnapshot] = useState<CapacitySnapshot | null>(null)
  const [connected, setConnected] = useState(false)
  const [history, setHistory] = useState<History[]>([])
  const [pending, setPending] = useState<Pending | null>(null)
  const [initializedClient, setInitializedClient] = useState(false)
  const [recording, setRecording] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [panelKey, setPanelKey] = useState(0)
  const pendingRef = useRef<Pending | null>(null)
  const busyRef = useRef(false)
  const requestSequence = useRef(0)
  const storageKey = 'sgodean-out-pending:' + cashierUsername

  const clearPending = useCallback(() => {
    window.localStorage.removeItem(storageKey)
    pendingRef.current = null
    setPending(null)
  }, [storageKey])

  const refresh = useCallback(async () => {
    if (busyRef.current) return
    const seq = ++requestSequence.current
    const saved = pendingRef.current
    try {
      const response = await fetch('/api/capacity/exit' + (saved ? '?eventId=' + encodeURIComponent(saved.eventId) : ''), {
        credentials: 'same-origin', cache: 'no-store',
      })
      const result = await response.json() as { snapshot?: CapacitySnapshot | null; history?: History[]; matched?: { eventId: string; amount: number } | null; error?: string }
      if (seq !== requestSequence.current || busyRef.current) return
      if (response.status === 401) {
        window.location.replace('/login')
        throw new Error('Sesi telah berakhir.')
      }
      if (!response.ok || result.snapshot === undefined || !Array.isArray(result.history)) throw new Error(result.error || 'Server lokal belum terhubung.')
      setSnapshot(result.snapshot)
      setHistory(result.history)
      setConnected(true)
      if (saved && result.matched?.eventId === saved.eventId && result.matched.amount === saved.quantity) {
        clearPending()
        setNotice(saved.quantity + ' pengunjung keluar telah dikonfirmasi oleh server.')
        setError('')
        setPanelKey(key => key + 1)
      }
    } catch (failure) {
      if (seq === requestSequence.current) {
        setConnected(false)
        setError(failure instanceof Error ? failure.message : 'Server lokal belum terhubung.')
      }
      throw failure
    }
  }, [clearPending])

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey)
      if (raw) {
        const item = JSON.parse(raw) as Pending
        if (typeof item.eventId !== 'string' || !/^out-[0-9a-f]{32}$/.test(item.eventId) ||
          !Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 800) {
          throw new Error('Catatan pending tidak valid.')
        }
        pendingRef.current = item
        setPending(item)
      }
      setInitializedClient(true)
      void refresh().catch(() => {})
      const timer = window.setInterval(() => { void refresh().catch(() => {}) }, 5000)
      return () => { window.clearInterval(timer); requestSequence.current += 1 }
    } catch {
      setError('Catatan pending tidak dapat dibaca. Hubungi pengelola sebelum mencatat kembali.')
      setConnected(false)
      setInitializedClient(false)
    }
  }, [refresh, storageKey])

  const recordExit = useCallback(async (quantity: number) => {
    if (busyRef.current) throw new Error('Pencatatan sedang berlangsung.')
    if (!initializedClient || !connected) throw new Error('Server lokal belum siap.')
    const existing = pendingRef.current
    if (existing && existing.quantity !== quantity) throw new Error('Selesaikan pencatatan sebelumnya terlebih dahulu.')
    const intent = existing ?? { eventId: makeEventId(), quantity }
    busyRef.current = true
    requestSequence.current += 1
    setRecording(true)
    setError('')
    setNotice('')
    try {
      // Persist the same request ID before contacting the server so a lost
      // response or page reload cannot cause a second visitor-count deduction.
      window.localStorage.setItem(storageKey, JSON.stringify(intent))
      pendingRef.current = intent
      setPending(intent)
      const response = await fetch('/api/capacity/exit', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'Segodean-POS' },
        body: JSON.stringify(intent),
      })
      const result = await response.json() as { recorded?: boolean; snapshot?: CapacitySnapshot; rejected?: boolean; error?: string; eventId?: string }
      if (response.status === 401) {
        window.location.replace('/login')
        throw new Error('Sesi berakhir; pencatatan tertunda disimpan.')
      }
      if (!response.ok || !result.recorded || result.eventId !== intent.eventId || !result.snapshot) {
        // Only the route's explicit business rejection guarantees no new write.
        if (result.rejected) clearPending()
        throw new Error(result.error || 'Pencatatan belum dikonfirmasi.')
      }
      setSnapshot(result.snapshot)
      clearPending()
      setNotice(quantity + ' pengunjung keluar berhasil dicatat.')
      setConnected(true)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Pencatatan belum dikonfirmasi.')
      throw failure
    } finally {
      busyRef.current = false
      setRecording(false)
      void refresh().catch(() => {})
    }
  }, [initializedClient, connected, storageKey, clearPending, refresh])

  async function retryPending() {
    if (!pending || recording) return
    try {
      await recordExit(pending.quantity)
      setPanelKey(key => key + 1)
    } catch { /* Feedback rendered above */ }
  }

  async function syncNow() {
    if (syncing || recording) return
    setSyncing(true)
    try {
      const result = await syncCapacityQueue()
      setNotice(syncQueueMessage(result))
      await refresh()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Google Sheets belum dapat disinkronkan.')
    } finally {
      setSyncing(false)
    }
  }

  async function logout() {
    if (loggingOut || recording || pendingRef.current) return
    setLoggingOut(true)
    setError('')
    try {
      const response = await fetch('/api/auth/session', {
        method: 'DELETE', credentials: 'same-origin',
        headers: { 'X-Requested-With': 'Segodean-POS' },
      })
      if (!response.ok) throw new Error('logout')
      window.location.replace('/login')
    } catch {
      setError('Sesi belum berhasil diakhiri. Silakan coba lagi.')
      setLoggingOut(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#f7f6f0]">
      <div className="border-b border-[#d8ddd6] bg-white px-5 py-3 sm:px-8">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-semibold text-[#526b56]">Kasir OUT</p>
          <div className="flex gap-3">
            <Link href="/" className="rounded-lg border border-[#d8ddd6] px-4 py-2 text-sm font-semibold text-[#526b56]">Halaman publik</Link>
            <button type="button" disabled={loggingOut || recording || pending !== null} onClick={() => void logout()} className="rounded-lg bg-[#526b56] px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
              {loggingOut ? 'Memproses...' : 'Keluar'}
            </button>
          </div>
        </div>
        {error && <p role="alert" className="mx-auto mt-2 max-w-5xl text-sm text-[#8a3b30]">{error}</p>}
        {notice && <p role="status" className="mx-auto mt-2 max-w-5xl text-sm text-[#365b39]">{notice}</p>}
      </div>
      <div role="status" className="mx-auto max-w-5xl px-5 pt-4 text-sm text-[#526b56] sm:px-8">
        {!connected ? 'Menunggu koneksi ke server lokal.' : !snapshot ? 'Kapasitas awal belum ditetapkan oleh pengelola.' : 'Pencatatan tersimpan di server lokal; sinkronisasi Google Sheets terpisah.'}
      </div>
      {pending && (
        <div className="mx-auto mt-3 max-w-5xl px-5 sm:px-8">
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            Ada pencatatan {pending.quantity} orang yang belum dikonfirmasi. Gunakan tombol ini untuk mengirim ulang ID yang sama.
            <button type="button" disabled={!connected || recording} onClick={() => void retryPending()}
              className="mt-2 block rounded-lg bg-[#526b56] px-3 py-2 font-semibold text-white disabled:opacity-50">Konfirmasi ulang pencatatan</button>
          </div>
        </div>
      )}
      <CashierOutPanel
        key={panelKey}
        cashierName={cashierName}
        snapshot={snapshot ? { ...snapshot, updatedAt: timeLabel(snapshot.updatedAt) } : null}
        connected={connected && initializedClient && pending === null}
        onRefresh={refresh}
        onRecordExit={recordExit}
      />
      <section className="mx-auto max-w-5xl px-5 pb-8 sm:px-8">
        <div className="rounded-2xl border border-[#d8ddd6] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-[#303a32]">Riwayat pengunjung keluar</h2>
            <button type="button" disabled={!connected || syncing || recording} onClick={() => void syncNow()}
              className="rounded-lg bg-[#526b56] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
              {syncing ? 'Menyinkronkan...' : 'Sinkronkan Google Sheets'}
            </button>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-sm">
              <thead><tr className="border-b text-[#526b56]"><th className="p-2">Waktu</th><th className="p-2">Petugas</th><th className="p-2">Keluar</th><th className="p-2">Di dalam</th><th className="p-2">Sinkronisasi</th></tr></thead>
              <tbody>
                {history.map(item => <tr key={item.eventId} className="border-b border-[#e9e9e1]"><td className="p-2">{timeLabel(item.occurredAt)}</td><td className="p-2">{item.cashierName}</td><td className="p-2">{item.amount}</td><td className="p-2">{item.insideAfter}</td><td className="p-2">{item.synced ? 'Tersinkron' : 'Menunggu'}</td></tr>)}
                {history.length === 0 && <tr><td className="p-3 text-[#526b56]" colSpan={5}>Belum ada riwayat pengunjung keluar.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  )
}
