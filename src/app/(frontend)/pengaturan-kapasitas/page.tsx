import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { SESSION_COOKIE_NAME, verifySessionToken } from '@/lib/cashier-auth'
import CapacityAdminScreen from '@/components/CapacityAdminScreen'

export const dynamic = 'force-dynamic'

export default async function CapacityAdminPage() {
  const cookieStore = await cookies()
  const session = await verifySessionToken(cookieStore.get(SESSION_COOKIE_NAME)?.value)
  if (!session) redirect('/login')
  if (session.role === 'kasir_out') redirect('/kasir-out')
  if (session.role !== 'pengelola' || !session.username) redirect('/?page=cashier')
  return <CapacityAdminScreen username={session.username} name={session.name || session.username} />
}
