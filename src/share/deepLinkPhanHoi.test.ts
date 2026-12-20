import { describe, expect, it } from 'vitest'
import { docYeuCauPhanHoi, goThamSoPhanHoi } from './deepLinkPhanHoi'

describe('deepLinkPhanHoi', () => {
  it('đọc {pageId} khi có page + phanHoi=1; thiếu một trong hai hoặc giá trị khác → null', () => {
    expect(docYeuCauPhanHoi('?page=abc&phanHoi=1')).toEqual({ pageId: 'abc' })
    expect(docYeuCauPhanHoi('?phanHoi=1&page=abc')).toEqual({ pageId: 'abc' })
    expect(docYeuCauPhanHoi('?page=abc')).toBeNull()
    expect(docYeuCauPhanHoi('?phanHoi=1')).toBeNull()
    expect(docYeuCauPhanHoi('?page=&phanHoi=1')).toBeNull()
    expect(docYeuCauPhanHoi('?page=abc&phanHoi=0')).toBeNull()
    expect(docYeuCauPhanHoi('')).toBeNull()
  })
  it('goThamSoPhanHoi xoá đúng phanHoi, giữ page và param khác; không có thì không đụng history', () => {
    history.replaceState(null, '', '/?page=abc&phanHoi=1&x=1')
    goThamSoPhanHoi()
    expect(window.location.search).toBe('?page=abc&x=1')
    const truoc = history.length
    goThamSoPhanHoi()
    expect(window.location.search).toBe('?page=abc&x=1')
    expect(history.length).toBe(truoc)
  })
})
