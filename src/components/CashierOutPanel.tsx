'use client'

import { useRef, useState } from 'react'

const MAX_CAPACITY = 800

export type CapacitySnapshot = {
  // Data resmi dari server, bukan hasil hitung transaksi di browser.
  inside: number
  enteredToday: number
  exitedToday: number
  updatedAt: string
}

type CashierOutPanelProps = {
  cashierName: string
  snapshot: CapacitySnapshot | null
  connected: boolean
  // Kedua callback harus menyegarkan snapshot dari server. Jangan mengurangi
  // kapasitas secara optimistis sebelum server mengonfirmasi pencatatan.
  onRefresh: () => Promise<void>
  onRecordExit: (quantity: number) => Promise<void>
}

export default function CashierOutPanel({
  cashierName,
  snapshot,
  connected,
  onRefresh,
  onRecordExit,
}: CashierOutPanelProps) {
  const [quantity, setQuantity] = useState('1')
  const [busy, setBusy] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [needsReview, setNeedsReview] = useState(false)
  const lock = useRef(false)

  const inside = snapshot?.inside
  const validSnapshot = snapshot !== null &&
    Number.isInteger(snapshot.inside) &&
    snapshot.inside >= 0 &&
    snapshot.inside <= MAX_CAPACITY
  const amount = Number(quantity)
  const validQuantity = /^\d+$/.test(quantity) &&
    Number.isSafeInteger(amount) &&
    amount > 0 &&
    validSnapshot &&
    amount <= (inside ?? 0)
  const available = validSnapshot ? MAX_CAPACITY - snapshot.inside : null
  const canRecord = connected && validQuantity && !busy && !refreshing && !needsReview

  async function refresh() {
    if (lock.current) return
    lock.current = true
    setRefreshing(true)
    setError('')
    setMessage('')
    try {
      await onRefresh()
      if (needsReview) {
        setMessage('Periksa riwayat pencatatan terakhir sebelum mencoba kembali.')
      }
    } catch {
      setError('Data belum dapat diperbarui. Silakan periksa koneksi.')
    } finally {
      setRefreshing(false)
      lock.current = false
    }
  }

  async function recordExit() {
    if (!canRecord || lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    setMessage('')
    try {
      // Server wajib memeriksa sesi Kasir OUT, batas jumlah, dan idempotensi.
      // Props ini hanya antarmuka; tidak memberikan hak akses pada pengguna.
      await onRecordExit(amount)
      setMessage(amount.toLocaleString('id-ID') + ' pengunjung keluar berhasil dicatat.')
      setQuantity('1')
    } catch {
      // Bisa jadi server berhasil mencatat tetapi respons tidak sampai.
      // Blokir pengiriman ulang sampai petugas meninjau riwayat transaksi.
      setNeedsReview(true)
      setError('Pencatatan belum dapat dikonfirmasi. Periksa riwayat terlebih dahulu agar tidak tercatat dua kali.')
    } finally {
      setBusy(false)
      lock.current = false
    }
  }

  function adjust(delta: number) {
    const value = Number.isInteger(amount) ? amount : 1
    setQuantity(String(Math.max(1, Math.min(inside ?? 1, value + delta))))
  }

  return (
    <section aria-label="Kasir OUT" className="min-h-screen bg-[#f7f6f0] text-[#303a32]">
      <header className="border-b border-[#d8ddd6] bg-[#526b56] px-5 py-5 text-white sm:px-8">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[#dce7dc]">SGODEAN NGILIRAN</p>
            <h1 className="mt-1 text-2xl font-bold">Kasir OUT</h1>
            <p className="mt-1 text-sm text-[#e4e9e3]">Petugas: {cashierName}</p>
          </div>
          <span className="rounded-full border border-white/30 px-3 py-1.5 text-xs font-semibold">
            {connected && validSnapshot ? 'Terhubung' : 'Data belum tersedia'}
          </span>
        </div>
      </header>

      <main className="mx-auto grid max-w-5xl gap-5 p-5 sm:p-8 lg:grid-cols-[1fr_1fr]">
        <div className="rounded-2xl border border-[#d8ddd6] bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-bold">Kapasitas pengunjung</h2>
          <div className="mt-5 rounded-2xl bg-[#526b56] p-5 text-white">
            <p className="text-sm text-white/85">Pengunjung di dalam</p>
            <p className="mt-2 text-4xl font-bold tabular-nums">
              {validSnapshot ? inside : '—'}
              <span className="ml-1 text-xl font-normal text-white/70">/ {MAX_CAPACITY}</span>
            </p>
            {validSnapshot && (
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/20"
                role="progressbar" aria-label="Kapasitas terisi"
                aria-valuemin={0} aria-valuemax={MAX_CAPACITY} aria-valuenow={inside}>
                <div className="h-full rounded-full bg-[#b7c4a8]" style={{width: ((inside ?? 0) / MAX_CAPACITY * 100) + '%'}} />
              </div>
            )}
            <p className="mt-3 text-sm">Sisa kuota: {available ?? '—'} orang</p>
            {!connected && snapshot && <p className="mt-2 text-xs text-white/90">Data terakhir; belum terverifikasi saat ini.</p>}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-[#d8ddd6] p-3">
              <p className="text-xs text-[#526b56]">Masuk hari ini</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{validSnapshot ? snapshot.enteredToday : '—'}</p>
            </div>
            <div className="rounded-xl border border-[#d8ddd6] p-3">
              <p className="text-xs text-[#526b56]">Keluar hari ini</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{validSnapshot ? snapshot.exitedToday : '—'}</p>
            </div>
          </div>
          {snapshot && <p className="mt-4 text-xs text-[#526b56]">Diperbarui: {snapshot.updatedAt}</p>}
          <button type="button" disabled={busy || refreshing} onClick={() => void refresh()}
            className="mt-4 w-full rounded-xl border border-[#526b56] px-4 py-3 text-sm font-semibold text-[#526b56] disabled:opacity-50">
            {refreshing ? 'Memperbarui...' : 'Perbarui data'}
          </button>
        </div>

        <div className="rounded-2xl border border-[#d8ddd6] bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-bold">Catat pengunjung keluar</h2>
          <p className="mt-2 text-sm text-[#526b56]">Masukkan jumlah orang yang benar-benar meninggalkan area wisata.</p>
          <label htmlFor="cashier-out-quantity" className="mt-6 block text-sm font-semibold">Jumlah orang</label>
          <div className="mt-2 grid grid-cols-[48px_1fr_48px] gap-2">
            <button type="button" aria-label="Kurangi jumlah" onClick={() => adjust(-1)} disabled={busy || refreshing || !validSnapshot || amount <= 1} className="rounded-xl border border-[#d8ddd6] text-xl font-bold disabled:opacity-40">−</button>
            <input id="cashier-out-quantity" inputMode="numeric" type="number" min="1" max={inside ?? 0} step="1"
              value={quantity} disabled={busy || refreshing || !validSnapshot}
              onChange={event => setQuantity(event.target.value)}
              className="min-w-0 rounded-xl border border-[#d8ddd6] px-3 py-3 text-center text-2xl font-bold" />
            <button type="button" aria-label="Tambah jumlah" onClick={() => adjust(1)} disabled={busy || refreshing || !validSnapshot || amount >= (inside ?? 0)} className="rounded-xl border border-[#d8ddd6] text-xl font-bold disabled:opacity-40">+</button>
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2">
            {[1, 5, 10, 20].map(value => (
              <button key={value} type="button" disabled={busy || refreshing || !validSnapshot || value > (inside ?? 0)}
                onClick={() => setQuantity(String(value))}
                className={'rounded-lg border px-2 py-2 text-sm font-semibold disabled:opacity-40 ' + (amount === value ? 'border-[#526b56] bg-[#e1ebdf] text-[#526b56]' : 'border-[#d8ddd6]')}>
                {value}
              </button>
            ))}
          </div>
          {!validQuantity && validSnapshot && <p className="mt-3 text-sm text-[#8a3b30]">{inside === 0 ? 'Tidak ada pengunjung di dalam.' : 'Jumlah harus antara 1 dan ' + inside + ' orang.'}</p>}
          <button type="button" disabled={!canRecord} onClick={() => void recordExit()}
            className="mt-6 w-full rounded-xl bg-[#526b56] px-4 py-4 text-sm font-bold text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? 'Mencatat...' : 'Konfirmasi pengunjung keluar'}
          </button>
          {message && <p role="status" className="mt-4 rounded-xl bg-[#e1ebdf] p-3 text-sm text-[#365b39]">{message}</p>}
          {error && <p role="alert" className="mt-4 rounded-xl bg-[#fff1ef] p-3 text-sm text-[#8a3b30]">{error}</p>}
          {needsReview && <button type="button" onClick={() => {setNeedsReview(false); setError(''); setMessage('')}} disabled={busy || refreshing || !connected || !validSnapshot}
            className="mt-3 w-full rounded-xl border border-[#8a3b30] px-3 py-3 text-sm font-semibold text-[#8a3b30] disabled:opacity-50">
            Saya sudah memeriksa riwayat, buka kembali input
          </button>}
        </div>
      </main>
    </section>
  )
}
