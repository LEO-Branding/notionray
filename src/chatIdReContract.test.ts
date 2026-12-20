import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const DIR = path.dirname(fileURLToPath(import.meta.url))

/**
 * Hợp đồng dây client↔server cho `CHAT_ID_RE`: client chỉ dùng regex
 * để bật `aria-invalid` + khoá nút Lưu sớm, server là nguồn sự thật — nhưng hai
 * bản lệch nhau là người dùng bị khoá nút ở client với một chat_id server vẫn
 * nhận (hoặc ngược lại, gửi lên rồi mới bị 400). Hai tsconfig không import chéo
 * được nên so NGUỒN regex bằng chuỗi, cùng khuôn `USER_ID_RE`.
 */
function docRegex(file: string): string {
  const src = readFileSync(path.join(DIR, '..', file), 'utf8')
  const m = /const CHAT_ID_RE = (\/.+\/[a-z]*)/.exec(src)
  if (m === null) throw new Error(`Không tìm thấy \`const CHAT_ID_RE = /…/\` trong ${file}`)
  return m[1]
}

describe('CHAT_ID_RE — client và server cùng một regex', () => {
  it('nguồn regex ở CauHinhTelegram.tsx bằng đúng nguồn ở server/src/formPhanHoi.ts', () => {
    const client = docRegex('src/components/CauHinhTelegram.tsx')
    const server = docRegex('server/src/formPhanHoi.ts')
    expect(client).toBe(server)
  })
})
