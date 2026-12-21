import { JWT } from 'google-auth-library'
import { getSgodeanTariff, TARIFF_EFFECTIVE_AT } from './ticket-tariff'

if (typeof window !== 'undefined') {
  throw new Error('src/lib/google-sheets.ts hanya boleh dijalankan di server.')
}

export const MAIN_SHEET_NAME = 'Semua Transaksi'

export const SHEET_HEADERS = [
  'ID Transaksi',
  'Tanggal Transaksi',
  'Waktu Transaksi',
  'ID Tiket',
  'Kategori Transaksi',
  'Harga Satuan',
  'Jumlah',
  'Total Pembayaran',
  'Metode Pembayaran',
  'Status Pembayaran',
  'Status Sinkronisasi',
] as const

export const TICKET_RULES = {
  'TKT-001': { category: 'Dewasa', unitPrice: 15000 },
  'TKT-002': { category: 'Anak-anak', unitPrice: 10000 },
} as const

export type SheetTransactionInput = {
  id: string
  timestamp: string
  ticketId: keyof typeof TICKET_RULES
  category: 'Dewasa' | 'Anak-anak'
  unitPrice: number
  quantity: number
  payment: 'Tunai' | 'QRIS'
  total: number
  status: 'Valid' | 'Canceled'
}

export type GoogleSheetsErrorReason =
  | 'CONFIG_MISSING'
  | 'PRIVATE_KEY_FORMAT'
  | 'SERVICE_ACCOUNT_CREDENTIALS'
  | 'SPREADSHEET_PERMISSION'
  | 'SPREADSHEET_NOT_FOUND'
  | 'QUOTA_EXCEEDED'
  | 'NETWORK_UNREACHABLE'
  | 'SHEET_TAB_NOT_FOUND'
  | 'GOOGLE_API_ERROR'

export type GoogleSheetsConfigResult =
  | {
      ok: true
      auth: JWT
      spreadsheetId: string
      projectId?: string
    }
  | {
      ok: false
      status: number
      reason: GoogleSheetsErrorReason
      error: string
    }

const JAKARTA_TIMEZONE = 'Asia/Jakarta'

function sanitizeErrorMessage(raw: string): string {
  return raw
    .replace(/-----BEGIN [A-Z ]+-----[\s\S]*?-----END [A-Z ]+-----/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
}

export function normalizePrivateKey(value: string): string {
  const trimmed = value.trim()
  let decoded = trimmed
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      decoded = JSON.parse(trimmed) as string
    } catch {
      decoded = trimmed
    }
  }

  const withLineBreaks = decoded.replace(/\\n/g, '\n')
  const beginMarker = '-----BEGIN PRIVATE KEY-----'
  const endMarker = '-----END PRIVATE KEY-----'
  const beginIndex = withLineBreaks.indexOf(beginMarker)
  const endIndex = withLineBreaks.indexOf(endMarker)
  if (beginIndex < 0 || endIndex <= beginIndex) return withLineBreaks

  const body = withLineBreaks.slice(beginIndex + beginMarker.length, endIndex).replace(/\s/g, '')
  if (!body || !/^[A-Za-z0-9+/=]+$/.test(body)) return withLineBreaks

  const wrappedBody = body.match(/.{1,64}/g)?.join('\n') ?? body
  return `${beginMarker}\n${wrappedBody}\n${endMarker}`
}

