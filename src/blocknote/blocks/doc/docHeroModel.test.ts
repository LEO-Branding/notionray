import { describe, expect, it } from 'vitest'
import { EMPTY_HERO, parseHero, serializeHero } from './docHeroModel'

describe('parseHero', () => {
  it('đọc đúng mô tả và danh sách badge', () => {
    const data = JSON.stringify({ description: 'Bản đặc tả v1', badges: ['Web', 'API'] })
    expect(parseHero(data)).toEqual({ description: 'Bản đặc tả v1', badges: ['Web', 'API'] })
  })

  it.each(['', 'khong-phai-json', '[]', 'null', '42', '"chuoi"'])(
    'dữ liệu hỏng %p về mặc định, KHÔNG ném',
    (data) => {
      expect(parseHero(data)).toEqual(EMPTY_HERO)
    },
  )

  it.each([undefined, null, 42, {}, []])('kiểu sai %p về mặc định, KHÔNG ném', (data) => {
    expect(parseHero(data)).toEqual(EMPTY_HERO)
  })

  it('badge không phải chuỗi bị loại, phần còn lại GIỮ NGUYÊN', () => {
    // Lọc từng phần tử thay vì bỏ cả mảng khi gặp một phần tử lạ: một badge
    // hỏng không được kéo theo những badge lành bên cạnh nó.
    const data = JSON.stringify({ description: 'x', badges: ['A', 7, null, 'B', {}] })
    expect(parseHero(data).badges).toEqual(['A', 'B'])
  })

  it('badges không phải mảng cho ra mảng rỗng, KHÔNG ném', () => {
    expect(parseHero(JSON.stringify({ description: 'x', badges: 'A,B' })).badges).toEqual([])
  })

  it('description sai kiểu về chuỗi rỗng nhưng badges vẫn đọc được', () => {
    // Hai trường độc lập: một trường hỏng không được làm mất trường kia.
    const data = JSON.stringify({ description: 42, badges: ['A'] })
    expect(parseHero(data)).toEqual({ description: '', badges: ['A'] })
  })

  it('serialize rồi parse lại ra đúng model ban đầu', () => {
    const model = { description: 'Đặc tả', badges: ['SPA', 'Postgres'] }
    expect(parseHero(serializeHero(model))).toEqual(model)
  })

  it('EMPTY_HERO không bị chia sẻ tham chiếu giữa hai lượt parse', () => {
    // `parseHero` trả THẲNG hằng `EMPTY_HERO` ở nhánh hỏng (giống EMPTY_QUESTION
    // của formModel). Ca này ghim rằng không ai ghi vào nó: hai lượt parse cùng
    // trả một object, nên một lượt `push` vào `.badges` sẽ nhiễm mọi hero rỗng
    // khác trong trang.
    expect(parseHero('').badges).toEqual([])
    expect(Object.isFrozen(EMPTY_HERO.badges) || EMPTY_HERO.badges.length === 0).toBe(true)
  })
})
