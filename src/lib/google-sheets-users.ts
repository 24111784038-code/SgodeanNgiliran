import { randomUUID } from 'node:crypto'
import type { JWT } from 'google-auth-library'
import { ensureTabsExist, quoteSheetTitle } from './google-sheets'

if (typeof window !== 'undefined') {
  throw new Error('src/lib/google-sheets-users.ts hanya boleh dijalankan di server.')
}

export const USERS_SHEET_NAME = 'Akun Pengelola'

export const USER_SHEET_HEADERS = [
  'ID',
  'Nama Lengkap',
  'Username',
  'Email',
  'Password Hash',
  'Role',
  'Reset Token Hash',
  'Reset Token Exp',
  'Dibuat Pada',
] as const

export type SheetUserRecord = {
  rowNumber: number
  id: string
  name: string
  username: string
  email: string
  passwordHash: string
  role: string
  resetTokenHash: string
  resetTokenExp: string
  createdAt: string
}

type ValuesGetResponse = {
  values?: string[][]
}

function getBaseUrl(spreadsheetId: string): string {
  return `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}`
}

async function ensureUsersSheetReady(auth: JWT, spreadsheetId: string): Promise<string[][]> {
  const baseUrl = getBaseUrl(spreadsheetId)
  await ensureTabsExist(auth, baseUrl, [USERS_SHEET_NAME])

  const quoted = quoteSheetTitle(USERS_SHEET_NAME)
  const res = await auth.request<ValuesGetResponse>({
    url: `${baseUrl}/values/${encodeURIComponent(`${quoted}!A1:I`)}`,
  })

  const rows = res.data.values ?? []
  const headerRow = rows[0]
  const headersMatch =
    headerRow &&
    headerRow.length >= USER_SHEET_HEADERS.length &&
    USER_SHEET_HEADERS.every((header, index) => headerRow[index] === header)

  if (!headersMatch) {
    await auth.request({
      url: `${baseUrl}/values/${encodeURIComponent(`${quoted}!A1:I1`)}?valueInputOption=RAW`,
      method: 'PUT',
      data: {
        values: [[...USER_SHEET_HEADERS]],
      },
    })
  }

  return rows.slice(1)
}

function parseUserRow(row: string[], indexZeroBased: number): SheetUserRecord {
  return {
    rowNumber: indexZeroBased + 2,
    id: (row[0] ?? '').trim(),
    name: (row[1] ?? '').trim(),
    username: (row[2] ?? '').trim().toLowerCase(),
    email: (row[3] ?? '').trim().toLowerCase(),
    passwordHash: (row[4] ?? '').trim(),
    role: (row[5] ?? 'menunggu').trim() || 'menunggu',
    resetTokenHash: (row[6] ?? '').trim(),
    resetTokenExp: (row[7] ?? '').trim(),
    createdAt: (row[8] ?? '').trim(),
  }
}

export async function findSheetUserByIdentifier(
  auth: JWT,
  spreadsheetId: string,
  identifier: string,
): Promise<SheetUserRecord | null> {
  const target = identifier.trim().toLowerCase()
  if (!target) return null

  const dataRows = await ensureUsersSheetReady(auth, spreadsheetId)
  for (let i = 0; i < dataRows.length; i += 1) {
    const record = parseUserRow(dataRows[i], i)
    if (record.username === target || record.email === target) {
      return record
    }
  }
  return null
}


// Login is strictly read-only: do not recreate tabs or headers on authentication.
export async function findSheetUserForLogin(
  auth: JWT, spreadsheetId: string, identifier: string,
): Promise<SheetUserRecord | null> {
  const target=identifier.trim().toLowerCase()
  if(!target)return null
  const baseUrl=getBaseUrl(spreadsheetId)
  const quoted=quoteSheetTitle(USERS_SHEET_NAME)
  const res=await auth.request<ValuesGetResponse>({
    url:`${baseUrl}/values/${encodeURIComponent(`${quoted}!A1:I`)}`,
    timeout:5000,retry:false,
  })
  const rows=res.data.values??[]
  if(!rows[0] || !USER_SHEET_HEADERS.every((header,index)=>rows[0][index]===header)) {
    throw new Error('Format tab akun tidak valid.')
  }
  const matches=rows.slice(1).map(parseUserRow).filter(record=>record.username===target || record.email===target)
  if(matches.length>1)throw new Error('Identitas akun tidak unik.')
  return matches[0]??null
}

