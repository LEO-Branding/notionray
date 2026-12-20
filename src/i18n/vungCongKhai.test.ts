import { afterEach, describe, expect, it } from 'vitest'
import { napNgonNgu, ngonNguHienTai, t } from './dich'
import { dungNgonNgu } from '../test/ngonNgu'
import { CAC_VUNG_CONG_KHAI } from './vungCongKhai'

afterEach(() => dungNgonNgu('vi'))

describe('CAC_VUNG_CONG_KHAI', () => {
  it('nạp cả vùng editor, vì block tuỳ biến render chữ của nó ở /p/', () => {
    expect(Object.keys(CAC_VUNG_CONG_KHAI)).toContain('editor')
  })

  it('chỉ với các vùng của /p/, khoá editor trả chữ tiếng Anh chứ không phải tên khoá', async () => {
    await napNgonNgu('en', CAC_VUNG_CONG_KHAI)
    expect(ngonNguHienTai()).toBe('en')
    expect(t('editor.thuNap')).toBe('Editor catalog loaded')
  })

  it('bản tiếng Việt cũng nạp được', async () => {
    await napNgonNgu('vi', CAC_VUNG_CONG_KHAI)
    expect(t('editor.thuNap')).toBe('Đã nạp catalog editor')
  })
})
