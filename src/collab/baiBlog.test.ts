import { describe, it, expect } from 'vitest'
import {
  laTrangThaiBai, kiemTraSeoBai, laSeoRong, parseSeoBai, serializeSeoBai,
  epTranSeoBai, chuanHoaSeoNhap,
  TRAN_SEO_TITLE, TRAN_SEO_DESCRIPTION, TRAN_SEO_MANG, TRAN_SEO_MUC,
  laTenDich, kiemTraDichPhatHanh, chuanHoaDichPhatHanh, chuanHoaGhiChuPhatHanh,
  TRAN_DICH_MANG, TRAN_DICH_MUC, TRAN_GHI_CHU_PHAT_HANH, DANH_SACH_TRANG_THAI_BAI,
  gopTruongSeo, type SeoBai,
} from './baiBlog'

describe('laTrangThaiBai', () => {
  it('nhận đúng 8 giá trị hợp lệ (có dang_dang, go_dang, da_go), từ chối mọi thứ khác', () => {
    // Lặp thẳng danh sách nguồn; số 8 và thứ tự đã khoá ở ca "thứ tự trạng thái" bên dưới.
    for (const v of DANH_SACH_TRANG_THAI_BAI) {
      expect(laTrangThaiBai(v)).toBe(true)
    }
    expect(DANH_SACH_TRANG_THAI_BAI).toHaveLength(8)
    expect(laTrangThaiBai('xong')).toBe(false)
    expect(laTrangThaiBai(undefined)).toBe(false)
    expect(laTrangThaiBai(1)).toBe(false)
  })
})

describe('kiemTraSeoBai', () => {
  it('hợp lệ → null; từng trần vi phạm → mã lỗi kèm tham số', () => {
    expect(kiemTraSeoBai({ title: 'Bài viết', tags: ['a', 'b'] })).toBeNull()
    expect(kiemTraSeoBai({ title: 'x'.repeat(TRAN_SEO_TITLE + 1) })).toEqual({ ma: 'title', tran: TRAN_SEO_TITLE })
    expect(kiemTraSeoBai({ description: 'x'.repeat(TRAN_SEO_DESCRIPTION + 1) })).toEqual({ ma: 'description', tran: TRAN_SEO_DESCRIPTION })
    expect(kiemTraSeoBai({ tags: Array.from({ length: TRAN_SEO_MANG + 1 }, (_, i) => `t${i}`) }))
      .toEqual({ ma: 'mangQuaTran', truong: 'tags', tran: TRAN_SEO_MANG })
    expect(kiemTraSeoBai({ tuKhoa: ['x'.repeat(TRAN_SEO_MUC + 1)] })).toEqual({ ma: 'mucQuaDai', truong: 'tuKhoa', tran: TRAN_SEO_MUC })
    expect(kiemTraSeoBai({ tags: [''] })).toEqual({ ma: 'mucRong', truong: 'tags' })
  })

  // WHY: mọi ca ở trên chỉ đo `TRAN + 1`, tức chỉ nửa TRÊN của bất đẳng thức.
  // Đo thực nghiệm bằng đột biến: đổi cả bốn phép `>` thành `>=` trong
  // `kiemTraSeoBai` thì toàn bộ suite vẫn XANH. Ca này neo nửa dưới — giá trị
  // ĐÚNG BẰNG trần phải hợp lệ, nếu không người dùng gõ đủ 70 ký tự sẽ bị
  // chặn oan mà không test nào đỏ.
  it('ĐÚNG BẰNG trần vẫn hợp lệ — neo nửa dưới của cả bốn bất đẳng thức', () => {
    expect(kiemTraSeoBai({ title: 'x'.repeat(TRAN_SEO_TITLE) })).toBeNull()
    expect(kiemTraSeoBai({ description: 'x'.repeat(TRAN_SEO_DESCRIPTION) })).toBeNull()
    expect(kiemTraSeoBai({
      tags: Array.from({ length: TRAN_SEO_MANG }, (_, i) => `t${i}`),
    })).toBeNull()
    expect(kiemTraSeoBai({ tuKhoa: ['x'.repeat(TRAN_SEO_MUC)] })).toBeNull()
  })

  // Chuỗi rỗng HỢP LỆ cho title/description là hợp đồng với server
  // (`chuoiSeoHopLe` của agentApi.ts chỉ kiểm trần, không kiểm rỗng) — khác
  // hẳn phần tử rỗng trong mảng, vốn bị từ chối ở cả hai tầng.
  it('chuỗi rỗng title/description hợp lệ (mirror server), mục rỗng trong mảng thì không', () => {
    expect(kiemTraSeoBai({ title: '', description: '' })).toBeNull()
    expect(kiemTraSeoBai({ tuKhoa: ['ok', ''] })).toEqual({ ma: 'mucRong', truong: 'tuKhoa' })
  })
})

