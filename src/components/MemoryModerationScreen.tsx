'use client'
import {useState,useEffect} from 'react'
import Link from 'next/link'
type Item={id:string;name:string;city:string;rating:number;quote:string;status:'pending'|'approved'|'rejected';createdAt:string;image:string|null}
const labels={pending:'Menunggu',approved:'Ditampilkan',rejected:'Ditolak'}
export default function MemoryModerationScreen({name}:{name:string}){
  const [items,setItems]=useState<Item[]>([])
  const [tab,setTab]=useState<Item['status']>('pending')
  const [busy,setBusy]=useState(false)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [message,setMessage]=useState('')
  async function refresh(){
    setLoading(true);setError('')
    try{const res=await fetch('/api/kenangan/moderasi',{cache:'no-store'});const data=await res.json();if(!res.ok)throw new Error(data.error);setItems(data.items)}
    catch(e){setError(e instanceof Error?e.message:'Gagal membaca data.')}
    finally{setLoading(false)}
  }
  useEffect(()=>{void refresh()},[])
  async function act(id:string,action:'approve'|'reject'|'delete'){
    if(!window.confirm(action==='approve'?'Tampilkan foto dan ulasan ini secara publik?':action==='reject'?'Tolak kenangan ini? Foto akan dihapus.':'Hapus kenangan ini secara permanen?'))return
    setBusy(true);setError('');setMessage('')
    try{
      const res=await fetch('/api/kenangan/moderasi',{method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'Segodean-POS'},body:JSON.stringify({id,action})})
      const data=await res.json()
      if(!res.ok)throw new Error(data.error||'Moderasi gagal.')
      setMessage('Perubahan disimpan.');await refresh()
    }catch(e){setError(e instanceof Error?e.message:'Moderasi gagal.')}
    finally{setBusy(false)}
  }
  return <main className="min-h-screen bg-[#f7f6f0] px-5 py-10 text-[#303a32]"><div className="mx-auto max-w-6xl">
    <Link href="/?page=cashier" className="text-sm font-bold text-[#526b56]">← Dashboard kasir</Link>
    <div className="my-6 flex flex-wrap items-center justify-between gap-4"><div><h1 className="font-display text-3xl font-bold">Moderasi Kenangan</h1><p className="mt-2 text-sm text-[#526b56]">Pengelola: {name}</p></div><button onClick={()=>void refresh()} disabled={busy||loading} className="rounded-xl bg-[#526b56] px-5 py-3 text-sm font-bold text-white disabled:opacity-50">Perbarui daftar</button></div>
    <div className="flex flex-wrap gap-2">{(Object.keys(labels) as Item['status'][]).map(s=><button key={s} onClick={()=>setTab(s)} className={'rounded-full border border-[#b7c4a8] px-4 py-2 text-sm font-semibold '+(tab===s?'bg-[#526b56] text-white':'bg-white')}>{labels[s]} ({items.filter(i=>i.status===s).length})</button>)}</div>
    {error&&<p role="alert" className="mt-4 rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}
    {message&&<p role="status" className="mt-4 rounded-xl bg-[#e9e5d8] p-4">{message}</p>}
    {loading?<p className="mt-6">Memuat kenangan…</p>:!items.some(i=>i.status===tab)?<p className="mt-6 rounded-xl bg-white p-6">Belum ada kenangan dalam kategori ini.</p>:<div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{items.filter(i=>i.status===tab).map(i=><article key={i.id} className="min-w-0 overflow-hidden rounded-2xl border border-[#b7c4a8] bg-white">
    {i.image&&<img src={i.image} alt={'Foto dari '+i.name} loading="lazy" className="h-52 w-full object-cover"/>}
    <div className="space-y-3 p-5"><div className="flex flex-wrap justify-between gap-2"><h2 className="break-words font-bold">{i.name}</h2><span className="text-amber-700">{'★'.repeat(i.rating)} ({i.rating}/5)</span></div><p className="break-words text-xs text-[#526b56]">{i.city||'Asal tidak diisi'} · {new Date(i.createdAt).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})}</p><p className="whitespace-pre-wrap break-words text-sm">{i.quote}</p><div className="flex flex-wrap gap-2 pt-2">{i.status==='pending'&&<><button disabled={busy} onClick={()=>void act(i.id,'approve')} className="rounded-lg bg-[#526b56] px-3 py-2 text-sm font-bold text-white disabled:opacity-50">Setujui</button><button disabled={busy} onClick={()=>void act(i.id,'reject')} className="rounded-lg border border-amber-600 px-3 py-2 text-sm font-bold text-amber-800 disabled:opacity-50">Tolak</button></>}<button disabled={busy} onClick={()=>void act(i.id,'delete')} className="rounded-lg border border-red-300 px-3 py-2 text-sm font-bold text-red-700 disabled:opacity-50">Hapus</button></div></div>
    </article>)}</div>}
  </div></main>
}
