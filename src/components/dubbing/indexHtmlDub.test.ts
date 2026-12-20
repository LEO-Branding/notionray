import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { laCheDoDub } from './cheDoDub'

// WHY: attribute dub chỉ tới trong useEffect, sau await ở main.tsx — người dùng
// theme sáng sẽ thấy trắng rồi mới tối. Script inline trong index.html phải ép
// dark ngay, và phải chọn đúng những path mà laCheDoDub chọn.
const html = readFileSync(path.resolve(__dirname, '../../../index.html'), 'utf8')
const script = /<script>([\s\S]*?)<\/script>/.exec(html)![1]
// Vite replaces %VITE_*% in index.html at build time; do the same here.
const scriptVoiCo = (co: string) => script.replace('%VITE_NOTIONRAY_DUBBING%', co)

function chay(pathname: string, luu: string | null, co = '1') {
  const attrs = new Map<string, string>()
  const documentGia = {
    documentElement: { setAttribute: (k: string, v: string) => void attrs.set(k, v) },
  }
  const written: string[] = []
  const localStorageGia = {
    getItem: () => luu,
    setItem: (k: string) => void written.push(k),
  }
  new Function('document', 'localStorage', 'location', scriptVoiCo(co))(documentGia, localStorageGia, { pathname })
  return { attrs, written }
}

describe('index.html — tên sản phẩm', () => {
  it('thẻ <title> là NotionRay', () => {
    expect(html).toContain('<title>NotionRay</title>')
  })
})

describe('index.html — FOUC guard cho /dubbing', () => {
  it.each(['/dubbing', '/dubbing/', '/', '/dubbing/x', '/dubbingx', '/p/abc'])(
    'path %s khớp laCheDoDub',
    (p) => {
      const { attrs } = chay(p, 'light')
      expect(attrs.get('data-che-do') === 'dub').toBe(laCheDoDub(p))
      if (laCheDoDub(p)) expect(attrs.get('data-theme')).toBe('dark')
      else expect(attrs.get('data-theme')).toBe('light')
    },
  )

  it('cờ tắt hoặc chưa đặt: /dubbing không bị ép tối, không có data-che-do', () => {
    for (const co of ['', '%VITE_NOTIONRAY_DUBBING%']) {
      const { attrs } = chay('/dubbing', 'light', co)
      expect(attrs.get('data-che-do')).toBeUndefined()
      expect(attrs.get('data-theme')).toBe('light')
    }
  })

  it('theme "system" (chưa lưu) vẫn tối ở /dubbing và không ghi localStorage', () => {
    const { attrs, written } = chay('/dubbing', null)
    expect(attrs.get('data-theme')).toBe('dark')
    expect(written).toEqual([])
  })
})
