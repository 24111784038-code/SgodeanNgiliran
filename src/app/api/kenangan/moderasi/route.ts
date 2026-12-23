import { getSessionFromRequest,validateCsrfRequest } from '@/lib/cashier-auth'
import { moderationMemories,moderateMemory,MemoryError,validMemoryId } from '@/lib/memory-store'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const headers={'Cache-Control':'no-store'}
function fail(error:string,status:number){return Response.json({error},{status,headers})}
async function manager(request:Request) {
  const session=await getSessionFromRequest(request)
  return session?.role==='pengelola'&&session.username?session.username:null
}
export async function GET(request:Request){
  if(!(await manager(request))) return fail('Hanya pengelola terdaftar yang dapat membuka moderasi.',403)
  try{return Response.json({items:await moderationMemories()},{headers})}
  catch{return fail('Database kenangan belum dapat dibaca.',503)}
}
export async function POST(request:Request){
  const actor=await manager(request)
  if(!actor) return fail('Hanya pengelola terdaftar yang dapat memoderasi.',403)
  const csrf=validateCsrfRequest(request)
  if(!csrf.ok) return fail(csrf.error,403)
  try{
    const data=await request.json().catch(()=>null)
    if(!data||!validMemoryId(data.id)||!['approve','reject','delete'].includes(data.action))return fail('Permintaan tidak valid.',400)
    await moderateMemory(data.id,data.action,actor)
    return Response.json({ok:true},{headers})
  }catch(e){return e instanceof MemoryError?fail(e.message,e.status):fail('Moderasi belum dapat disimpan.',503)}
}
