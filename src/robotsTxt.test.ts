import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// Đọc bằng fs chứ không import ?raw: Vite không khuyến khích import file từ
// thư mục public/ (chúng được copy nguyên trạng, không qua đồ thị module).
const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const robots = readFileSync(resolve(__dirname, '../public/robots.txt'), 'utf8')

describe('public/robots.txt', () => {
  it('cho phép tải /p/ — nếu không, trình unfurl tôn trọng robots.txt không lấy nổi thẻ og', () => {
    expect(robots).toMatch(/^Allow:\s*\/p\//m)
  })

  it('vẫn chặn phần còn lại của site', () => {
    expect(robots).toMatch(/^Disallow:\s*\/\s*$/m)
  })

  it('Allow đứng TRƯỚC Disallow', () => {
    // Crawler dùng luật "khớp đầu tiên thắng" đọc theo thứ tự; crawler dùng
    // luật "khớp cụ thể nhất thắng" (Google) thì thứ tự nào cũng đúng. Đặt
    // Allow trước là cấu hình duy nhất đúng với CẢ HAI nhóm — và là thứ rất
    // dễ bị đảo lại trong một lần chỉnh sau này.
    expect(robots.indexOf('Allow:')).toBeLessThan(robots.indexOf('Disallow:'))
    expect(robots.indexOf('Allow:')).toBeGreaterThan(-1)
  })
})
