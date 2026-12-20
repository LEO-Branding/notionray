import { describe, expect, it } from 'vitest'
import { renderHook } from '@testing-library/react'
import { CheDoDienContext, useCheDoDien, type CheDoDien } from './cheDoDien'

describe('CheDoDienContext', () => {
  it('mặc định null — ngoài trang điền, formQuestion giữ nhánh chỉ đọc', () => {
    expect(renderHook(() => useCheDoDien()).result.current).toBeNull()
  })
  it('trả đúng giá trị provider', () => {
    const gia: CheDoDien = { traLoi: { q1: ['o1'] }, dat: () => {}, loiBlockId: null }
    const { result } = renderHook(() => useCheDoDien(), {
      wrapper: ({ children }) => <CheDoDienContext.Provider value={gia}>{children}</CheDoDienContext.Provider>,
    })
    expect(result.current).toBe(gia)
  })
})
