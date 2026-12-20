import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { GuiTaskNenDeps } from './guiTaskNen'
import type { ToneThongBao } from './tone'

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const TONE_TS = 'ai/tone.ts'

/**
 * Bắt union tone viết TAY, ví dụ `'loi' | 'ok'` hay `'loi' | 'ok' | 'tin'`.
 * Cố ý không khớp một literal đơn lẻ: `tone: 'ok'` ở một lời gọi cụ thể là
 * bình thường, chép lại cả UNION mới là bản sao sẽ trôi.
 */
const CHEP_TAY = /'(?:loi|ok|tin)'(?:\s*\|\s*'(?:loi|ok|tin)')+/

function tepNguon(): string[] {
  return readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .map((f) => f.replace(/\\/g, '/'))
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
}

describe('ToneThongBao khai đúng một nơi', () => {
  // Trước khi gom, union này có BA bản chép tay: `lenhBaiViet.ts` (bản gốc),
  // `Editor.tsx` (viết tay vì không được import `lenhBaiViet` — gate
  // publicBundleIsolation) và `guiTaskNen.ts`. Bản thứ ba đã TRÔI ngay trong
  // chính PR mở rộng union: nó vẫn là `'ok' | 'loi'` trong khi hai bản kia đã
  // có `'tin'`, mà không gì đỏ — TS cho phép vì tham số hàm là contravariant.
  // Chiều nguy hiểm còn lại là THÊM tone: `App.tsx` bị `never` ép nối dây,
  // nhưng hai bản chép tay thì im lặng đứng yên.
  it('không file nguồn nào ngoài ai/tone.ts tự khai union tone', () => {
    const viPham = tepNguon().filter((f) => f !== TONE_TS && CHEP_TAY.test(readFileSync(path.join(SRC, f), 'utf8')))
    expect(viPham).toEqual([])
  })

  // Guard trên quét TEXT nên mù với một bản sao viết vòng vo. Ca này khoá bằng
  // KIỂU: truyền `'tin'` vào `onThongBao` của `guiTaskNen` chỉ biên dịch được
  // khi nó thật sự nhận `ToneThongBao`, nên `npm run typecheck` đỏ nếu file đó
  // trôi về union hẹp hơn lần nữa.
  it('onThongBao của guiTaskNen nhận đủ ba tone', () => {
    const nhan: ToneThongBao[] = []
    const deps: Pick<GuiTaskNenDeps, 'onThongBao'> = { onThongBao: (_m, t) => { nhan.push(t) } }
    deps.onThongBao('m', 'tin')
    deps.onThongBao('m', 'ok')
    deps.onThongBao('m', 'loi')
    expect(nhan).toEqual(['tin', 'ok', 'loi'])
  })
})