export function getJakartaDateKey(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: JAKARTA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

export function getJakartaTimeLabel(date: Date = new Date()): string {
  const formatted = new Intl.DateTimeFormat('en-GB', {
    timeZone: JAKARTA_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date)
  return `${formatted} WIB`
}

/**
 * Parses a transaction timestamp and returns the date (`YYYY-MM-DD`) and
 * time (`HH:mm:ss WIB`) strictly in the `Asia/Jakarta` timezone.
 */
export function parseTransactionJakartaDateTime(timestamp: string): {
  dateKey: string
  timeLabel: string
} {
  const trimmed = timestamp.trim()
  const wibMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\s*WIB)?$/i)

  const parsed = wibMatch
    ? new Date(`${wibMatch[1]}T${wibMatch[2]}+07:00`)
    : new Date(trimmed)

  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Format waktu transaksi tidak valid: ${trimmed}`)
  }

  return {
    dateKey: getJakartaDateKey(parsed),
    timeLabel: getJakartaTimeLabel(parsed),
  }
}

export function isValidTransaction(value: unknown): value is SheetTransactionInput {
  if (!value || typeof value !== 'object') return false

  const item = value as Record<string, unknown>
  if (item.ticketId !== 'TKT-001' && item.ticketId !== 'TKT-002') return false

  const rule = TICKET_RULES[item.ticketId]
  if (
    typeof item.id !== 'string' ||
    !/^TRX-\d{8}-\d{3,}$/.test(item.id) ||
    typeof item.timestamp !== 'string' ||
    item.timestamp.length > 40
  ) {
    return false
  }

  let expectedPrice: number | null
  try {
    const { dateKey, timeLabel } = parseTransactionJakartaDateTime(item.timestamp)
    const timestampMs = Date.parse(`${dateKey}T${timeLabel.replace(' WIB', '')}+07:00`)
    if (!Number.isFinite(timestampMs)) return false
    // Keep the recorded tariff for transactions made before the pricing migration.
    expectedPrice = timestampMs < TARIFF_EFFECTIVE_AT
      ? rule.unitPrice
      : getSgodeanTariff(dateKey).price
  } catch {
    return false
  }

  return (
    expectedPrice !== null &&
    item.category === rule.category &&
    item.unitPrice === expectedPrice &&
    typeof item.quantity === 'number' &&
    Number.isInteger(item.quantity) &&
    item.quantity >= 1 &&
    item.quantity <= 800 &&
    (item.payment === 'Tunai' || item.payment === 'QRIS') &&
    item.total === expectedPrice * item.quantity &&
    (item.status === 'Valid' || item.status === 'Canceled')
  )
}

export function quoteSheetTitle(title: string): string {
  return `'${title.replace(/'/g, "''")}'`
}

export function toSheetRow(transaction: SheetTransactionInput): (string | number)[] {
  const { dateKey, timeLabel } = parseTransactionJakartaDateTime(transaction.timestamp)
  return [
    transaction.id,
    dateKey,
    timeLabel,
    transaction.ticketId,
    transaction.category,
    transaction.unitPrice,
    transaction.quantity,
    transaction.total,
    transaction.payment,
    transaction.status,
    'Berhasil disinkronkan',
  ]
}

export function classifyGoogleSheetsError(error: unknown): {
  reason: GoogleSheetsErrorReason
  status: number
  error: string
} {
  const err = error as {
    code?: string
    message?: string
    cause?: { code?: string; message?: string }
    response?: {
      status?: number
      data?: { error?: { message?: string; status?: string } }
    }
  }

  const code = err.code ?? err.cause?.code ?? ''
  const rawMessage = `${err.message ?? ''} ${err.cause?.message ?? ''} ${err.response?.data?.error?.message ?? ''}`
  const httpStatus = err.response?.status

  if (
    /ENOTFOUND|ETIMEDOUT|ECONNREFUSED|ECONNRESET|EAI_AGAIN|fetch failed|network/i.test(
      `${code} ${rawMessage}`,
    )
  ) {
    return {
      reason: 'NETWORK_UNREACHABLE',
      status: 503,
      error:
        'Tidak dapat terhubung ke server Google Sheets. Periksa koneksi internet Anda lalu coba ulang.',
    }
  }

  if (/decoder|pem|private key|secret or public key/i.test(rawMessage)) {
    console.error('[google-sheets] Private key format error')
    return {
      reason: 'PRIVATE_KEY_FORMAT',
      status: 503,
      error: 'Konfigurasi kunci autentikasi Google Sheets pada server tidak valid.',
    }
  }

  if (/invalid_grant|invalid jwt|signature/i.test(rawMessage)) {
    console.error('[google-sheets] Service account credential rejection')
    return {
      reason: 'SERVICE_ACCOUNT_CREDENTIALS',
      status: 502,
      error: 'Autentikasi layanan Google Sheets gagal. Hubungi administrator sistem.',
    }
  }

  if (httpStatus === 429 || /quota|rateLimitExceeded|userRateLimitExceeded/i.test(rawMessage)) {
    return {
      reason: 'QUOTA_EXCEEDED',
      status: 503,
      error:
        'Kuota permintaan Google Sheets API terlampaui sementara. Silakan coba sinkronisasi ulang beberapa saat lagi.',
    }
  }

  if (httpStatus === 403 || /permission|forbidden|insufficient/i.test(rawMessage)) {
    return {
      reason: 'SPREADSHEET_PERMISSION',
      status: 502,
      error:
        'Akses ditolak oleh Google Sheets. Pastikan akun layanan memiliki izin Editor pada spreadsheet tujuan.',
    }
  }

  if (/unable to parse range|range.*not found/i.test(rawMessage)) {
    return {
      reason: 'SHEET_TAB_NOT_FOUND',
      status: 502,
      error: 'Tab spreadsheet tidak ditemukan atau rentang sel tidak valid.',
    }
  }

  if (httpStatus === 404 || /not found/i.test(rawMessage)) {
    return {
      reason: 'SPREADSHEET_NOT_FOUND',
      status: 502,
      error: 'Spreadsheet tujuan tidak ditemukan oleh server.',
    }
  }

  console.error('[google-sheets] API error', {
    status: httpStatus ?? 'unknown',
    code: code || undefined,
    message: sanitizeErrorMessage(rawMessage).trim().slice(0, 300),
  })

  return {
    reason: 'GOOGLE_API_ERROR',
    status: 502,
    error: 'Gagal berkomunikasi dengan Google Sheets API. Silakan coba sinkronisasi ulang.',
  }
}

