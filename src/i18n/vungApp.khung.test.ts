import { afterEach, describe, expect, it } from 'vitest'
import { dungNgonNgu } from '../test/ngonNgu'
import { napNgonNgu, t } from './dich'
import { CAC_VUNG_APP } from './vungApp'
import { CAC_VUNG_CONG_KHAI } from './vungCongKhai'

describe('vùng khung', () => {
  afterEach(() => dungNgonNgu('vi'))

  it('chỉ có ở app, không có ở /p/', () => {
    expect('khung' in CAC_VUNG_APP).toBe(true)
    expect('khung' in CAC_VUNG_CONG_KHAI).toBe(false)
  })

  it('nạp được catalog en', async () => {
    await napNgonNgu('en', CAC_VUNG_APP)
    expect(t('khung.thuNap')).toBe('App shell catalog loaded')
  })
})
