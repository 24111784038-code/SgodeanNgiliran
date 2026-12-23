import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { SESSION_COOKIE_NAME, verifySessionToken } from '@/lib/cashier-auth'
import MemoryModerationScreen from '@/components/MemoryModerationScreen'
export const dynamic='force-dynamic'
export default async function MemoryModerationPage(){
  const store=await cookies()
  const session=await verifySessionToken(store.get(SESSION_COOKIE_NAME)?.value)
  if(!session) redirect('/login')
  if(session.role==='kasir_out') redirect('/kasir-out')
  if(session.role!=='pengelola'||!session.username) redirect('/?page=cashier')
  return <MemoryModerationScreen name={session.name||session.username}/>
}