export function getGoogleSheetsClient(): GoogleSheetsConfigResult {
  let email = process.env.GOOGLE_CLIENT_EMAIL ?? process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL
  let projectId = process.env.GOOGLE_PROJECT_ID
  const privateKeyValue = process.env.GOOGLE_PRIVATE_KEY
  const privateKeyBase64 = process.env.GOOGLE_PRIVATE_KEY_BASE64
  const serviceAccountBase64 = process.env.GOOGLE_SERVICE_ACCOUNT_JSON_BASE64

  let privateKey = privateKeyBase64
    ? normalizePrivateKey(Buffer.from(privateKeyBase64.trim(), 'base64').toString('utf8'))
    : privateKeyValue
      ? normalizePrivateKey(privateKeyValue)
      : undefined

  if (serviceAccountBase64) {
    try {
      const decodedCredentials = Buffer.from(serviceAccountBase64.trim(), 'base64')
        .toString('utf8')
        .replace(/^\uFEFF/, '')
        .trim()
      if (!decodedCredentials.startsWith('{')) {
        console.error('[google-sheets] Invalid base64 service account payload')
        return {
          ok: false,
          status: 503,
          reason: 'SERVICE_ACCOUNT_CREDENTIALS',
          error: 'Konfigurasi integrasi Google Sheets di server tidak valid.',
        }
      }
      const credentials = JSON.parse(decodedCredentials) as {
        client_email?: string
        private_key?: string
        project_id?: string
      }
      email = email ?? credentials.client_email
      projectId = projectId ?? credentials.project_id
      privateKey =
        privateKey ??
        (credentials.private_key ? normalizePrivateKey(credentials.private_key) : undefined)
    } catch {
      console.error('[google-sheets] Failed to parse service account credentials')
      return {
        ok: false,
        status: 503,
        reason: 'SERVICE_ACCOUNT_CREDENTIALS',
        error: 'Konfigurasi integrasi Google Sheets di server tidak valid.',
      }
    }
  }

  const spreadsheetId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim()

  const missing = [
    !email && 'GOOGLE_CLIENT_EMAIL',
    !privateKey && 'GOOGLE_PRIVATE_KEY',
    !projectId && !serviceAccountBase64 && 'GOOGLE_PROJECT_ID',
    !spreadsheetId && 'GOOGLE_SHEETS_SPREADSHEET_ID',
  ].filter((name): name is string => Boolean(name))

  if (missing.length > 0 || !email || !privateKey || !spreadsheetId) {
    console.error('[google-sheets] Missing server env vars:', missing.join(', '))
    return {
      ok: false,
      status: 503,
      reason: 'CONFIG_MISSING',
      error: 'Konfigurasi integrasi Google Sheets di server belum lengkap.',
    }
  }

  if (
    privateKey.includes('YOUR_PRIVATE_KEY_HERE') ||
    !privateKey.includes('-----BEGIN PRIVATE KEY-----') ||
    !privateKey.includes('-----END PRIVATE KEY-----')
  ) {
    console.error('[google-sheets] Placeholder or malformed PEM private key')
    return {
      ok: false,
      status: 503,
      reason: 'PRIVATE_KEY_FORMAT',
      error: 'Konfigurasi kunci autentikasi Google Sheets di server belum valid.',
    }
  }

  return {
    ok: true,
    auth: new JWT({
      email,
      key: privateKey,
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    }),
    spreadsheetId,
    projectId,
  }
}

