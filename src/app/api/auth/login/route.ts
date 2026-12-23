import { buildSessionCookieHeader, createSessionToken, validateCsrfRequest, verifyPasswordScrypt } from '@/lib/cashier-auth'
import { classifyGoogleSheetsError, getGoogleSheetsClient } from '@/lib/google-sheets'
import { findSheetUserForLogin } from '@/lib/google-sheets-users'
import { normalizeCashierRole, type CashierRole } from '@/lib/cashier-role'
import { authenticateOffline, reconcileOnlineCashier, rememberOnlineCashier, type OfflineRef } from '@/lib/offline-cashier-auth'
import { getClientIp, peekRateLimit, recordRateLimitFailure, resetRateLimit } from '@/lib/rate-limit'

export const runtime='nodejs'
export const dynamic='force-dynamic'
const headers={'Cache-Control':'no-store'}
const LIMIT=5,WINDOW=15*60*1000
type User={id:string;name:string;username:string;email:string;role:CashierRole}
const result=(data:unknown,status=200)=>Response.json(data,{status,headers})
const locked=(seconds:number)=>Response.json({error:'Terlalu banyak percobaan. Coba lagi dalam '+seconds+' detik.'},{status:429,headers:{...headers,'Retry-After':String(seconds)}})

function transportUnavailable(error: unknown): boolean {
  // Never use cached credentials after any definite HTTP error, including 401/403/404/429.
  const chain: {code?:unknown;message?:unknown;name?:unknown;response?:unknown;status?:unknown;statusCode?:unknown;cause?:unknown;error?:unknown}[]=[]
  let cursor:unknown=error
  for(let i=0;i<5 && cursor && typeof cursor==='object';i++){
    const item=cursor as typeof chain[number]
    if(item.response || typeof item.status==='number' || typeof item.statusCode==='number')return false
    chain.push(item);cursor=item.cause ?? item.error
  }
  if(chain.some(item=>/CERT_|CERTIFICATE|TLS_|SSL_|UNABLE_TO_VERIFY|SELF_SIGNED/i.test(String(item.code??'')+' '+String(item.message??'')))) return false
  const allowed=/\b(ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ESOCKETTIMEDOUT|ECONNREFUSED|ECONNRESET|ENETUNREACH|EHOSTUNREACH|UND_ERR_CONNECT_TIMEOUT|UND_ERR_HEADERS_TIMEOUT|UND_ERR_SOCKET)\b/i
  return chain.some(item=>allowed.test(String(item.code??'')+' '+String(item.message??'')) ||
    /^fetch failed$/i.test(String(item.message??'')) ||
    (item.name==='AbortError' && /timeout|timed out/i.test(String(item.message??''))))
}

function sessionResponse(request:Request,user:User,offline?:{ref:OfflineRef;validUntil:number}){
  const session=createSessionToken({username:user.username,name:user.name,role:user.role,
    ...(offline?{offlineRef:offline.ref,validUntil:offline.validUntil}:{})})
  return Response.json({authenticated:true,mode:offline?'offline':'online',
    user:{id:user.id,name:user.name,username:user.username,email:user.email,role:user.role},
    expiresAt:session.payload.exp*1000},{headers:{...headers,
      'Set-Cookie':buildSessionCookieHeader(request,session.token,session.maxAgeSeconds)}})
}

export async function POST(request:Request){
  const csrf=validateCsrfRequest(request)
  if(!csrf.ok)return result({error:csrf.error},403)
  const key='auth-login:'+getClientIp(request)
  const limit=await peekRateLimit(key,LIMIT)
  if(!limit.allowed)return locked(limit.retryAfterSeconds)

  const body=await request.json().catch(()=>null)
  const data=(body && typeof body==='object'?body:{}) as Record<string,unknown>
  const identifier=typeof data.identifier==='string'?data.identifier.trim().toLowerCase():''
  const password=typeof data.password==='string'?data.password:''
  if(!identifier || identifier.length>254 || !password || password.length>128)return result({error:'Username/email dan password wajib diisi dengan benar.'},400)
  async function failed(){
    const attempt=await recordRateLimitFailure(key,LIMIT,WINDOW)
    return attempt.allowed?result({error:'Username/email atau password tidak sesuai.'},401):locked(attempt.retryAfterSeconds)
  }

  const client=getGoogleSheetsClient()
  if(!client.ok)return result({error:client.error},client.status)
  let record:Awaited<ReturnType<typeof findSheetUserForLogin>>
  try {
    record=await findSheetUserForLogin(client.auth,client.spreadsheetId,identifier)
  } catch(error){
    // No fallback on bad configuration, permissions, missing sheet, quota, or rejected credentials.
    if(!transportUnavailable(error)){
      const classified=classifyGoogleSheetsError(error)
      return result({error:classified.error},classified.status)
    }
    try{
      const cached=await authenticateOffline(identifier,password,verifyPasswordScrypt)
      if(cached.status==='locked')return locked(cached.retryAfter)
      if(cached.status==='bad-password')return failed()
      if(cached.status!=='ok')return result({error:'Internet tidak tersedia dan akun belum diverifikasi online dalam 24 jam terakhir.'},503)
      const response=sessionResponse(request,cached.user,{ref:cached.ref,validUntil:cached.validUntil})
      await resetRateLimit(key)
      return response
    }catch{return result({error:'Login offline belum tersedia. Hubungkan internet dan coba lagi.'},503)}
  }
  // An authoritative online lookup always wins. Do not use the cache here.
  const role=record?normalizeCashierRole(record.role):null
  const profile=record&&role?{id:record.id,name:record.name,username:record.username,email:record.email,role,passwordHash:record.passwordHash}:null
  try{
    await reconcileOnlineCashier(identifier,profile,record??undefined)
  }catch{
    // Do not silently leave an outdated cache usable when online validation cannot reconcile it.
    return result({error:'Penyimpanan autentikasi lokal belum siap. Hubungi pengelola.'},503)
  }
  if(!record || !verifyPasswordScrypt(password,record.passwordHash))return failed()
  if(!profile)return result({error:'Hak akses akun belum valid. Hubungi pengelola.'},403)
  try{
    const response=sessionResponse(request,profile)
    await rememberOnlineCashier(profile)
    await resetRateLimit(key)
    return response
  }catch{return result({error:'Login belum dapat disimpan. Periksa konfigurasi autentikasi server.'},503)}
}
