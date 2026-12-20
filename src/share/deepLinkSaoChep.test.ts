import { afterEach, describe, expect, it } from 'vitest'
import { docYeuCauSaoChep, goThamSoSaoChep } from './deepLinkSaoChep'

describe('deepLinkSaoChep', () => {
  afterEach(() => history.replaceState(null, '', '/'))
  it('đọc slug + trang (tuỳ chọn); thiếu saoChep hoặc rỗng → null', () => {
    expect(docYeuCauSaoChep('?saoChep=ghi-chu')).toEqual({ slug: 'ghi-chu', pageId: null })
    expect(docYeuCauSaoChep('?saoChep=ghi-chu&trang=p2')).toEqual({ slug: 'ghi-chu', pageId: 'p2' })
    expect(docYeuCauSaoChep('?saoChep=')).toBeNull()
    expect(docYeuCauSaoChep('?page=p1')).toBeNull()
  })
  it('goThamSoSaoChep gỡ CẢ hai param, giữ param khác; không có thì không đụng history', () => {
    history.replaceState(null, '', '/?page=p1&saoChep=s&trang=p2')
    goThamSoSaoChep()
    expect(window.location.search).toBe('?page=p1')
  })
})
