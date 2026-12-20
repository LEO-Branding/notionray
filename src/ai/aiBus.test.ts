import { describe, expect, it, vi } from 'vitest'
import { moAi, onMoAi } from './aiBus'

describe('aiBus', () => {
  it('moAi gọi đúng listener đang đăng ký, unsubscribe thì thôi', () => {
    const fn = vi.fn()
    const huy = onMoAi(fn)
    moAi('sinh')
    expect(fn).toHaveBeenCalledWith('sinh')
    huy()
    moAi('sua')
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('không listener → moAi là no-op, không ném', () => {
    expect(() => moAi('nen')).not.toThrow()
  })
})
