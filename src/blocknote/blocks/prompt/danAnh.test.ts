import { describe, expect, it } from 'vitest'
import { anhTuClipboard } from './danAnh'

interface MucGia {
  kind: string
  type: string
  file?: File | null
}

/** Minimal DataTransfer stand-in: jsdom has no real clipboard payload. */
function clipboard(muc: MucGia[], text = ''): DataTransfer {
  const items = muc.map((m) => ({ kind: m.kind, type: m.type, getAsFile: () => m.file ?? null }))
  return {
    items: items as unknown as DataTransferItemList,
    getData: (t: string) => (t === 'text/plain' ? text : ''),
  } as unknown as DataTransfer
}

function anh(ten = 'a.png', type = 'image/png'): File {
  return new File([new Uint8Array([1, 2, 3])], ten, { type })
}

describe('anhTuClipboard', () => {
  it('takes the image file of a screenshot paste', () => {
    const f = anh()
    expect(anhTuClipboard(clipboard([{ kind: 'file', type: 'image/png', file: f }]))).toBe(f)
  })

  it('ignores a plain-text paste', () => {
    expect(anhTuClipboard(clipboard([{ kind: 'string', type: 'text/plain' }], 'một prompt'))).toBeNull()
  })

  it('ignores a non-image file', () => {
    const f = new File([''], 'a.pdf', { type: 'application/pdf' })
    expect(anhTuClipboard(clipboard([{ kind: 'file', type: 'application/pdf', file: f }]))).toBeNull()
  })

  it('a paste carrying real text alongside an image stays text', () => {
    // Copying a cell out of a spreadsheet or a browser selection ships an
    // image preview next to the text; replacing the thumbnail then would be
    // a silent surprise.
    const f = anh()
    expect(
      anhTuClipboard(
        clipboard([{ kind: 'string', type: 'text/plain' }, { kind: 'file', type: 'image/png', file: f }], 'kèm chữ'),
      ),
    ).toBeNull()
  })

  it('a data: URL next to the image is not real text', () => {
    const f = anh()
    expect(anhTuClipboard(clipboard([{ kind: 'file', type: 'image/png', file: f }], 'data:image/png;base64,AAAA'))).toBe(f)
  })

  it('an item that claims to be a file but yields none is skipped', () => {
    expect(anhTuClipboard(clipboard([{ kind: 'file', type: 'image/png', file: null }]))).toBeNull()
  })

  it('no clipboard data at all', () => {
    expect(anhTuClipboard(null)).toBeNull()
  })
})
