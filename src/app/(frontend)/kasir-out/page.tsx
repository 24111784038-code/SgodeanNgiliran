import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { SESSION_COOKIE_NAME, verifySessionToken } from '@/lib/cashier-auth'
import CashierOutScreen from '@/components/CashierOutScreen'

export const dynamic = 'force-dynamic'

export default async function CashierOutPage() {
  const cookieStore = await cookies()
  const session = await verifySessionToken(cookieStore.get(SESSION_COOKIE_NAME)?.value)

  if (!session) redirect('/login')
  if (session.role !== 'kasir_out') redirect('/?page=cashier')
  if (!session.username) redirect('/login')

  return <CashierOutScreen cashierName={session.name || session.username} cashierUsername={session.username} />
}
