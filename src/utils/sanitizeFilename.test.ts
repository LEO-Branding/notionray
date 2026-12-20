import { describe, expect, it } from 'vitest'
import { sanitizeFilename } from './sanitizeFilename'

describe('sanitizeFilename', () => {
  it('thay ký tự cấm Windows bằng dấu gạch', () => {
    expect(sanitizeFilename('a/b\\c:d*e?f"g<h>i|j')).toBe('a-b-c-d-e-f-g-h-i-j')
  })
  it('giữ nguyên tiếng Việt có dấu', () => {
    expect(sanitizeFilename('Ghi chú tuần')).toBe('Ghi chú tuần')
  })
  it('chuỗi rỗng/toàn ký tự cấm → "trang"', () => {
    expect(sanitizeFilename('')).toBe('trang')
    expect(sanitizeFilename('///')).toBe('---') // vẫn còn ký tự → giữ; chỉ rỗng mới fallback
    expect(sanitizeFilename('   ')).toBe('trang')
  })
})

describe('sanitizeFilename — tên Windows không tạo được file', () => {
  it('trang tên "Con" (từ tiếng Việt thường gặp) giữ nguyên — không còn hậu tố -trang (P4b)', () => {
    // Tiền đề bản vá cũ không tái hiện được: tạo CON.md/COM0.md/LPT0.md thành
    // công trên chính máy dev (Win 11 Pro 10.0.26200). Vá lại khi có ca hỏng
    // tái hiện được (Windows cũ, share SMB...) — lúc đó kèm bằng chứng.
    expect(sanitizeFilename('Con')).toBe('Con')
    expect(sanitizeFilename('CON')).toBe('CON')
  })

  it('dấu chấm cuối tên bị bỏ (Windows lược nó đi, tạo ra tên khác ý người dùng)', () => {
    expect(sanitizeFilename('ghi chú...')).toBe('ghi chú')
  })

  it('tên chỉ gồm dấu chấm rơi về mặc định', () => {
    expect(sanitizeFilename('...')).toBe('trang')
  })

  it('tên bình thường KHÔNG bị đụng tới', () => {
    expect(sanitizeFilename('Ghi chú tháng 7')).toBe('Ghi chú tháng 7')
    expect(sanitizeFilename('console')).toBe('console')
  })
})
