import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import * as Y from 'yjs'
import { blocksIntoFragment } from './conversion'
import type { Block } from '../models/types'
import { listPages, upsertPageMeta } from './workspace'
import { useCapNhatLienKet } from './hooks'
import { xaTruocKhiTaiLai } from './xaTruocKhiTaiLai'

// Hook nhận Y.Doc thuần (không cần docManager/IndexedDB) nên test không cần
// fake-indexeddb hay mock Hocuspocus như hooks.test.tsx.
function Bo({ pageDoc, pageId, ws }: { pageDoc: Y.Doc | null; pageId: string | null; ws: Y.Doc | null }) {
  useCapNhatLienKet(pageDoc, pageId, ws)
  return null
}
const chu = (text: string) => ({ type: 'text', text, styles: {} })
const link = (pageId: string) => ({ type: 'pageLink', props: { pageId } })
function noiDung(pageDoc: Y.Doc, ids: string[]) {
  const fragment = pageDoc.getXmlFragment('document-store')
  fragment.delete(0, fragment.length)
  blocksIntoFragment(
    [{ id: 'b1', type: 'paragraph', props: {}, content: [chu('x '), ...ids.map(link)], children: [] }] as unknown as Block[],
    fragment,
  )
}
function demUpdate(doc: Y.Doc) {
  let n = 0
  doc.on('update', () => { n += 1 })
  return () => n
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('useCapNhatLienKet', () => {
  it('mount: quét ngay và ghi khi lệch (tự chữa)', () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, { id: 'p', title: 'P', order: 0, createdAt: 'x' })
    const pageDoc = new Y.Doc()
    noiDung(pageDoc, ['a', 'b'])
    render(<Bo pageDoc={pageDoc} pageId="p" ws={ws} />)
    expect(listPages(ws)[0].lienKet).toEqual(['a', 'b'])
  })

  it('mount: KHÔNG ghi khi đã khớp — đếm update của workspace phải là 0', () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, { id: 'p', title: 'P', order: 0, createdAt: 'x', lienKet: ['b', 'a'] })
    const pageDoc = new Y.Doc()
    noiDung(pageDoc, ['a', 'b'])
    const dem = demUpdate(ws)
    render(<Bo pageDoc={pageDoc} pageId="p" ws={ws} />)
    expect(dem()).toBe(0)
  })

  it('gõ: ghi sau debounce 1000ms, gộp nhiều lần đổi thành một update', () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, { id: 'p', title: 'P', order: 0, createdAt: 'x' })
    const pageDoc = new Y.Doc()
    render(<Bo pageDoc={pageDoc} pageId="p" ws={ws} />)
    const dem = demUpdate(ws)
    noiDung(pageDoc, ['a'])
    vi.advanceTimersByTime(500)
    noiDung(pageDoc, ['a', 'c'])
    vi.advanceTimersByTime(999)
    expect(dem()).toBe(0)
    vi.advanceTimersByTime(1)
    expect(dem()).toBe(1)
    expect(listPages(ws)[0].lienKet).toEqual(['a', 'c'])
  })

  it('xả trước khi tải lại: ghi chỉ mục đang chờ debounce ngay, không đợi 1000ms', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, { id: 'p', title: 'P', order: 0, createdAt: 'x' })
    const pageDoc = new Y.Doc()
    render(<Bo pageDoc={pageDoc} pageId="p" ws={ws} />)
    noiDung(pageDoc, ['a'])
    expect(listPages(ws)[0].lienKet).toBeUndefined()
    await xaTruocKhiTaiLai(50)
    expect(listPages(ws)[0].lienKet).toEqual(['a'])
    // The timer was consumed by the flush: no second write when it would have fired.
    const dem = demUpdate(ws)
    vi.advanceTimersByTime(2000)
    expect(dem()).toBe(0)
  })

  it('gõ nhưng tập link không đổi → không ghi', () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, { id: 'p', title: 'P', order: 0, createdAt: 'x', lienKet: ['a'] })
    const pageDoc = new Y.Doc()
    noiDung(pageDoc, ['a'])
    render(<Bo pageDoc={pageDoc} pageId="p" ws={ws} />)
    const dem = demUpdate(ws)
    noiDung(pageDoc, ['a']) // đổi chữ, cùng link
    vi.advanceTimersByTime(1000)
    expect(dem()).toBe(0)
  })

  // `openDoc()` trả `Y.Doc` RỖNG
  // ngay lập tức, IndexedDB/provider đổ dữ liệu vào SAU (bất đồng bộ). Hook
  // quét NGAY lúc mount thấy fragment rỗng → `moi = []` → lệch với `lienKet`
  // đã lưu → XOÁ SẠCH field đó, dù trang có nội dung thật đang trên đường về.
  it('mount với pageDoc CHƯA NẠP (fragment rỗng) không xoá lienKet đã lưu; nạp xong quét lại bình thường', () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, { id: 'p', title: 'P', order: 0, createdAt: 'x', lienKet: ['a'] })
    const pageDoc = new Y.Doc() // Chưa gọi noiDung — mô phỏng doc vừa openDoc(), chưa kịp nạp
    const dem = demUpdate(ws)
    render(<Bo pageDoc={pageDoc} pageId="p" ws={ws} />)
    expect(dem()).toBe(0)
    expect(listPages(ws)[0].lienKet).toEqual(['a'])

    // Doc "nạp xong" — nội dung thật đổ vào fragment (mô phỏng IndexedDB trả về).
    noiDung(pageDoc, ['b'])
    vi.advanceTimersByTime(1000)
    expect(dem()).toBe(1)
    expect(listPages(ws)[0].lienKet).toEqual(['b'])
  })

  // Xoá `@trang` CUỐI CÙNG là ca duy nhất đi vào
  // nhánh `ids.length === 0` của `setLienKet` (xoá hẳn field khỏi Y.Map, khuôn
  // `dichPhatHanh`). Các ca trên đều kết thúc bằng một mảng KHÔNG rỗng, nên
  // nhánh xoá không được test nào phủ: chỉ mục sẽ kẹt lại giá trị cũ, panel
  // backlink báo một liên kết đã bị gỡ.
  it('gỡ @trang cuối cùng: sau debounce lienKet bị XOÁ hẳn (undefined), đúng 1 update', () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, { id: 'p', title: 'P', order: 0, createdAt: 'x', lienKet: ['a'] })
    const pageDoc = new Y.Doc()
    noiDung(pageDoc, ['a'])
    render(<Bo pageDoc={pageDoc} pageId="p" ws={ws} />)
    const dem = demUpdate(ws)

    noiDung(pageDoc, []) // gỡ link cuối, chỉ còn chữ
    vi.advanceTimersByTime(1000)

    expect(listPages(ws)[0].lienKet).toBeUndefined()
    expect(dem()).toBe(1)
  })

  it('unmount giữa debounce → huỷ, không ghi; pageDoc null → không làm gì', () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, { id: 'p', title: 'P', order: 0, createdAt: 'x' })
    const pageDoc = new Y.Doc()
    const { unmount } = render(<Bo pageDoc={pageDoc} pageId="p" ws={ws} />)
    const dem = demUpdate(ws)
    noiDung(pageDoc, ['a'])
    unmount()
    vi.advanceTimersByTime(1000)
    expect(dem()).toBe(0)
    // `rerender` trên root đã unmount() bị @testing-library/react chặn
    // ("Cannot update an unmounted root") — dựng root mới để giữ nguyên ý
    // pageDoc=null không làm gì, không đổi assertion.
    render(<Bo pageDoc={null} pageId="p" ws={ws} />)
    expect(dem()).toBe(0)
  })
})
