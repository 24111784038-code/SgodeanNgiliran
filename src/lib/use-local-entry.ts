'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

type Ticket = {
  id: string; timestamp: string; ticketId: string; category: string; unitPrice: number;
  quantity: number; payment: 'Tunai' | 'QRIS'; total: number;
  status: 'Valid' | 'Canceled'; syncStatus: 'Pending' | 'Synced'; localManaged: true;
}
type Snapshot = { inside: number; enteredToday: number; exitedToday: number; updatedAt: string }
type Sale = { ticketId: string; quantity: number; payment: 'Tunai' | 'QRIS'; expectedPrice: number }
type Pending = Sale & { eventId: string; username: string }
type EntryResult = { transaction: Ticket; snapshot: Snapshot | null }
const STORAGE = 'sgodean-in-pending-v1'

function makeId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return 'in-' + Array.from(bytes, value => value.toString(16).padStart(2,'0')).join('')
}

export function useLocalEntry() {
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [username, setUsername] = useState('')
  const [cashierName, setCashierName] = useState('')
  const [role, setRole] = useState('')
  const [pending, setPending] = useState<Pending | null>(null)
  const [connected, setConnected] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const pendingRef = useRef<Pending | null>(null)
  const busyRef = useRef(false)
  const seq = useRef(0)

  const clearPending = useCallback(() => {
    window.localStorage.removeItem(STORAGE)
    pendingRef.current = null
    setPending(null)
  }, [])

  const refresh = useCallback(async () => {
    if (busyRef.current) return
    const requestId = ++seq.current
    const saved = pendingRef.current
    try {
      const result = await fetch('/api/capacity/entry' + (saved ? '?eventId=' + encodeURIComponent(saved.eventId) : ''), {
        credentials: 'same-origin', cache: 'no-store',
      })
      const body = await result.json() as { username?: string; name?: string; role?: string; snapshot?: Snapshot | null; transactions?: Ticket[]; matched?: { eventId: string; transaction: Ticket | null } | null; error?: string }
      if (requestId !== seq.current || busyRef.current) return
      if (result.status === 401) { window.location.replace('/login'); return }
      if (!result.ok || !body.username || !Array.isArray(body.transactions) || body.snapshot === undefined) throw new Error(body.error || 'Server loket tidak terhubung.')
      setUsername(body.username)
      setCashierName(body.name || body.username)
      setRole(body.role || '')
      setTickets(body.transactions)
      setSnapshot(body.snapshot)
      setConnected(true)
      if (saved && body.username === saved.username && body.matched?.eventId === saved.eventId && body.matched.transaction) {
        clearPending()
        setNotice('Transaksi ' + body.matched.transaction.id + ' sudah tersimpan. Periksa riwayat sebelum menjual tiket lagi.')
        setError('')
      }
    } catch (failure) {
      if (requestId === seq.current) {
        setConnected(false)
        setError(failure instanceof Error ? failure.message : 'Server loket belum terhubung.')
      }
    }
  }, [clearPending])

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE)
      if (raw) {
        const item = JSON.parse(raw) as Pending
        if (!/^in-[0-9a-f]{32}$/.test(item.eventId) || typeof item.username !== 'string' ||
          !Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 800 ||
          (item.ticketId !== 'TKT-001' && item.ticketId !== 'TKT-002') ||
          (item.payment !== 'Tunai' && item.payment !== 'QRIS') ||
          !Number.isSafeInteger(item.expectedPrice) || item.expectedPrice <= 0) {
          throw new Error('Catatan transaksi tertunda tidak valid.')
        }
        pendingRef.current = item
        setPending(item)
      }
      setLoaded(true)
      void refresh()
      const timer = window.setInterval(() => { void refresh() }, 5000)
      return () => { window.clearInterval(timer); seq.current += 1 }
    } catch {
      setLoaded(false)
      setError('Catatan transaksi belum dapat dibaca. Hubungi pengelola.')
    }
  }, [refresh])

  const submit = useCallback(async (sale?: Sale): Promise<EntryResult> => {
    if (busyRef.current) throw new Error('Transaksi sedang diproses.')
    if (!loaded || !connected || !username) throw new Error('Server lokal belum siap.')
    const existing = pendingRef.current
    if (existing && existing.username !== username) throw new Error('Masuk dengan akun yang membuat transaksi tertunda.')
    if (existing && sale) throw new Error('Selesaikan transaksi tertunda terlebih dahulu.')
    if (!existing && !sale) throw new Error('Tidak ada transaksi tertunda.')
    const intent = existing ?? { ...sale!, eventId: makeId(), username }
    busyRef.current = true
    seq.current += 1
    setSaving(true)
    setError('')
    setNotice('')
    try {
      window.localStorage.setItem(STORAGE, JSON.stringify(intent))
      pendingRef.current = intent
      setPending(intent)
      const response = await fetch('/api/capacity/entry', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type':'application/json', 'X-Requested-With':'Segodean-POS' },
        body: JSON.stringify({action:'sale', ...intent}),
      })
      const body = await response.json() as { recorded?: boolean; transaction?: Ticket; snapshot?: Snapshot | null; rejected?: boolean; error?: string }
      if (response.status === 401) { window.location.replace('/login'); throw new Error('Sesi berakhir.') }
      if (!response.ok || !body.recorded || !body.transaction || body.snapshot === undefined) {
        if (body.rejected) clearPending()
        throw new Error(body.error || 'Transaksi belum dikonfirmasi.')
      }
      clearPending()
      setSnapshot(body.snapshot)
      setTickets(current => [body.transaction!, ...current.filter(item => item.id !== body.transaction!.id)])
      return {transaction:body.transaction,snapshot:body.snapshot}
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Transaksi belum dikonfirmasi.')
      throw failure
    } finally {
      busyRef.current = false
      setSaving(false)
      void refresh()
    }
  }, [loaded, connected, username, clearPending, refresh])

  const cancel = useCallback(async (transactionId: string): Promise<Ticket> => {
    if (!connected || !loaded || busyRef.current || pendingRef.current) throw new Error('Selesaikan transaksi tertunda atau periksa koneksi lokal.')
    busyRef.current = true
    seq.current += 1
    setSaving(true)
    try {
      const response = await fetch('/api/capacity/entry', {
        method:'POST', credentials:'same-origin',
        headers:{'Content-Type':'application/json','X-Requested-With':'Segodean-POS'},
        body:JSON.stringify({action:'cancel',transactionId}),
      })
      const body = await response.json() as { transaction?: Ticket; error?: string }
      if(response.status===401) window.location.replace('/login')
      if(!response.ok || !body.transaction) throw new Error(body.error || 'Pembatalan belum dikonfirmasi.')
      const ticket = body.transaction
      setTickets(current => current.map(item => item.id===ticket.id ? ticket : item))
      return ticket
    } finally {
      busyRef.current=false
      setSaving(false)
      void refresh()
    }
  }, [connected, loaded, refresh])
  return { tickets, snapshot, connected: connected && loaded, username, cashierName, role, pending, saving, notice, error, submit, cancel, refresh }
}
