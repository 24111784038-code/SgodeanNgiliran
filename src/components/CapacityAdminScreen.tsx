'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { syncCapacityQueue, syncQueueMessage } from '@/lib/capacity-sync-client'

type Snapshot = { inside: number; enteredToday: number; exitedToday: number; updatedAt: string; revision: number }
type History = { eventId: string; kind: 'OPENING' | 'CORRECTION'; occurredAt: string; cashierName: string; delta: number; insideAfter: number; reason: string | null; synced: boolean }
type Intent = { action: 'initialize' | 'correct'; eventId: string; inside: number; expectedRevision: number | null; reason: string; confirmed: true }
type Data = { snapshot: Snapshot | null; history: History[]; pendingEvents: number; matched?: { eventId: string } | null; error?: string }

const card = 'rounded-2xl border border-[#d9d9cd] bg-white p-5 shadow-sm sm:p-6'
const button = 'rounded-xl bg-[#526b56] px-4 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-40'
const field = 'w-full rounded-xl border border-[#c9cfc3] bg-white px-4 py-3 text-sm text-[#303a32] outline-none focus:border-[#526b56] disabled:opacity-60'
const formatTime = (value: string) => new Intl.DateTimeFormat('id-ID', {timeZone:'Asia/Jakarta', dateStyle:'medium', timeStyle:'short'}).format(new Date(value)) + ' WIB'

