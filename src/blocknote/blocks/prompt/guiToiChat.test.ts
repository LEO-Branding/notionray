import { describe, expect, it } from 'vitest'
import { DICH_CHAT, docDichCuoi, ghiDichCuoi, KHOA_DICH, quyetDinhGui, TRAN_KY_TU_URL } from './guiToiChat'

function khoGia(): Storage & { kho: Record<string, string> } {
  const kho: Record<string, string> = {}
  return {
    kho, length: 0, clear: () => {}, key: () => null,
    getItem: (k) => kho[k] ?? null, setItem: (k, v) => { kho[k] = v }, removeItem: (k) => { delete kho[k] },
  }
}

describe('guiToiChat', () => {
  it('five targets in the agreed order, each with a home URL', () => {
    expect(DICH_CHAT.map((d) => d.id)).toEqual(['chatgpt', 'claude', 'gemini', 'grok', 'perplexity'])
    expect(DICH_CHAT.map((d) => d.ten)).toEqual(['ChatGPT', 'Claude', 'Gemini', 'Grok', 'Perplexity'])
    for (const d of DICH_CHAT) expect(d.trangChu, d.id).toMatch(/^https:\/\//)
  })

  it('builds ?q= URLs with the prompt percent-encoded (Vietnamese, newline, &)', () => {
    const q = 'Xin chào & tạm biệt\nDòng 2'
    expect(quyetDinhGui(q, 'chatgpt')).toEqual({ url: `https://chatgpt.com/?q=${encodeURIComponent(q)}`, chepTruoc: false })
    expect(quyetDinhGui(q, 'claude').url).toBe(`https://claude.ai/new?q=${encodeURIComponent(q)}`)
    expect(quyetDinhGui(q, 'grok').url).toBe(`https://grok.com/?q=${encodeURIComponent(q)}`)
    expect(quyetDinhGui(q, 'perplexity').url).toBe(`https://www.perplexity.ai/search?q=${encodeURIComponent(q)}`)
  })

  it('Gemini has no ?q= prefill: always its home page, copying the prompt first, however short', () => {
    expect(quyetDinhGui('ngắn', 'gemini')).toEqual({ url: 'https://gemini.google.com/app', chepTruoc: true })
  })

  it('prompts over TRAN_KY_TU_URL open the plain home page and ask to copy first', () => {
    const dai = 'a'.repeat(TRAN_KY_TU_URL + 1)
    expect(quyetDinhGui(dai, 'chatgpt')).toEqual({ url: 'https://chatgpt.com/', chepTruoc: true })
    expect(quyetDinhGui('a'.repeat(TRAN_KY_TU_URL), 'chatgpt').chepTruoc).toBe(false)
  })

  it('remembers the last target in localStorage, defaulting to chatgpt and ignoring garbage', () => {
    const kho = khoGia()
    expect(docDichCuoi(kho)).toBe('chatgpt')
    ghiDichCuoi(kho, 'grok')
    expect(kho.kho[KHOA_DICH]).toBe('grok')
    expect(docDichCuoi(kho)).toBe('grok')
    ghiDichCuoi(kho, 'gemini')
    expect(docDichCuoi(kho)).toBe('gemini')
    kho.kho[KHOA_DICH] = 'bard'
    expect(docDichCuoi(kho)).toBe('chatgpt')
  })

  it('storage that throws (Safari private mode) does not break reading or writing', () => {
    const hong = { getItem: () => { throw new Error('x') }, setItem: () => { throw new Error('x') } }
    expect(docDichCuoi(hong)).toBe('chatgpt')
    expect(() => ghiDichCuoi(hong, 'claude')).not.toThrow()
  })
})