describe('parseSeoBai — đọc khoan dung', () => {
  it('không phải chuỗi / JSON hỏng / không phải object → undefined', () => {
    expect(parseSeoBai(undefined)).toBeUndefined()
    expect(parseSeoBai(42)).toBeUndefined()
    expect(parseSeoBai('{hong json')).toBeUndefined()
    expect(parseSeoBai('[1,2]')).toBeUndefined()
  })
  it('field lạ và field sai kiểu bị bỏ, field đúng giữ nguyên', () => {
    expect(parseSeoBai(JSON.stringify({ title: 'A', laLam: true, tags: [1, 2] }))).toEqual({ title: 'A' })
  })
  it('object rỗng ruột → undefined (đồng nhất "chưa đặt")', () => {
    expect(parseSeoBai('{}')).toBeUndefined()
  })
  it('KHÔNG cắt chuỗi vượt trần — trần chỉ siết lúc ghi', () => {
    const dai = 'x'.repeat(TRAN_SEO_TITLE + 5)
    expect(parseSeoBai(JSON.stringify({ title: dai }))?.title).toBe(dai)
  })
})

describe('serializeSeoBai + round-trip', () => {
  it('bỏ field rỗng, round-trip qua parse giữ nguyên nội dung', () => {
    const seo = { title: 'Bài', description: '', tags: ['blog'], tuKhoa: [] }
    const chuoi = serializeSeoBai(seo)
    expect(parseSeoBai(chuoi)).toEqual({ title: 'Bài', tags: ['blog'] })
  })
  it('laSeoRong nhận diện khối toàn field vắng/rỗng', () => {
    expect(laSeoRong({})).toBe(true)
    expect(laSeoRong({ title: '', tags: [] })).toBe(true)
    expect(laSeoRong({ tuKhoa: ['seo'] })).toBe(false)
  })

  // Docblock của serializeSeoBai hứa "thứ tự khoá cố định — hai lượt ghi cùng
  // nội dung ra CÙNG một chuỗi". Không ca nào đo lời hứa đó: đảo thứ tự bốn
  // dòng gán trong hàm thì suite vẫn xanh. Chuỗi là thứ nằm trong Y.Doc, nên
  // thứ tự đổi = mọi lượt ghi lại sinh update CRDT thừa dù nội dung y nguyên.
  it('thứ tự khoá cố định, không theo thứ tự khoá của đầu vào', () => {
    const xuoi = serializeSeoBai({ title: 'A', description: 'B', tags: ['t'], tuKhoa: ['k'] })
    const nguoc = serializeSeoBai({ tuKhoa: ['k'], tags: ['t'], description: 'B', title: 'A' })
    expect(xuoi).toBe(nguoc)
    expect(xuoi).toBe('{"title":"A","description":"B","tags":["t"],"tuKhoa":["k"]}')
  })
})

describe('epTranSeoBai + chuanHoaSeoNhap — cổng đường NHẬP', () => {
  it('cắt chuỗi quá khổ, bỏ mục rỗng, cắt mảng quá dài — kết quả LUÔN qua kiemTraSeoBai', () => {
    const ra = epTranSeoBai({
      title: 'x'.repeat(TRAN_SEO_TITLE + 30),
      description: 'y'.repeat(TRAN_SEO_DESCRIPTION + 1),
      tags: ['', 'ok', 'z'.repeat(TRAN_SEO_MUC + 5)],
      tuKhoa: Array.from({ length: TRAN_SEO_MANG + 3 }, (_, i) => `k${i}`),
    })
    expect(ra.title).toHaveLength(TRAN_SEO_TITLE)
    expect(ra.description).toHaveLength(TRAN_SEO_DESCRIPTION)
    expect(ra.tags).toEqual(['ok', 'z'.repeat(TRAN_SEO_MUC)])
    expect(ra.tuKhoa).toHaveLength(TRAN_SEO_MANG)
    // Đây là bất biến thật sự đáng giá: bất kể rác đầu vào, khối ra được là
    // khối mà panel SEO ghi lại được. Không có nó, một title quá khổ nằm im
    // trong Y.Doc khiến MỌI lượt ghi tiếp theo bị `ghi()` chặn — kể cả khi
    // người dùng đang sửa ô Mô tả, và thông điệp lỗi lại trỏ sang ô Tiêu đề.
    expect(kiemTraSeoBai(ra)).toBeNull()
  })

  it('khối đã trong trần đi qua nguyên vẹn', () => {
    const seo = { title: 'A', tags: ['blog'] }
    expect(epTranSeoBai(seo)).toEqual(seo)
  })

  it('chuanHoaSeoNhap: parse khoan dung rồi ép trần; rác và rỗng-sau-cắt → undefined', () => {
    expect(chuanHoaSeoNhap(JSON.stringify({ title: 'x'.repeat(TRAN_SEO_TITLE + 9) })))
      .toEqual({ title: 'x'.repeat(TRAN_SEO_TITLE) })
    expect(chuanHoaSeoNhap('{hong json')).toBeUndefined()
    expect(chuanHoaSeoNhap(JSON.stringify({ tags: ['', ''] }))).toBeUndefined()
  })
})