export default function CapacityAdminScreen({ username, name }: { username: string; name: string }) {
  const storage = 'sgodean-capacity-admin-pending-v1:' + username
  const [data, setData] = useState<Data | null>(null)
  const [count, setCount] = useState('')
  const [reason, setReason] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [pending, setPending] = useState<Intent | null>(null)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const pendingRef = useRef<Intent | null>(null)
  const busyRef = useRef(false)

  const clearPending = useCallback(() => {
    window.localStorage.removeItem(storage)
    pendingRef.current = null
    setPending(null)
  }, [storage])

  const load = useCallback(async () => {
    const saved = pendingRef.current
    const response = await fetch('/api/capacity/admin' + (saved ? '?eventId=' + encodeURIComponent(saved.eventId) : ''), {cache:'no-store', credentials:'same-origin'})
    const body = await response.json() as Data
    if (response.status === 401) { window.location.replace('/login'); throw new Error('Sesi berakhir.') }
    if (response.status === 403) { window.location.replace('/?page=cashier'); throw new Error('Akses ditolak.') }
    if (!response.ok || body.snapshot === undefined || !Array.isArray(body.history)) throw new Error(body.error || 'Server lokal belum siap.')
    setData(body)
    // Refresh always invalidates the physical-count confirmation. Never silently
    // apply an old manual count against a newer revision.
    setCount('')
    setReason('')
    setConfirmed(false)
    if (saved && body.matched?.eventId === saved.eventId) {
      clearPending()
      setNotice('Pencatatan sebelumnya sudah tersimpan di database lokal.')
    }
  }, [clearPending])

  const refresh = useCallback(async () => {
    if (busyRef.current) return
    busyRef.current = true; setBusy(true); setError('')
    try { await load() } catch (failure) {
      setData(null)
      setError(failure instanceof Error ? failure.message : 'Koneksi lokal gagal.')
    } finally { busyRef.current = false; setBusy(false) }
  }, [load])

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storage)
      if (raw) {
        const value = JSON.parse(raw) as Intent
        if (!/^adm-[a-f0-9]{32}$/.test(value.eventId) ||
          !Number.isSafeInteger(value.inside) || value.inside < 0 || value.inside > 800 || value.confirmed !== true ||
          (value.action !== 'initialize' && value.action !== 'correct') ||
          (value.action === 'initialize' && value.expectedRevision !== null) ||
          (value.action === 'correct' && (!Number.isSafeInteger(value.expectedRevision) || (value.expectedRevision ?? 0) < 1 || typeof value.reason !== 'string' || value.reason.trim().length < 3 || value.reason.length > 200))) {
          throw new Error('Catatan pengaturan tertunda tidak valid. Hubungi administrator.')
        }
        pendingRef.current = value
        setPending(value)
      }
      setReady(true)
      void refresh()
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Penyimpanan peramban tidak tersedia.') }
  }, [storage, refresh])

  const validCount = /^\d{1,3}$/.test(count) && Number(count) <= 800
  const validForm = !!data && validCount && confirmed && (!data.snapshot || (Number(count) !== data.snapshot.inside && reason.trim().length >= 3 && reason.length <= 200))

  async function submit() {
    if (busyRef.current || !ready || !data) return
    const existing = pendingRef.current
    if (!existing && !validForm) return
    if (existing && !window.confirm('Periksa kembali jumlah aktual. Coba ulang pencatatan yang sama tanpa membuat ID baru?')) return
    const eventId = existing?.eventId ?? 'adm-' + Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2,'0')).join('')
    const intent: Intent = existing ?? {
      action: data.snapshot ? 'correct' : 'initialize',
      eventId, inside: Number(count), expectedRevision: data.snapshot?.revision ?? null,
      reason: data.snapshot ? reason.trim() : '', confirmed: true,
    }
    busyRef.current = true; setBusy(true); setError(''); setNotice('')
    try {
      window.localStorage.setItem(storage, JSON.stringify(intent))
      pendingRef.current = intent
      setPending(intent)
      const response = await fetch('/api/capacity/admin', {
        method:'POST', credentials:'same-origin', headers:{'Content-Type':'application/json','X-Requested-With':'Segodean-POS'},
        body:JSON.stringify(intent),
      })
      const result = await response.json() as { recorded?: boolean; rejected?: boolean; error?: string }
      if (response.status === 401) { window.location.replace('/login'); throw new Error('Sesi berakhir.') }
      if (!response.ok || !result.recorded) {
        if (result.rejected) {
          clearPending()
          setCount(''); setReason(''); setConfirmed(false)
          setData(null)
          try { await load() } catch {}
        }
        throw new Error(result.error || 'Pencatatan belum dapat dikonfirmasi.')
      }
      clearPending()
      setNotice(intent.action === 'initialize' ? 'Kapasitas awal berhasil ditetapkan.' : 'Koreksi berhasil tersimpan. Riwayat transaksi tidak diubah.')
      setData(null)
      await load()
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Pencatatan belum dikonfirmasi.') }
    finally { busyRef.current = false; setBusy(false) }
  }

  async function syncNow() {
    if (busyRef.current) return
    busyRef.current = true; setBusy(true); setError('')
    try { setNotice(syncQueueMessage(await syncCapacityQueue())); await load() }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Sinkronisasi belum tersedia.') }
    finally { busyRef.current = false; setBusy(false) }
  }

  const inside = data?.snapshot?.inside
  return (
    <main className="min-h-screen bg-[#efeee5] px-4 py-6 text-[#303a32] sm:px-8 sm:py-10">
      <div className="mx-auto max-w-6xl space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <a href="/?page=cashier" className="text-sm font-bold text-[#526b56]">← Dashboard kasir</a>
            <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Pengaturan kapasitas kolam</h1>
            <p className="mt-1 text-sm text-[#526b56]">Pengelola: {name}</p>
          </div>
          <button className={button} disabled={busy || !ready} onClick={() => void refresh()}>{busy ? 'Memproses...' : 'Perbarui data'}</button>
        </header>
        {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>}
        {notice && <div role="status" className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">{notice}</div>}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[['Sedang di dalam', inside], ['Sisa kapasitas', inside === undefined ? undefined : 800 - inside], ['Kapasitas maksimum',800]].map(([label,value]) => (
            <div key={label} className={card}><p className="text-xs font-semibold text-[#526b56]">{label}</p><p className="mt-2 text-3xl font-bold">{value ?? '—'} <span className="text-sm font-medium">orang</span></p></div>
          ))}
        </div>
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
          <section className={card}>
            <h2 className="text-lg font-bold">{data ? (data.snapshot ? 'Koreksi jumlah aktual' : 'Tetapkan kapasitas awal') : 'Pengaturan jumlah aktual'}</h2>
            <p className="mt-2 text-sm leading-6 text-[#526b56]">Hentikan sebentar pencatatan di kedua loket dan hitung orang yang masih berada di dalam area. Masukkan hasil hitung aktual, bukan jumlah tiket harian.</p>
            {data?.snapshot && <p className="mt-2 text-xs text-[#526b56]">Terakhir dicatat: {formatTime(data.snapshot.updatedAt)}. Bila jumlah berubah sebelum disimpan, koreksi ditolak.</p>}
            {pending ? (
              <div className="mt-5 space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
                <p className="font-bold">Pencatatan belum dikonfirmasi</p>
                <p>{pending.action === 'initialize' ? 'Jumlah awal' : 'Koreksi'}: {pending.inside} orang.</p>
                {pending.reason && <p>Alasan: {pending.reason}</p>}
                <button className={button} disabled={busy || !data} onClick={() => void submit()}>Coba ulang pencatatan sama</button>
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                <label className="block text-sm font-semibold">Jumlah aktual (0–800)
                  <input className={'mt-2 ' + field} inputMode="numeric" type="text" maxLength={3} placeholder="Masukkan hasil hitung" value={count} disabled={!data || busy || !ready} onChange={e => { setCount(e.target.value); setConfirmed(false) }} />
                </label>
                {data?.snapshot && <label className="block text-sm font-semibold">Alasan koreksi
                  <textarea className={'mt-2 ' + field} rows={3} maxLength={200} placeholder="Contoh: Selisih hasil hitung fisik" value={reason} disabled={busy} onChange={e => {setReason(e.target.value);setConfirmed(false)}} />
                </label>}
                <label className="flex items-start gap-3 text-sm leading-6">
                  <input className="mt-1 h-4 w-4 accent-[#526b56]" type="checkbox" checked={confirmed} disabled={!data || busy || !validCount} onChange={e => setConfirmed(e.target.checked)} />
                  Saya sudah menghitung pengunjung secara aktual dan memastikan kedua loket berhenti mencatat sementara.
                </label>
                <button className={'w-full ' + button} disabled={busy || !ready || !validForm} onClick={() => void submit()}>{data?.snapshot ? 'Simpan koreksi' : 'Tetapkan jumlah awal'}</button>
                <p className="text-xs leading-5 text-[#526b56]">Jumlah tidak direset saat berganti shift atau tanggal. Koreksi tidak mengubah pendapatan maupun tiket sebelumnya.</p>
              </div>
            )}
          </section>
          <section className={card}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><h2 className="text-lg font-bold">Riwayat pengaturan</h2><p className="mt-1 text-xs text-[#526b56]">{data ? data.pendingEvents + ' catatan menunggu sinkronisasi (semua jenis)' : 'Memuat data lokal'}</p></div>
              <button type="button" className={button} disabled={busy || !data || !!pending} onClick={() => void syncNow()}>Sinkronkan Sheets</button>
            </div>
            <div className="mt-4 space-y-3">
              {data?.history.length === 0 && <p className="rounded-xl bg-[#efeee5] p-4 text-sm text-[#526b56]">Belum ada pengaturan tercatat.</p>}
              {data?.history.map(row => (
                <article key={row.eventId} className="rounded-xl border border-[#e1e3db] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-bold">{row.kind === 'OPENING' ? 'Jumlah awal' : 'Koreksi'} · {row.insideAfter} orang</p><span className="rounded-full bg-[#efeee5] px-2 py-1 text-xs">{row.synced ? 'Tersinkron' : 'Tersimpan lokal'}</span></div>
                  <p className="mt-2 text-xs text-[#526b56]">{formatTime(row.occurredAt)} · {row.cashierName} · Perubahan {row.delta > 0 ? '+' : ''}{row.delta}</p>
                  {row.reason && <p className="mt-2 break-words text-sm">{row.reason}</p>}
                </article>
              ))}
            </div>
          </section>
        </div>
      </div>
    </main>
  )
}
