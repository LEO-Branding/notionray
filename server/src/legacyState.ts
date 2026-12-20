import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Đọc state.json cũ (chỉ-đọc, phục vụ client migrate lần đầu). Không còn ghi.
export function readLegacyStateRaw(dataDir: string, username: string): string | null {
  try {
    return readFileSync(join(dataDir, 'users', username, 'state.json'), 'utf8')
  } catch {
    return null
  }
}
