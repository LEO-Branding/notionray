import { describe, expect, it } from 'vitest'
import { DO_LECH_GIO_S, mocDonJti } from './jti.js'

// Bug có thể nằm ở LỜI GỌI trong `index.ts` (entrypoint, không có harness
// test), không phải trong `db.ts` (`WHERE het_han < $1` không quan tâm mốc
// truyền vào lùi bao nhiêu). Một test ở db.test.ts gọi thẳng `db.donJtiHetHan`
// với một mốc ĐÃ lùi sẵn tay sẽ xanh dù index.ts còn bug — nên `mocDonJti`
// được tách THUẦN ra khỏi `index.ts` để khoá đúng phép tính bằng test: một
// đột biến bỏ phép trừ, đổi dấu, hay đổi hằng số phải làm ca dưới đây đỏ.
describe('mocDonJti', () => {
  it('lùi lại ĐÚNG DO_LECH_GIO_S giây so với mốc truyền vào', () => {
    const now = new Date('2026-09-04T00:10:00Z')
    const moc = mocDonJti(now)
    expect(moc.getTime()).toBe(now.getTime() - DO_LECH_GIO_S * 1000)
    // Neo cả giá trị tuyệt đối — không chỉ hiệu số — để một đột biến đổi
    // `DO_LECH_GIO_S` sang hằng số khác (mà hiệu số vẫn "đúng" theo chính nó)
    // cũng bị bắt.
    expect(moc.toISOString()).toBe('2026-09-04T00:09:30.000Z')
  })

  it('không đụng đối tượng Date gốc (trả về Date MỚI)', () => {
    const now = new Date('2026-09-04T00:10:00Z')
    const mocGoc = now.getTime()
    mocDonJti(now)
    expect(now.getTime()).toBe(mocGoc)
  })
})
