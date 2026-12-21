// Hak akses kasir; nilai role ditentukan oleh server dari kolom F Akun Pengelola.
export const CASHIER_ROLES = ['pengelola', 'kasir_in', 'kasir_out'] as const
export type CashierRole = (typeof CASHIER_ROLES)[number]

export function isCashierRole(value: unknown): value is CashierRole {
  return typeof value === 'string' && CASHIER_ROLES.some(role => role === value)
}

export function normalizeCashierRole(value: unknown): CashierRole | null {
  if (typeof value !== 'string') return null
  const role = value.trim().toLowerCase()
  return isCashierRole(role) ? role : null
}

export function canSellTickets(role: CashierRole): boolean {
  return role === 'pengelola' || role === 'kasir_in'
}

export function canRecordExit(role: CashierRole): boolean {
  return role === 'kasir_out'
}