type SpreadsheetMetadataResponse = {
  properties?: { title?: string }
  sheets?: { properties?: { sheetId?: number; title?: string } }[]
}

type BatchGetResponse = {
  valueRanges?: { range?: string; values?: string[][] }[]
}

async function fetchSpreadsheetTabTitles(auth: JWT, baseUrl: string): Promise<{
  spreadsheetTitle?: string
  titles: Set<string>
}> {
  const response = await auth.request<SpreadsheetMetadataResponse>({
    url: `${baseUrl}?fields=properties.title,sheets.properties(sheetId,title)`,
  })
  const titles = new Set(
    (response.data.sheets ?? [])
      .map((sheet) => sheet.properties?.title)
      .filter((title): title is string => Boolean(title)),
  )
  return {
    spreadsheetTitle: response.data.properties?.title,
    titles,
  }
}

export async function ensureTabsExist(
  auth: JWT,
  baseUrl: string,
  requiredTabs: string[],
): Promise<{ createdTabs: string[] }> {
  const { titles: existingTabs } = await fetchSpreadsheetTabTitles(auth, baseUrl)
  const missingTabs = requiredTabs.filter((title) => !existingTabs.has(title))
  if (missingTabs.length === 0) {
    return { createdTabs: [] }
  }

  try {
    await auth.request({
      url: `${baseUrl}:batchUpdate`,
      method: 'POST',
      data: {
        requests: missingTabs.map((title) => ({
          addSheet: {
            properties: { title },
          },
        })),
      },
    })
    return { createdTabs: missingTabs }
  } catch (error) {
    const message = (error as { message?: string; response?: { data?: { error?: { message?: string } } } })
      ?.response?.data?.error?.message ?? (error as { message?: string })?.message ?? ''
    // Handle concurrent creation race safely by re-checking existing tabs once
    if (/already exists/i.test(message)) {
      const refreshed = await fetchSpreadsheetTabTitles(auth, baseUrl)
      const stillMissing = requiredTabs.filter((title) => !refreshed.titles.has(title))
      if (stillMissing.length === 0) {
        return { createdTabs: [] }
      }
      await auth.request({
        url: `${baseUrl}:batchUpdate`,
        method: 'POST',
        data: {
          requests: stillMissing.map((title) => ({
            addSheet: { properties: { title } },
          })),
        },
      })
      return { createdTabs: stillMissing }
    }
    throw error
  }
}

function headersMatch(row: string[] | undefined): boolean {
  if (!row || row.length < SHEET_HEADERS.length) return false
  return SHEET_HEADERS.every((header, index) => row[index] === header)
}