export async function createSheetUser(
  auth: JWT,
  spreadsheetId: string,
  input: {
    name: string
    username: string
    email: string
    passwordHash: string
  },
): Promise<
  | { ok: true; user: { id: string; name: string; username: string; email: string; role: string } }
  | { ok: false; error: string }
> {
  const dataRows = await ensureUsersSheetReady(auth, spreadsheetId)
  const usernameLower = input.username.trim().toLowerCase()
  const emailLower = input.email.trim().toLowerCase()

  for (let i = 0; i < dataRows.length; i += 1) {
    const existing = parseUserRow(dataRows[i], i)
    if (existing.username === usernameLower || existing.email === emailLower) {
      return { ok: false, error: 'Username atau email sudah terdaftar.' }
    }
  }

  const id = `USR-${randomUUID().slice(0, 8).toUpperCase()}`
  const createdAt = new Date().toISOString()
  const baseUrl = getBaseUrl(spreadsheetId)
  const quoted = quoteSheetTitle(USERS_SHEET_NAME)

  await auth.request({
    url: `${baseUrl}/values/${encodeURIComponent(`${quoted}!A:I`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    method: 'POST',
    data: {
      values: [
        [
          id,
          input.name.trim(),
          usernameLower,
          emailLower,
          input.passwordHash,
          'menunggu',
          '',
          '',
          createdAt,
        ],
      ],
    },
  })

  return {
    ok: true,
    user: {
      id,
      name: input.name.trim(),
      username: usernameLower,
      email: emailLower,
      role: 'menunggu',
    },
  }
}

export async function setSheetUserResetToken(
  auth: JWT,
  spreadsheetId: string,
  email: string,
  resetTokenHash: string,
  expiresAtIso: string,
): Promise<boolean> {
  const targetEmail = email.trim().toLowerCase()
  const dataRows = await ensureUsersSheetReady(auth, spreadsheetId)

  for (let i = 0; i < dataRows.length; i += 1) {
    const record = parseUserRow(dataRows[i], i)
    if (record.email === targetEmail) {
      const baseUrl = getBaseUrl(spreadsheetId)
      const quoted = quoteSheetTitle(USERS_SHEET_NAME)
      await auth.request({
        url: `${baseUrl}/values/${encodeURIComponent(`${quoted}!G${record.rowNumber}:H${record.rowNumber}`)}?valueInputOption=RAW`,
        method: 'PUT',
        data: {
          values: [[resetTokenHash, expiresAtIso]],
        },
      })
      return true
    }
  }

  return false
}

export async function resetSheetUserPassword(
  auth: JWT,
  spreadsheetId: string,
  resetTokenHash: string,
  newPasswordHash: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const dataRows = await ensureUsersSheetReady(auth, spreadsheetId)
  const nowMs = Date.now()

  for (let i = 0; i < dataRows.length; i += 1) {
    const record = parseUserRow(dataRows[i], i)
    if (record.resetTokenHash && record.resetTokenHash === resetTokenHash) {
      const expMs = Date.parse(record.resetTokenExp)
      if (!Number.isFinite(expMs) || expMs <= nowMs) {
        return { ok: false, error: 'Token reset sudah kedaluwarsa. Silakan minta ulang.' }
      }

      const baseUrl = getBaseUrl(spreadsheetId)
      const quoted = quoteSheetTitle(USERS_SHEET_NAME)
      await auth.request({
        url: `${baseUrl}/values:batchUpdate`,
        method: 'POST',
        data: {
          valueInputOption: 'RAW',
          data: [
            {
              range: `${quoted}!E${record.rowNumber}`,
              values: [[newPasswordHash]],
            },
            {
              range: `${quoted}!G${record.rowNumber}:H${record.rowNumber}`,
              values: [['', '']],
            },
          ],
        },
      })

      return { ok: true }
    }
  }

  return { ok: false, error: 'Token reset tidak valid.' }
}
