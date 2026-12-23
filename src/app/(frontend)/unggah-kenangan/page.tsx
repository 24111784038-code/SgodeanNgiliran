'use client'
import {useState,useEffect} from 'react'
import Link from 'next/link'
const field='w-full rounded-xl border border-[#b7c4a8] bg-white px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#879b83]'
export default function UploadMemoryPage(){
  const [file,setFile]=useState<File|null>(null)
  const [preview,setPreview]=useState('')
  const [rating,setRating]=useState(0)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [sent,setSent]=useState(false)
  useEffect(()=>{if(!file){setPreview('');return}const url=URL.createObjectURL(file);setPreview(url);return()=>URL.revokeObjectURL(url)},[file])
  async function submit(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault()
    setError('')
    if(!file||file.size>4*1024*1024||!rating){setError('Pilih foto maksimal 4 MB dan rating.');return}
    const body=new FormData(e.currentTarget)
    body.set('photo',file);body.set('rating',String(rating))
    setBusy(true)
    try{
      const res=await fetch('/api/kenangan',{method:'POST',headers:{'X-Requested-With':'Segodean-POS'},body})
      const data=await res.json()
      if(!res.ok||!data.ok){setError(data.error||'Unggahan gagal.');return}
      setSent(true);setFile(null)
    }catch{setError('Server tidak terhubung. Coba lagi setelah tersambung.')}
    finally{setBusy(false)}
  }
  return <main className="min-h-screen bg-[#f7f6f0] px-5 py-10 text-[#303a32]">
    <div className="mx-auto max-w-2xl">
      <Link href="/?page=gallery" className="text-sm font-bold text-[#526b56]">← Kembali ke ulasan pengunjung</Link>
      <h1 className="mt-7 font-display text-4xl font-bold">Bagikan Kenangan Sgodean</h1>
      <p className="mt-3 text-sm leading-6 text-[#526b56]">Ceritakan pengalamanmu dan unggah satu foto. Kenangan akan tampil setelah disetujui pengelola.</p>
      {sent?<div className="mt-8 rounded-2xl border border-[#b7c4a8] bg-white p-7" role="status"><h2 className="text-2xl font-bold">Kenangan berhasil dikirim!</h2><p className="mt-3">Menunggu persetujuan pengelola.</p><Link href="/?page=gallery" className="mt-5 inline-block rounded-xl bg-[#526b56] px-5 py-3 font-bold text-white">Kembali ke galeri</Link></div>:
      <form onSubmit={submit} className="mt-8 space-y-6 rounded-2xl border border-[#b7c4a8] bg-white p-5 shadow-sm sm:p-8">
        <label className="block space-y-2 text-sm font-semibold">Nama atau nama panggilan<input required minLength={2} maxLength={60} name="name" className={field}/></label>
        <label className="block space-y-2 text-sm font-semibold">Asal kota (opsional)<input maxLength={60} name="city" className={field}/></label>
        <fieldset><legend className="text-sm font-semibold">Rating kunjungan</legend><div className="mt-2 flex flex-wrap gap-2">{[1,2,3,4,5].map(n=><button type="button" key={n} aria-label={n+' bintang'} aria-pressed={rating===n} onClick={()=>setRating(n)} className={'rounded-lg border px-3 py-2 text-2xl '+(n<=rating?'border-amber-400 bg-amber-50 text-amber-600':'border-[#b7c4a8] text-[#879b83]')}>★</button>)}</div><p className="mt-2 text-xs">{rating?rating+' dari 5 bintang':'Belum dipilih'}</p></fieldset>
        <label className="block space-y-2 text-sm font-semibold">Ulasan (10–500 karakter)<textarea required name="quote" minLength={10} maxLength={500} rows={4} className={field}/></label>
        <label className="block space-y-2 text-sm font-semibold">Foto kenangan (JPG, PNG, WebP; maksimal 4 MB)<input required type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setFile(e.target.files?.[0]||null)} className={field}/></label>
        {preview&&<img src={preview} alt="Pratinjau foto kenangan" className="max-h-72 w-full rounded-xl object-contain bg-[#e9e5d8]"/>}
        <label className="flex items-start gap-3 text-sm leading-6"><input required type="checkbox" name="consent" value="yes" className="mt-1"/><span>Saya berhak membagikan foto ini, telah mendapatkan izin orang yang terlihat, dan setuju nama, asal kota, foto, serta ulasan ditampilkan secara publik setelah moderasi.</span></label>
        {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <button disabled={busy} className="w-full rounded-xl bg-[#526b56] px-5 py-4 font-bold text-white disabled:opacity-50">{busy?'Mengirim kenangan…':'Kirim Kenangan'}</button>
      </form>}
    </div>
  </main>
}
