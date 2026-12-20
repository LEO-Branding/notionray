import { describe, expect, it, vi } from 'vitest'
import { dubbingBat, laCheDoDub } from './cheDoDub'

describe('laCheDoDub', () => {
  it.each(['/dubbing', '/dubbing/'])('%s → chế độ lồng tiếng', (p) => {
    expect(laCheDoDub(p)).toBe(true)
  })
  it.each(['/', '', '/dubbing/x', '/dubbingx', '/Dubbing', '/p/dubbing', '//dubbing'])('%s → không', (p) => {
    expect(laCheDoDub(p)).toBe(false)
  })

  it.each(['', undefined, '0', 'true'])('cờ VITE_NOTIONRAY_DUBBING=%j → /dubbing mở app thường', (v) => {
    vi.stubEnv('VITE_NOTIONRAY_DUBBING', v as string)
    expect(dubbingBat()).toBe(false)
    expect(laCheDoDub('/dubbing')).toBe(false)
  })

  it('cờ "1" → bật, đọc lại mỗi lần gọi', () => {
    vi.stubEnv('VITE_NOTIONRAY_DUBBING', '')
    expect(dubbingBat()).toBe(false)
    vi.stubEnv('VITE_NOTIONRAY_DUBBING', '1')
    expect(dubbingBat()).toBe(true)
    expect(laCheDoDub('/dubbing')).toBe(true)
  })
})
