import { describe, expect, it } from 'vitest'
import { khangDinhKhongConViet } from './khangDinhEn'

function dung(html: string): HTMLElement {
  const el = document.createElement('div')
  el.innerHTML = html
  return el
}

describe('khangDinhKhongConViet', () => {
  it('đạt khi văn bản và thuộc tính đều sạch', () => {
    expect(() => khangDinhKhongConViet(dung('<button aria-label="Close" title="Close">Close</button>'))).not.toThrow()
  })

  it('đỏ khi chữ Việt chỉ nằm ở aria-label', () => {
    expect(() => khangDinhKhongConViet(dung('<button aria-label="Đóng">Close</button>'))).toThrow(/aria-label/)
  })

  it('đỏ khi tên khoá lộ ở placeholder, title hoặc alt của phần tử con', () => {
    for (const a of ['placeholder', 'title', 'alt']) {
      expect(() => khangDinhKhongConViet(dung(`<p><span><input ${a}="khung.sidebar.moi"></span></p>`))).toThrow(new RegExp(a))
    }
  })

  it('vẫn bắt chữ Việt trong văn bản', () => {
    expect(() => khangDinhKhongConViet('Trang mới')).toThrow()
  })
})
