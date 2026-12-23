import * as local from './rate-limit-local'
import { useCloudStorage, withCloudDb } from './cloud-db'
export const getClientIp=local.getClientIp

export async function checkRateLimit(key:string,limit:number,windowMs:number) {
  if (!useCloudStorage()) return local.checkRateLimit(key,limit,windowMs)
  return withCloudDb(81004,async db=>{
    const now=Date.now()
    await db.prepare('DELETE FROM rate_limits WHERE resetAt<=?').run(now)
    const row=await db.prepare('SELECT count,resetAt FROM rate_limits WHERE key=?').get(key) as {count:number;resetAt:number}|undefined
    if (!row) {
      await db.prepare('INSERT INTO rate_limits(key,count,resetAt) VALUES(?,?,?)').run(key,1,now+windowMs)
      return {allowed:true,remaining:Math.max(0,limit-1),retryAfterSeconds:Math.ceil(windowMs/1000)}
    }
    const retryAfterSeconds=Math.max(1,Math.ceil((row.resetAt-now)/1000))
    if(row.count>=limit) return {allowed:false,remaining:0,retryAfterSeconds}
    await db.prepare('UPDATE rate_limits SET count=count+1 WHERE key=?').run(key)
    return {allowed:true,remaining:Math.max(0,limit-row.count-1),retryAfterSeconds}
  })
}
export async function peekRateLimit(key:string,limit:number) {
  if (!useCloudStorage()) return local.peekRateLimit(key,limit)
  return withCloudDb(81004,async db=>{
    const now=Date.now()
    const row=await db.prepare('SELECT count,resetAt FROM rate_limits WHERE key=? AND resetAt>?').get(key,now) as {count:number;resetAt:number}|undefined
    return row && row.count>=limit
      ? {allowed:false,retryAfterSeconds:Math.max(1,Math.ceil((row.resetAt-now)/1000))}
      : {allowed:true,retryAfterSeconds:0}
  })
}
export async function recordRateLimitFailure(key:string,limit:number,windowMs:number) {
  return checkRateLimit(key,limit,windowMs)
}
export async function resetRateLimit(key:string) {
  if (!useCloudStorage()) return local.resetRateLimit(key)
  await withCloudDb(81004,async db=> { await db.prepare('DELETE FROM rate_limits WHERE key=?').run(key) })
}