describe('thứ tự trạng thái — dang_dang nằm giữa san_sang và da_dang', () => {
  it('danh sách có đủ 8 trạng thái, hai giá trị gỡ đứng cuối', () => {
    // Thứ tự là thứ tự dropdown: hai trạng thái gỡ nằm sau vòng đăng bình thường.
    expect([...DANH_SACH_TRANG_THAI_BAI]).toEqual([
      'y_tuong', 'dang_viet', 'san_sang', 'dang_dang', 'da_dang', 'loi_dang', 'go_dang', 'da_go',
    ])
  })
})

describe('laTenDich — tên đích là TÊN CẤU HÌNH, không phải nhãn', () => {
  it.each([
    ['blog-a', true],
    ['blog-b2', true],
    ['a', true],
    ['x'.repeat(TRAN_DICH_MUC), true],            // ĐÚNG BẰNG trần vẫn hợp lệ
    ['x'.repeat(TRAN_DICH_MUC + 1), false],
    ['', false],
    ['Blog-A', false],                       // chữ hoa
    ['blog b', false],                            // khoảng trắng
    ['-dau-gach', false],                         // ký tự đầu phải là chữ/số
    ['blog_b', false],                            // gạch dưới
    ['đích', false],                              // unicode
    [42, false],
  ])('%p → %p', (v, mong) => {
    expect(laTenDich(v)).toBe(mong)
  })
})

describe('kiemTraDichPhatHanh — mã lỗi cho panel', () => {
  it('hợp lệ → null (kể cả đúng bằng trần 10 mục)', () => {
    expect(kiemTraDichPhatHanh([])).toBeNull()
    expect(kiemTraDichPhatHanh(['blog-a', 'blog-b'])).toBeNull()
    expect(kiemTraDichPhatHanh(Array.from({ length: TRAN_DICH_MANG }, (_, i) => `d${i}`))).toBeNull()
  })
  it('quá 10 mục → mã trần', () => {
    expect(kiemTraDichPhatHanh(Array.from({ length: TRAN_DICH_MANG + 1 }, (_, i) => `d${i}`)))
      .toEqual({ ma: 'quaTranMang', tran: TRAN_DICH_MANG })
  })
  it('tên sai dạng → mã dạng tên, KHÔNG tự sửa', () => {
    expect(kiemTraDichPhatHanh(['Blog-A'])).toEqual({ ma: 'dangTen' })
    expect(kiemTraDichPhatHanh(['x'.repeat(TRAN_DICH_MUC + 1)])).toEqual({ ma: 'quaTranMuc', tran: TRAN_DICH_MUC })
  })
  it('trùng tên → mã trùng', () => {
    expect(kiemTraDichPhatHanh(['a', 'a'])).toEqual({ ma: 'trung' })
  })
})

