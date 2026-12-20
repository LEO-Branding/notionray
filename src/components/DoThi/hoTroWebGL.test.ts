import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.restoreAllMocks()
  vi.resetModules()
})

async function nap() {
  return (await import('./hoTroWebGL')).hoTroWebGL
}

describe('hoTroWebGL', () => {
  it('false khi webgl2 trả null, không thử webgl1', async () => {
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    expect((await nap())()).toBe(false)
    expect(spy.mock.calls.map((c) => c[0])).toEqual(['webgl2'])
  })
  it('chỉ có webgl1 → false (three 0.186 chỉ tạo context WebGL2)', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((k: string) => (k === 'webgl' ? {} : null)) as never)
    expect((await nap())()).toBe(false)
  })
  it('true khi webgl2 trả về đối tượng', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((k: string) => (k === 'webgl2' ? {} : null)) as never)
    expect((await nap())()).toBe(true)
  })
  it('thả context thăm dò sau khi kiểm tra', async () => {
    const loseContext = vi.fn()
    const gl = { getExtension: (k: string) => (k === 'WEBGL_lose_context' ? { loseContext } : null) }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(gl as never)
    expect((await nap())()).toBe(true)
    expect(loseContext).toHaveBeenCalledTimes(1)
  })
  it('false khi getContext ném lỗi, có cảnh báo', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      throw new Error('boom')
    })
    expect((await nap())()).toBe(false)
    expect(warn).toHaveBeenCalledTimes(1)
  })
  it('có hỗ trợ thì được nhớ lại: lần gọi sau không tạo canvas mới', async () => {
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as never)
    const f = await nap()
    f()
    f()
    expect(spy).toHaveBeenCalledTimes(1)
  })
  it('null thoáng qua (hết hạn mức context) không bị nhớ thành "không hỗ trợ"', async () => {
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValueOnce(null).mockReturnValue({} as never)
    const f = await nap()
    expect(f()).toBe(false)
    expect(f()).toBe(true)
    expect(spy).toHaveBeenCalledTimes(2)
  })
})
