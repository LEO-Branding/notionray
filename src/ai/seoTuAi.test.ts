import { describe, expect, it } from 'vitest'
import { docSeoTuAi } from './seoTuAi'

describe('docSeoTuAi — đọc JSON SEO từ kết quả AI', () => {
  it('JSON sạch → đủ 4 trường', () => {
    expect(docSeoTuAi('{"title":"Tiêu đề","description":"Mô tả","tags":["a","b"],"tuKhoa":["x"]}'))
      .toEqual({ title: 'Tiêu đề', description: 'Mô tả', tags: ['a', 'b'], tuKhoa: ['x'] })
  })

  it('bọc trong code fence hoặc có lời dẫn trước/sau vẫn đọc được', () => {
    expect(docSeoTuAi('Đây là kết quả:\n```json\n{"title":"T"}\n```\nHết.')).toEqual({ title: 'T' })
  })

  it('cắt theo trần: title 70, description 200, mảng 10 mục × 50 ký tự, bỏ mục rỗng', () => {
    const kq = docSeoTuAi(JSON.stringify({
      title: 'a'.repeat(80), description: 'b'.repeat(250),
      tags: [...Array.from({ length: 12 }, (_, i) => `t${i}`), ''], tuKhoa: ['c'.repeat(60)],
    }))
    expect(kq?.title).toHaveLength(70)
    expect(kq?.description).toHaveLength(200)
    expect(kq?.tags).toHaveLength(10)
    expect(kq?.tuKhoa).toEqual(['c'.repeat(50)])
  })

  it('khoá sai kiểu bị bỏ, khoá lạ bị bỏ; không còn gì → null', () => {
    expect(docSeoTuAi('{"title":123,"tags":"a,b","la":"x"}')).toBeNull()
    expect(docSeoTuAi('{"title":"","tags":[]}')).toBeNull()
  })

  it('không phải JSON / mảng / chuỗi rỗng → null, không ném', () => {
    expect(docSeoTuAi('xin lỗi, tôi không thể')).toBeNull()
    expect(docSeoTuAi('[1,2]')).toBeNull()
    expect(docSeoTuAi('')).toBeNull()
    expect(docSeoTuAi('{"title": "hỏng"')).toBeNull()
  })

  it('model trả HAI object liên tiếp → đọc object ĐẦU TIÊN, không về null', () => {
    expect(docSeoTuAi('{"title":"Một"}\n\n{"title":"Hai"}')).toEqual({ title: 'Một' })
    expect(docSeoTuAi('Bản 1:\n```json\n{"title":"A","tags":["x"]}\n```\nBản 2:\n```json\n{"title":"B"}\n```')).toEqual({ title: 'A', tags: ['x'] })
  })
  // Hai ca dưới phải có rác chứa `}` NẰM SAU object thật — nếu `}` thật cũng là
  // `}` cuối cùng của cả chuỗi thì cách cũ (`{` đầu → `}` cuối) cũng đúng và ca
  // xanh rỗng ruột.
  it('ngoặc nhọn nằm TRONG chuỗi không làm lệch điểm đóng, kể cả khi còn } rác phía sau', () => {
    expect(docSeoTuAi('{"title":"a } b { c","description":"d"} rác còn một dấu } lạc loài')).toEqual({ title: 'a } b { c', description: 'd' })
    expect(docSeoTuAi('{"title":"thoát \\" rồi }"} và } nữa')).toEqual({ title: 'thoát " rồi }' })
  })
  it('backslash kép ngay trước dấu nháy đóng chuỗi không bị hiểu là thoát nháy', () => {
    expect(docSeoTuAi('{"title":"kết thúc bằng \\\\"} }')).toEqual({ title: 'kết thúc bằng \\' })
  })
  it('object lồng nhau trong giá trị không làm đóng sớm', () => {
    expect(docSeoTuAi('{"title":"T","la":{"a":{"b":1}}} }')).toEqual({ title: 'T' })
  })
  it('nhóm {} cân bằng nhưng vô nghĩa đứng TRƯỚC JSON thật không nuốt mất kết quả', () => {
    expect(docSeoTuAi('Bài nói về cú pháp {} trong C. Kết quả SEO: {"title":"Cú pháp C"}')).toEqual({ title: 'Cú pháp C' })
    expect(docSeoTuAi('Ví dụ {mẫu}: {"title":"Thật"}')).toEqual({ title: 'Thật' })
  })
  it('ngoặc mở không bao giờ đóng cân bằng → null (không đoán bằng } cuối cùng)', () => {
    expect(docSeoTuAi('{"title":"T", "tags":["a"] {')).toBeNull()
    expect(docSeoTuAi('{"title":"T"')).toBeNull()
  })
})