export async function checkGoogleSheetsHealth(auth: JWT, spreadsheetId: string) {
  const baseUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}`
  const { spreadsheetTitle, titles } = await fetchSpreadsheetTabTitles(auth, baseUrl)
  const todayTab = getJakartaDateKey()

  return {
    connected: true as const,
    spreadsheetTitle,
    mainTab: MAIN_SHEET_NAME,
    hasMainTab: titles.has(MAIN_SHEET_NAME),
    todayTab,
    hasTodayTab: titles.has(todayTab),
    totalTabs: titles.size,
  }
}

export async function syncTransactionsToSpreadsheet(
  auth: JWT,
  spreadsheetId: string,
  transactions: SheetTransactionInput[],
) {
  const baseUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}`

  // Deduplicate incoming batch by transaction ID while keeping last occurrence
  const uniqueTransactions = [
    ...new Map(transactions.map((transaction) => [transaction.id, transaction])).values(),
  ]

  // Group transactions by Jakarta date (YYYY-MM-DD) derived from each transaction timestamp
  const dailyGroups = new Map<string, SheetTransactionInput[]>()
  for (const transaction of uniqueTransactions) {
    const { dateKey } = parseTransactionJakartaDateTime(transaction.timestamp)
    const bucket = dailyGroups.get(dateKey)
    if (bucket) {
      bucket.push(transaction)
    } else {
      dailyGroups.set(dateKey, [transaction])
    }
  }

  const tabBuckets: { title: string; items: SheetTransactionInput[] }[] = [
    { title: MAIN_SHEET_NAME, items: uniqueTransactions },
    ...[...dailyGroups.entries()].map(([dateKey, items]) => ({ title: dateKey, items })),
  ]

  const requiredTabs = tabBuckets.map((bucket) => bucket.title)
  const { createdTabs } = await ensureTabsExist(auth, baseUrl, requiredTabs)

  // Read header row (A1:K1) and existing transaction IDs (A2:A) for all target tabs in one batchGet
  const batchRanges: string[] = []
  for (const { title } of tabBuckets) {
    const quoted = quoteSheetTitle(title)
    batchRanges.push(`${quoted}!A1:K1`)
    batchRanges.push(`${quoted}!A2:A`)
  }

  const rangeParams = batchRanges.map((range) => `ranges=${encodeURIComponent(range)}`).join('&')
  const batchGetResponse = await auth.request<BatchGetResponse>({
    url: `${baseUrl}/values:batchGet?${rangeParams}`,
  })
  const valueRanges = batchGetResponse.data.valueRanges ?? []

  const headerAndRowUpdates: { range: string; values: (string | number)[][] }[] = []
  const appendsByTab: { title: string; rows: (string | number)[][] }[] = []
  let insertedTotal = 0
  let updatedTotal = 0

  tabBuckets.forEach(({ title, items }, bucketIndex) => {
    const quoted = quoteSheetTitle(title)
    const headerRangeValues = valueRanges[bucketIndex * 2]?.values?.[0]
    const idColumnValues = valueRanges[bucketIndex * 2 + 1]?.values ?? []

    if (!headersMatch(headerRangeValues)) {
      headerAndRowUpdates.push({
        range: `${quoted}!A1:K1`,
        values: [[...SHEET_HEADERS]],
      })
    }

    const existingIdRows = new Map<string, number>()
    idColumnValues.forEach((row, idx) => {
      const cellId = row[0]?.trim()
      if (cellId && !existingIdRows.has(cellId)) {
        existingIdRows.set(cellId, idx + 2)
      }
    })

    const newRows: (string | number)[][] = []
    for (const transaction of items) {
      const rowValues = toSheetRow(transaction)
      const existingRowNumber = existingIdRows.get(transaction.id)
      if (existingRowNumber) {
        headerAndRowUpdates.push({
          range: `${quoted}!A${existingRowNumber}:K${existingRowNumber}`,
          values: [rowValues],
        })
        updatedTotal += 1
      } else {
        newRows.push(rowValues)
        insertedTotal += 1
      }
    }

    if (newRows.length > 0) {
      appendsByTab.push({ title, rows: newRows })
    }
  })

  if (headerAndRowUpdates.length > 0) {
    await auth.request({
      url: `${baseUrl}/values:batchUpdate`,
      method: 'POST',
      data: {
        valueInputOption: 'RAW',
        data: headerAndRowUpdates,
      },
    })
  }

  for (const { title, rows } of appendsByTab) {
    const quoted = quoteSheetTitle(title)
    await auth.request({
      url: `${baseUrl}/values/${encodeURIComponent(`${quoted}!A:K`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
      method: 'POST',
      data: { values: rows },
    })
  }

  return {
    syncedIds: uniqueTransactions.map((transaction) => transaction.id),
    mainTab: MAIN_SHEET_NAME,
    dailyTabs: [...dailyGroups.keys()],
    createdTabs,
    inserted: insertedTotal,
    updated: updatedTotal,
  }
}