describe('chuanHoaDichPhatHanh — đọc khoan dung từ Y.Map lẫn file', () => {
  it('không phải mảng / mảng rỗng → undefined', () => {
    expect(chuanHoaDichPhatHanh(undefined)).toBeUndefined()
    expect(chuanHoaDichPhatHanh('blog-a')).toBeUndefined()
    expect(chuanHoaDichPhatHanh([])).toBeUndefined()
  })
  it('mục hỏng bị BỎ (không cắt), mục trùng khử, giữ thứ tự xuất hiện đầu', () => {
    expect(chuanHoaDichPhatHanh(['b', 'Hoa', 42, '', 'a', 'b', 'x'.repeat(TRAN_DICH_MUC + 1)]))
      .toEqual(['b', 'a'])
  })
  it('quá 10 mục hợp lệ → giữ 10 đầu', () => {
    const nhieu = Array.from({ length: TRAN_DICH_MANG + 3 }, (_, i) => `d${i}`)
    expect(chuanHoaDichPhatHanh(nhieu)).toHaveLength(TRAN_DICH_MANG)
  })
  it('toàn mục hỏng → undefined (đồng nhất "chưa đặt")', () => {
    expect(chuanHoaDichPhatHanh(['Hoa', ''])).toBeUndefined()
  })
  it('trả MẢNG MỚI, không alias mảng vào', () => {
    const vao = ['a']
    const ra = chuanHoaDichPhatHanh(vao)
    expect(ra).toEqual(['a'])
    expect(ra).not.toBe(vao)
  })
})

describe('chuanHoaGhiChuPhatHanh', () => {
  it('chuỗi khác rỗng giữ nguyên, ĐÚNG BẰNG trần vẫn nguyên', () => {
    expect(chuanHoaGhiChuPhatHanh('blog-a ✅ 02/09')).toBe('blog-a ✅ 02/09')
    const tran = 'x'.repeat(TRAN_GHI_CHU_PHAT_HANH)
    expect(chuanHoaGhiChuPhatHanh(tran)).toBe(tran)
  })
  it('quá trần → CẮT về trần (chữ hiển thị, cắt là chấp nhận được)', () => {
    expect(chuanHoaGhiChuPhatHanh('x'.repeat(TRAN_GHI_CHU_PHAT_HANH + 7))).toHaveLength(TRAN_GHI_CHU_PHAT_HANH)
  })
  it('rỗng / sai kiểu → undefined', () => {
    expect(chuanHoaGhiChuPhatHanh('')).toBeUndefined()
    expect(chuanHoaGhiChuPhatHanh(undefined)).toBeUndefined()
    expect(chuanHoaGhiChuPhatHanh(5)).toBeUndefined()
  })
})

// Đã đo: xoá bất kỳ nhánh `delete` nào trong `gopTruongSeo`
// đều KHÔNG làm test nào đỏ (8/8 đột biến sống sót). Kiểu không cứu được ở đây
// — TypeScript gộp các nhánh union cùng hình, nên `never` ở `default` chỉ bắt
// được trường MỚI thêm vào `SeoBai`, không bắt được `case` bị xoá. Bốn khoá
// phải được phủ bằng test thật.
describe('gopTruongSeo — đặt và XOÁ từng trường, không đụng trường khác', () => {
  const day: SeoBai = {
    title: 'Tiêu đề', description: 'Mô tả', tags: ['blog'], tuKhoa: ['notion'],
  }

  it.each(['title', 'description'] as const)('đặt %s giữ nguyên ba trường còn lại', (truong) => {
    expect(gopTruongSeo(day, { truong, giaTri: 'Mới' }))
      .toEqual({ ...day, [truong]: 'Mới' })
  })

  it.each(['tags', 'tuKhoa'] as const)('đặt %s giữ nguyên ba trường còn lại', (truong) => {
    expect(gopTruongSeo(day, { truong, giaTri: ['a', 'b'] }))
      .toEqual({ ...day, [truong]: ['a', 'b'] })
  })

  it('chuỗi rỗng XOÁ hẳn trường, không để lại khoá với giá trị rỗng', () => {
    expect(gopTruongSeo(day, { truong: 'title', giaTri: '' })).not.toHaveProperty('title')
    expect(gopTruongSeo(day, { truong: 'description', giaTri: '' })).not.toHaveProperty('description')
  })

  it('mảng rỗng XOÁ hẳn trường', () => {
    expect(gopTruongSeo(day, { truong: 'tags', giaTri: [] })).not.toHaveProperty('tags')
    expect(gopTruongSeo(day, { truong: 'tuKhoa', giaTri: [] })).not.toHaveProperty('tuKhoa')
  })

  // Bất biến docblock tự khai ("Không sửa `seo` truyền vào"). Một agent review
  // bắt được bản WIP thoáng qua bỏ mất spread — không test nào khi đó chặn nổi.
  it('KHÔNG sửa tại chỗ khối truyền vào', () => {
    const goc: SeoBai = { title: 'Gốc', tags: ['x'] }
    gopTruongSeo(goc, { truong: 'title', giaTri: 'Khác' })
    gopTruongSeo(goc, { truong: 'tags', giaTri: [] })
    expect(goc).toEqual({ title: 'Gốc', tags: ['x'] })
  })
})
