import { describe, expect, it } from 'vitest'
import { docPrompt, docPromptAnToan, ghiPrompt, MO_HINH_ANH_MAC_DINH, NHAN_LOAI, type PromptModel } from './promptModel'

/** Comparison baseline only — `docPrompt` must never hand out a shared object. */
const PROMPT_RONG: PromptModel = Object.freeze({
  tieuDe: '', loai: 'anh', prompt: '', anh: '', anhMo: '', the: Object.freeze([]) as unknown as string[], nguon: '', moHinh: '',
})

const DAY_DU: PromptModel = {
  tieuDe: 'Phong cảnh', loai: 'anh', prompt: 'Bức tranh núi non\nhoàng hôn',
  anh: '/api/files/abc', anhMo: 'data:image/jpeg;base64,AAAA', the: ['generate', '16:9'], nguon: 'leo-studio/generate-001',
  moHinh: 'Midjourney v7',
}

describe('promptModel', () => {
  it('ghiPrompt → docPrompt round-trips every field', () => {
    expect(docPrompt(ghiPrompt(DAY_DU))).toEqual(DAY_DU)
  })

  it('ghiPrompt writes keys in a stable order so the importer and the editor emit identical fences', () => {
    const shuffled = { moHinh: DAY_DU.moHinh, nguon: DAY_DU.nguon, the: DAY_DU.the, anhMo: DAY_DU.anhMo, anh: DAY_DU.anh, prompt: DAY_DU.prompt, loai: DAY_DU.loai, tieuDe: DAY_DU.tieuDe } as PromptModel
    expect(ghiPrompt(shuffled)).toBe(ghiPrompt(DAY_DU))
    expect(Object.keys(JSON.parse(ghiPrompt(DAY_DU)))).toEqual(['tieuDe', 'loai', 'prompt', 'anh', 'anhMo', 'the', 'nguon', 'moHinh'])
  })

  it('docPrompt fills missing fields with defaults', () => {
    expect(docPrompt('{"prompt":"chỉ có prompt"}')).toEqual({ ...PROMPT_RONG, prompt: 'chỉ có prompt' })
  })

  it('an image card written before moHinh existed reads as the default image model', () => {
    expect(docPrompt('{"loai":"anh","anh":"/api/files/abc"}').moHinh).toBe(MO_HINH_ANH_MAC_DINH)
    expect(MO_HINH_ANH_MAC_DINH).toBe('Nano Banana 3 Pro')
  })

  it('the default applies only to a missing key on an image card with a thumbnail', () => {
    expect(docPrompt('{"loai":"anh","anh":"/api/files/abc","moHinh":""}').moHinh).toBe('')
    expect(docPrompt('{"loai":"anh","anh":"/api/files/abc","moHinh":"Flux"}').moHinh).toBe('Flux')
    expect(docPrompt('{"loai":"anh"}').moHinh).toBe('')
    expect(docPrompt('{"loai":"video","anh":"/api/files/abc"}').moHinh).toBe('')
    expect(docPrompt('{"loai":"anh","anh":"/api/files/abc","moHinh":7}').moHinh).toBe('')
  })

  it('docPrompt rejects an unknown loai and non-string tags instead of leaking them into the UI', () => {
    const m = docPrompt('{"loai":"audio","the":["ok",1,null,"cũng ok"]}')
    expect(m.loai).toBe('anh')
    expect(m.the).toEqual(['ok', 'cũng ok'])
  })

  it('docPrompt returns an empty model for empty, malformed or non-object JSON', () => {
    for (const src of ['', '   ', '{', '[1,2]', '"x"', 'null']) expect(docPrompt(src), src).toEqual(PROMPT_RONG)
  })

  it('docPrompt hands out a fresh, mutable model on every call, even for malformed source', () => {
    // The editor spreads the result (`{...base, ...patch}`) and the UI must be
    // free to mutate `the`; a shared or frozen object would silently fail.
    for (const src of ['{}', '{', '[1,2]', '']) {
      const m = docPrompt(src)
      expect(m, src).not.toBe(docPrompt(src))
      expect(m.the, src).not.toBe(docPrompt(src).the)
      expect(Object.isFrozen(m), src).toBe(false)
      expect(Object.isFrozen(m.the), src).toBe(false)
    }
  })

  it('docPromptAnToan reports whether the source parsed, so the editor can refuse to overwrite it', () => {
    expect(docPromptAnToan('{"prompt":"ok"}').hopLe).toBe(true)
    for (const src of ['', '   ', '{', '[1,2]', '"x"', 'null']) {
      expect(docPromptAnToan(src).hopLe, src).toBe(false)
    }
  })

  // Same allowlist as imported block URLs (src/lib/safeUrl.ts): `anh` lands in
  // `href`/`src` and `anhMo` in `background-image`, and a fence's JSON is
  // untrusted (imported backup, pasted markdown, agent API).
  it.each([
    ['javascript:', 'javascript:alert(1)'],
    ['viết hoa lẫn lộn', 'JaVaScRiPt:alert(1)'],
    ['có khoảng trắng đầu', '   javascript:alert(1)'],
    ['chèn tab giữa scheme', `java${String.fromCharCode(9)}script:alert(1)`],
    ['chèn xuống dòng giữa scheme', `java${String.fromCharCode(10)}script:alert(1)`],
    ['chèn ký tự NUL giữa scheme', `java${String.fromCharCode(0)}script:alert(1)`],
    ['vbscript:', 'vbscript:msgbox(1)'],
    ['data: không phải ảnh', 'data:text/html;base64,PHNjcmlwdD4='],
    ['data:image/svg+xml', 'data:image/svg+xml;base64,PHN2Zz48c2NyaXB0Pg=='],
    ['svg với dấu + percent-encode', 'data:image/svg%2bxml,%3Csvg%3E'],
    ['image/svg trần', 'data:image/svg,%3Csvg%3E'],
  ])('docPrompt ép anh/anhMo về rỗng khi URL không an toàn (%s)', (_ten, url) => {
    const m = docPrompt(JSON.stringify({ anh: url, anhMo: url }))
    expect(m.anh).toBe('')
    expect(m.anhMo).toBe('')
  })

  it('docPrompt giữ nguyên URL an toàn', () => {
    const m = docPrompt(JSON.stringify({ anh: '/api/files/abc', anhMo: 'data:image/jpeg;base64,AAAA' }))
    expect(m.anh).toBe('/api/files/abc')
    expect(m.anhMo).toBe('data:image/jpeg;base64,AAAA')
    expect(docPrompt('{"anh":"https://example.com/a.jpg"}').anh).toBe('https://example.com/a.jpg')
  })

  it('NHAN_LOAI has a Vietnamese label for every loai', () => {
    expect(NHAN_LOAI).toEqual({ anh: 'Ảnh', video: 'Video', chat: 'Chat' })
  })
})
