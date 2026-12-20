import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'
import { tachTenVaId, quetThuMuc } from './quet'

describe('tachTenVaId', () => {
  it('tách tên và hash 32 ký tự của file markdown', () => {
    expect(tachTenVaId('Ghi chú cấu hình 0123456789abcdef0123456789abcdef.md')).toEqual({
      ten: 'Ghi chú cấu hình',
      notionId: '0123456789abcdef0123456789abcdef',
    })
  })

  it('bỏ hậu tố _all của file CSV database', () => {
    expect(tachTenVaId('People fedcba9876543210fedcba9876543210_all.csv')).toEqual({
      ten: 'People',
      notionId: 'fedcba9876543210fedcba9876543210',
    })
  })

  it('bỏ dấu gạch dưới cuối tên thư mục teamspace', () => {
    expect(tachTenVaId('Nhom Lam Viec 89abcdef0123456789abcdef01234567_')).toEqual({
      ten: 'Nhom Lam Viec',
      notionId: '89abcdef0123456789abcdef01234567',
    })
  })

  it('trả null cho file không mang hash Notion', () => {
    expect(tachTenVaId('index.html')).toBeNull()
    expect(tachTenVaId('image 26.png')).toBeNull()
    expect(tachTenVaId('Private & Shared')).toBeNull()
  })
})

const GOC = path.join(path.dirname(fileURLToPath(import.meta.url)), '__fixtures__', 'cay')

describe('quetThuMuc', () => {
  it('dựng nút vật chứa cho thư mục không có file trang cùng tên', () => {
    const nut = quetThuMuc(GOC).find((n) => n.notionId === '11111111111111111111111111111111')
    expect(nut).toMatchObject({ ten: 'Nhom A', loai: 'vatChua', chaNotionId: undefined })
  })

  it('gắn trang con vào đúng trang cha cùng tên với thư mục chứa nó', () => {
    const ds = quetThuMuc(GOC)
    const con = ds.find((n) => n.notionId === '33333333333333333333333333333333')
    expect(con).toMatchObject({ ten: 'Trang con', loai: 'md', chaNotionId: '22222222222222222222222222222222' })
  })

  it('nhận CSV là nút riêng và bỏ qua file không mang hash', () => {
    const ds = quetThuMuc(GOC)
    expect(ds.find((n) => n.notionId === '44444444444444444444444444444444')?.loai).toBe('csv')
    expect(ds.some((n) => n.duongDan.endsWith('image 1.png'))).toBe(false)
  })

  it('trả cha trước con — thứ tự này là hợp đồng của pha tạo trang', () => {
    const ds = quetThuMuc(GOC)
    const viTri = (id: string) => ds.findIndex((n) => n.notionId === id)
    expect(viTri('11111111111111111111111111111111')).toBeLessThan(viTri('22222222222222222222222222222222'))
    expect(viTri('22222222222222222222222222222222')).toBeLessThan(viTri('33333333333333333333333333333333'))
  })
})
