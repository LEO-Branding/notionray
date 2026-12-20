import { createHash, randomBytes } from 'node:crypto'
import type { Db } from './db.js'
import { USER_ID_PHAN, kiemTraUserId } from './userId.js'

/** Hash stored in `api_keys.key_hash`; the seed (server/src/seed/chaySeed.ts) must produce the same bytes. */
export const sha256Hex = (input: string): string => createHash('sha256').update(input).digest('hex')

// Raw key "nk:<user.id>:<64hex>". Phần user id theo USER_ID_PHAN — cùng nguồn
// với ranh giới tên doc ở collab.ts, lệch nhau là key hợp lệ mở không được doc.
const KEY_RE = new RegExp(`^nk:(${USER_ID_PHAN}):([0-9a-f]{64})$`)

export async function verifyKeyDb(db: Db, rawKey: string): Promise<string | null> {
  const match = KEY_RE.exec(rawKey)
  if (match === null) return null
  const [, username, secret] = match
  // KEY_RE chỉ kiểm bảng chữ; '.'/'..' khớp bảng chữ nhưng bị kiemTraUserId
  // cấm (tên đặc biệt của hệ thống file — legacyState.ts ghép username vào
  // đường dẫn). Cùng một chốt ở cả ba biên: sso.ts, đây, collab.ts.
  if (!kiemTraUserId(username)) return null
  return (await db.hasApiKey(username, sha256Hex(secret))) ? username : null
}

export async function createKeyDb(
  db: Db,
  username: string,
  label: string,
  now: Date,
): Promise<{ key: string; id: string }> {
  const secret = randomBytes(32).toString('hex')
  const id = randomBytes(4).toString('hex')
  await db.insertApiKey(username, id, sha256Hex(secret), label, now)
  return { key: `nk:${username}:${secret}`, id }
}
