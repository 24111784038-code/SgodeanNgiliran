import sharp from 'sharp'
import { validateCsrfRequest } from '@/lib/cashier-auth'
import { checkRateLimit, getClientIp } from '@/lib/rate-limit'
import { addMemory, MemoryError, publicMemories } from '@/lib/memory-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const headers = {'Cache-Control':'no-store'}
const MAX_PHOTO = 4*1024*1024
const MAX_BODY = MAX_PHOTO+65536
let activeUploads = 0
function fail(error:string,status:number) { return Response.json({error},{status,headers}) }
async function boundedForm(request:Request) {
  const type = request.headers.get('content-type') || ''
  if (!type.startsWith('multipart/form-data;')) throw new MemoryError(400,'Format unggahan tidak valid.')
  if (Number(request.headers.get('content-length')) > MAX_BODY) throw new MemoryError(413,'Foto maksimal 4 MB.')
  const reader=request.body?.getReader()
  if (!reader) throw new MemoryError(400,'Unggahan kosong.')
  const chunks:Uint8Array[]=[]
  let size=0
  for (;;) {
    const {done,value}=await reader.read()
    if (done) break
    size+=value.byteLength
    if (size>MAX_BODY) { await reader.cancel(); throw new MemoryError(413,'Foto maksimal 4 MB.') }
    chunks.push(value)
  }
  try { return await new Response(new Uint8Array(Buffer.concat(chunks)),{headers:{'Content-Type':type}}).formData() }
  catch { throw new MemoryError(400,'Format unggahan tidak valid.') }
}
export async function GET() {
  try { return Response.json(await publicMemories(),{headers}) }
  catch { return fail('Galeri belum dapat dibaca.',503) }
}
export async function POST(request:Request) {
  const csrf=validateCsrfRequest(request)
  if (!csrf.ok) return fail(csrf.error,403)
  const limit=await checkRateLimit('kenangan:'+getClientIp(request),5,10*60*1000)
  if (!limit.allowed) return fail('Terlalu banyak unggahan. Coba lagi nanti.',429)
  if (activeUploads>=2) return fail('Unggahan sedang sibuk. Coba sebentar lagi.',429)
  activeUploads++
  try {
    const form=await boundedForm(request)
    const field=(key:string)=>{const v=form.get(key);return typeof v==='string'?v.trim():''}
    const name=field('name'),city=field('city'),quote=field('quote'),rating=Number(field('rating'))
    const file=form.get('photo')
    if (name.length<2||name.length>60||city.length>60||quote.length<10||quote.length>500||!Number.isInteger(rating)||rating<1||rating>5||field('consent')!=='yes')
      return fail('Lengkapi nama, rating, ulasan (10–500 karakter), dan persetujuan.',400)
    if (!file||typeof file==='string'||!file.size||file.size>MAX_PHOTO) return fail('Pilih foto JPG, PNG, atau WebP maksimal 4 MB.',400)
    let photo:Buffer
    try {
      const input=Buffer.from(await file.arrayBuffer())
      const image=sharp(input,{limitInputPixels:20_000_000,failOn:'error'})
      const meta=await image.metadata()
      if (!meta.format||!['jpeg','png','webp'].includes(meta.format)||(meta.pages??1)>1) throw new Error('format')
      photo=await image.rotate().resize({width:1600,height:1600,fit:'inside',withoutEnlargement:true}).webp({quality:78}).toBuffer()
      if (photo.length>1_500_000) throw new Error('size')
    } catch { return fail('Foto tidak valid, terlalu besar, atau format tidak didukung. Gunakan JPG, PNG atau WebP biasa.',400) }
    const id=await addMemory({name,city,quote,rating,photo})
    return Response.json({ok:true,id,message:'Kenangan terkirim. Menunggu persetujuan pengelola.'},{status:201,headers})
  } catch(e) {
    if(e instanceof MemoryError) return fail(e.message,e.status)
    return fail('Kenangan belum dapat disimpan. Silakan coba kembali.',503)
  } finally { activeUploads-- }
}
