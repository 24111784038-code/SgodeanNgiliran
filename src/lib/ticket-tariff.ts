// Shared calendar for the public site, POS and Google Sheets backend.
// Sources: Kemenko PMK SKB holiday lists 2026 and 2027; Bank Indonesia 2026 calendar.
// Confirm local additional holidays / cuti bersama with Sgodean management.
// Update the calendar before adding a new year. No live calendar API is needed.
export const REGULAR_PRICE = 5000
export const HOLIDAY_PRICE = 7000
export const TARIFF_EFFECTIVE_AT = 1797769320000
// Policy assumption: cuti bersama uses the holiday tariff. Set false if management decides otherwise.
const INCLUDE_CUTI_BERSAMA = true

const NATIONAL_HOLIDAYS = new Set([
  '2026-01-01','2026-01-16','2026-02-17','2026-03-19','2026-03-21','2026-03-22',
  '2026-04-03','2026-04-05','2026-05-01','2026-05-14','2026-05-27','2026-05-31',
  '2026-06-01','2026-06-16','2026-08-17','2026-08-25','2026-12-25',
  '2027-01-01','2027-01-05','2027-02-06','2027-03-08','2027-03-10','2027-03-11',
  '2027-03-26','2027-03-28','2027-05-01','2027-05-06','2027-05-17','2027-05-20',
  '2027-06-01','2027-06-06','2027-08-15','2027-08-17','2027-12-25','2027-12-26',
])
const CUTI_BERSAMA = new Set([
  '2026-02-16','2026-03-18','2026-03-20','2026-03-23','2026-03-24',
  '2026-05-15','2026-05-28','2026-12-24',
  '2027-02-05','2027-03-09','2027-03-12','2027-03-15',
  '2027-03-25','2027-05-18','2027-05-19','2027-12-24',
])
// Optional additional dates explicitly approved by the manager (YYYY-MM-DD).
const LOCAL_HOLIDAYS = new Set<string>([])
const CALENDAR_YEARS = new Set(['2026', '2027'])
const DAY_MS = 86400000
const FRIDAY_PAHING_ANCHOR = Date.UTC(2026, 11, 11)

export function getTariffDateKey(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === type)?.value
  return `${part('year')}-${part('month')}-${part('day')}`
}

export function getSgodeanTariff(dateKey: string): { price: number | null; label: string } {
  const day = new Date(`${dateKey}T00:00:00Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !Number.isFinite(day.getTime()) ||
      day.toISOString().slice(0, 10) !== dateKey) {
    return { price: null, label: 'Tanggal tidak valid' }
  }
  const diff = Math.round((day.getTime() - FRIDAY_PAHING_ANCHOR) / DAY_MS)
  // Friday and Pahing coincide every 35 days, with the verified anchor above.
  if (diff % 35 === 0) return { price: null, label: 'Tutup Jumat Pahing' }
  if (!CALENDAR_YEARS.has(dateKey.slice(0, 4))) {
    return { price: null, label: 'Kalender tarif perlu diperbarui' }
  }
  const holiday = NATIONAL_HOLIDAYS.has(dateKey) || LOCAL_HOLIDAYS.has(dateKey) ||
    (INCLUDE_CUTI_BERSAMA && CUTI_BERSAMA.has(dateKey))
  if (holiday) return { price: HOLIDAY_PRICE, label: 'Hari libur' }
  if (day.getUTCDay() === 0 || day.getUTCDay() === 6) {
    return { price: HOLIDAY_PRICE, label: 'Akhir pekan' }
  }
  return { price: REGULAR_PRICE, label: 'Hari biasa' }
}
