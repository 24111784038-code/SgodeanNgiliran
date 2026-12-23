import { getSessionFromRequest } from '@/lib/cashier-auth'
import { readMemoryPhoto, validMemoryId } from '@/lib/memory-store'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export async function GET(request:Request) {
  const id=new URL(request.url).searchParams.get('id')
  const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}
  if(!validMemoryId(id)) return new Response(null,{status:404,headers})
  try {
    const session=await getSessionFromRequest(request)
    const photo=await readMemoryPhoto(id,session?.role==='pengelola'&&!!session.username)
    if(!photo) return new Response(null,{status:404,headers})
    return new Response(new Uint8Array(photo),{headers:{...headers,'Content-Type':'image/webp','Content-Security-Policy':"default-src 'none'; sandbox"}})
  } catch {return new Response(null,{status:503,headers})}
}
