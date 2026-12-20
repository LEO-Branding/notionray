import { describe, it, expect, beforeEach, vi } from 'vitest'
import 'fake-indexeddb/auto'
vi.mock('@hocuspocus/provider', () => ({
  HocuspocusProviderWebsocket: class {
    on() {}
    destroy() {}
  },
  HocuspocusProvider: class {
    attach() {}
    destroy() {}
  },
}))
import * as Y from 'yjs'
import { migrateLegacyIfNeeded, hasUnmigratedLegacy, migrateLegacyAppend } from './migrateLegacy'
import { listPages, upsertPageMeta, getMigratedFrom } from './workspace'
import { resetConnectionForTest } from './connection'
import { openDoc } from './docManager'
import { fragmentToBlocks, blocksIntoFragment } from './conversion'
import { blocksPlainText } from './exportImport'
import { STORAGE_KEY, CURRENT_VERSION } from '../persistence/storage'
import type { CollabDoc } from './docManager'
import type { Block } from '../models/types'

beforeEach(() => {
  localStorage.clear()
  resetConnectionForTest()
})

// workspace giả không provider (offline/no-key) — whenLoaded resolve ngay
function fakeWorkspace(doc: Y.Doc): CollabDoc {
  return { name: 'workspace', doc, provider: null, whenLoaded: Promise.resolve(), release() {} }
}

const legacyState = {
  version: CURRENT_VERSION,
  activePageId: 'p1',
  pages: [
    {
      id: 'p1',
      title: 'Trang cũ',
      blocks: [
        { id: 'b1', type: 'paragraph', props: {}, content: [{ type: 'text', text: 'nội dung cũ', styles: {} }], children: [] },
      ],
    },
  ],
}

describe('migrateLegacyIfNeeded', () => {
  it('workspace trống + localStorage có state cũ → chuyển đủ trang, đánh dấu migratedFrom', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(legacyState))
    const doc = new Y.Doc()
    const n = await migrateLegacyIfNeeded(fakeWorkspace(doc))
    expect(n).toBe(1)
    expect(listPages(doc).map((p) => p.title)).toEqual(['Trang cũ'])
    expect(getMigratedFrom(doc)).toBe('local-storage')
  })
  it('đã đánh dấu migrate → lần 2 trả null, không nhân đôi', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(legacyState))
    const doc = new Y.Doc()
    await migrateLegacyIfNeeded(fakeWorkspace(doc))
    expect(await migrateLegacyIfNeeded(fakeWorkspace(doc))).toBeNull()
    expect(listPages(doc)).toHaveLength(1)
  })
  it('workspace đã có trang → không migrate', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(legacyState))
    const doc = new Y.Doc()
    upsertPageMeta(doc, { id: 'x', title: 'Đang dùng', order: 0, createdAt: '' })
    expect(await migrateLegacyIfNeeded(fakeWorkspace(doc))).toBeNull()
  })
  it('có apiKey → ưu tiên state từ server legacy', async () => {
    localStorage.setItem('notion-test:sync', JSON.stringify({ apiKey: 'nk:leo:x', deviceId: 'd', deviceLabel: null }))
    const serverState = { ...legacyState, pages: [{ ...legacyState.pages[0], title: 'Từ server' }] }
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ state: serverState, rev: 0, writerDeviceId: null }))),
    )
    const doc = new Y.Doc()
    const n = await migrateLegacyIfNeeded(fakeWorkspace(doc))
    expect(n).toBe(1)
    expect(listPages(doc)[0].title).toBe('Từ server')
    expect(getMigratedFrom(doc)).toBe('server-legacy')
    vi.unstubAllGlobals()
  })
})

// ---------------------------------------------------------------------------
// 3 fixture v1-thật (không phải CURRENT_VERSION như legacyState ở trên) + kịch
// bản "mở app trên dữ liệu v1 thật". readLegacyLocalState() đi qua
// loadState() nên đã tự normalize/migrate — các test dưới khoá đúng việc
// migrateLegacyIfNeeded nhận ĐÚNG kết quả đã chuẩn hoá đó, không tự làm lại việc
// của loadState.
// ---------------------------------------------------------------------------
describe('migrateLegacyIfNeeded — dữ liệu v1 thật', () => {
  async function readBackBlocks(id: string) {
    const h = openDoc(`page:${id}`)
    await h.whenLoaded
    const blocks = fragmentToBlocks(h.doc.getXmlFragment('document-store'))
    h.release()
    return blocks
  }

  it('page v1 có blocks: [] (hợp lệ ở v1) vẫn mở được — migrate chèn 1 paragraph rỗng', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 1, pages: [{ id: 'p1', title: 'Trang rỗng', blocks: [] }] }),
    )
    const doc = new Y.Doc()
    const n = await migrateLegacyIfNeeded(fakeWorkspace(doc))
    expect(n).toBe(1)
    const blocks = await readBackBlocks('p1')
    expect(blocks).toHaveLength(1)
    expect(blocks[0].type).toBe('paragraph')
  })

  it('page v1 thiếu hẳn field blocks vẫn mở được — migrate chèn 1 paragraph rỗng', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, pages: [{ id: 'p1', title: 'Trang thiếu field' }] }))
    const doc = new Y.Doc()
    const n = await migrateLegacyIfNeeded(fakeWorkspace(doc))
    expect(n).toBe(1)
    const blocks = await readBackBlocks('p1')
    expect(blocks).toHaveLength(1)
    expect(blocks[0].type).toBe('paragraph')
  })

  it('phần tử null trong pages không làm chết migrate — các trang lành vẫn chuyển đúng', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        pages: [
          { id: 'p1', title: 'Trang một', blocks: [{ id: 'b1', type: 'paragraph', text: 'nội dung một' }] },
          null,
          { id: 'p3', title: 'Trang ba', blocks: [{ id: 'b3', type: 'paragraph', text: 'nội dung ba' }] },
        ],
      }),
    )
    const doc = new Y.Doc()
    const n = await migrateLegacyIfNeeded(fakeWorkspace(doc))
    expect(n).toBe(3)
    const metas = listPages(doc)
    expect(metas).toHaveLength(3)
    // trang giữa (từ null) vẫn có tiêu đề rỗng + 1 paragraph, không sập
    const middle = metas.find((m) => m.title === '')
    expect(middle).toBeDefined()
    const middleBlocks = await readBackBlocks(middle!.id)
    expect(middleBlocks).toHaveLength(1)
    // hai trang lành vẫn giữ đúng id + nội dung
    const p1Blocks = await readBackBlocks('p1')
    expect(blocksPlainText(p1Blocks)).toContain('nội dung một')
    const p3Blocks = await readBackBlocks('p3')
    expect(blocksPlainText(p3Blocks)).toContain('nội dung ba')
  })

  it('mở app trên dữ liệu v1 thật — đủ loại block, chuyển đúng nội dung, không console error', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        activePageId: 'p1',
        pages: [
          {
            id: 'p1',
            title: 'Trang hỗn hợp',
            blocks: [
              { id: 'b1', type: 'paragraph', text: 'đoạn văn' },
              { id: 'b2', type: 'heading', level: 2, text: 'tiêu đề' },
              { id: 'b3', type: 'todo', text: 'việc cần làm', checked: true },
              { id: 'b4', type: 'bulleted-list-item', text: 'mục danh sách' },
              { id: 'b5', type: 'quote', text: 'trích dẫn' },
              { id: 'b6', type: 'divider' },
              { id: 'b7', type: 'code', code: 'console.log(1)', language: 'javascript' },
              { id: 'b8', type: 'markdown', text: '# tiêu đề markdown' },
            ],
          },
        ],
      }),
    )
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const doc = new Y.Doc()
    const n = await migrateLegacyIfNeeded(fakeWorkspace(doc))
    expect(n).toBe(1)
    expect(getMigratedFrom(doc)).toBe('local-storage')

    const blocks = await readBackBlocks('p1')
    expect(blocks).toHaveLength(8)
    const text = blocksPlainText(blocks)
    expect(text).toContain('đoạn văn')
    expect(text).toContain('tiêu đề')
    expect(text).toContain('việc cần làm')
    expect(text).toContain('mục danh sách')
    expect(text).toContain('trích dẫn')
    expect(text).toContain('console.log(1)')
    expect(text).toContain('tiêu đề markdown')

    const heading = blocks.find((b) => b.type === 'heading')
    expect((heading?.props as { level?: number } | undefined)?.level).toBe(2)
    const todo = blocks.find((b) => b.type === 'checkListItem')
    expect((todo?.props as { checked?: boolean } | undefined)?.checked).toBe(true)

    expect(consoleError).not.toHaveBeenCalled()
    consoleError.mockRestore()
  })
})

// ---------------------------------------------------------------------------
// Hai lỗ an toàn thật trong đường migration: race và leak.
// ---------------------------------------------------------------------------
describe('migrateLegacyIfNeeded — race TOCTOU nhánh server-legacy', () => {
  it('2 lời gọi song song không nhân đôi trang — chỉ đúng 1 lần fetch/migrate thực sự chạy', async () => {
    localStorage.setItem('notion-test:sync', JSON.stringify({ apiKey: 'nk:leo:x', deviceId: 'd', deviceLabel: null }))
    let fetchCalls = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        fetchCalls += 1
        // Độ trễ mạng mô phỏng — mở đúng cửa sổ race giữa lúc kiểm tra
        // "workspace trống + chưa migrate" và lúc đánh dấu migratedFrom.
        await new Promise((resolve) => setTimeout(resolve, 10))
        return new Response(JSON.stringify({ state: legacyState, rev: 0, writerDeviceId: null }))
      }),
    )
    const doc = new Y.Doc()
    const [n1, n2] = await Promise.all([
      migrateLegacyIfNeeded(fakeWorkspace(doc)),
      migrateLegacyIfNeeded(fakeWorkspace(doc)),
    ])
    // Không quan tâm lời nào "thắng" — chỉ cần đúng MỘT lần migrate thực sự
    // chạy: fetch gọi đúng 1 lần, workspace có đúng 1 trang, không nhân đôi.
    expect(fetchCalls).toBe(1)
    expect(n1).toBe(1)
    expect(n2).toBe(1)
    expect(listPages(doc)).toHaveLength(1)
    const h = openDoc('page:p1')
    await h.whenLoaded
    const blocks = fragmentToBlocks(h.doc.getXmlFragment('document-store'))
    h.release()
    expect(blocks).toHaveLength(1) // không nhân đôi block trong fragment
    vi.unstubAllGlobals()
  })
})

describe('waitProviderSynced — dọn listener', () => {
  function fakeSyncedProvider() {
    const listeners = new Map<string, Set<(...args: unknown[]) => void>>()
    return {
      synced: false,
      on(event: string, fn: (...args: unknown[]) => void) {
        const set = listeners.get(event) ?? new Set()
        set.add(fn)
        listeners.set(event, set)
      },
      off(event: string, fn?: (...args: unknown[]) => void) {
        const set = listeners.get(event)
        if (set === undefined) return
        if (fn === undefined) set.clear()
        else set.delete(fn)
      },
      emit(event: string) {
        for (const fn of listeners.get(event) ?? []) fn()
      },
      listenerCount(event: string): number {
        return listeners.get(event)?.size ?? 0
      },
    }
  }

  it('provider synced sau khi đăng ký → gỡ listener ngay, không leak', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(legacyState))
    const provider = fakeSyncedProvider()
    const doc = new Y.Doc()
    const ws: CollabDoc = {
      name: 'workspace',
      doc,
      provider: provider as unknown as CollabDoc['provider'],
      whenLoaded: Promise.resolve(),
      release() {},
    }
    const migratePromise = migrateLegacyIfNeeded(ws)
    // Nhường vòng lặp sự kiện đủ lâu để waitProviderSynced kịp gọi provider.on()
    // trước khi ta bắn sự kiện 'synced' giả lập.
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(provider.listenerCount('synced')).toBe(1)
    provider.emit('synced')
    expect(provider.listenerCount('synced')).toBe(0) // off() chạy NGAY trong handler, đồng bộ
    const n = await migratePromise
    expect(n).toBe(1)
  })

  it('provider KHÔNG synced kịp trong SYNC_WAIT_MS → gỡ listener khi timeout, không migrate', async () => {
    vi.useFakeTimers()
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(legacyState))
      const provider = fakeSyncedProvider()
      const doc = new Y.Doc()
      const ws: CollabDoc = {
        name: 'workspace',
        doc,
        provider: provider as unknown as CollabDoc['provider'],
        whenLoaded: Promise.resolve(),
        release() {},
      }
      const migratePromise = migrateLegacyIfNeeded(ws)
      await vi.advanceTimersByTimeAsync(0)
      expect(provider.listenerCount('synced')).toBe(1)
      await vi.advanceTimersByTimeAsync(8_000)
      expect(provider.listenerCount('synced')).toBe(0) // timeout cũng phải off, không leak
      expect(await migratePromise).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('dữ liệu cũ chưa chuyển', () => {
  it('hasUnmigratedLegacy: true khi workspace CÓ trang + chưa marker + localStorage còn dữ liệu cũ', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(legacyState))
    const doc = new Y.Doc()
    upsertPageMeta(doc, { id: 'x', title: 'Đang dùng', order: 0, createdAt: '' })
    expect(hasUnmigratedLegacy(fakeWorkspace(doc))).toBe(true)
  })

  it('hasUnmigratedLegacy: false khi workspace trống / đã có marker / không có dữ liệu cũ', async () => {
    const trong = new Y.Doc()
    localStorage.setItem(STORAGE_KEY, JSON.stringify(legacyState))
    expect(hasUnmigratedLegacy(fakeWorkspace(trong))).toBe(false) // workspace trống → nhánh tự động lo

    const daMigrate = new Y.Doc()
    await migrateLegacyIfNeeded(fakeWorkspace(daMigrate)) // đặt marker + có trang
    expect(hasUnmigratedLegacy(fakeWorkspace(daMigrate))).toBe(false)

    localStorage.removeItem(STORAGE_KEY)
    const coTrang = new Y.Doc()
    upsertPageMeta(coTrang, { id: 'x', title: 'Đang dùng', order: 0, createdAt: '' })
    expect(hasUnmigratedLegacy(fakeWorkspace(coTrang))).toBe(false)
  })

  it('migrateLegacyAppend nối trang cũ vào CUỐI, không đụng trang đang có, đặt marker riêng', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(legacyState))
    const doc = new Y.Doc()
    upsertPageMeta(doc, { id: 'x', title: 'Đang dùng', order: 5, createdAt: '' })
    const n = await migrateLegacyAppend(fakeWorkspace(doc))
    expect(n).toBe(1)
    const pages = listPages(doc)
    expect(pages.map((p) => p.title)).toEqual(['Đang dùng', 'Trang cũ']) // order 5 < 6
    expect(pages[1].order).toBe(6)
    expect(getMigratedFrom(doc)).toBe('local-storage-append')
  })

  it('migrateLegacyAppend cấp id MỚI khi id cũ trùng trang đang có', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(legacyState)) // trang cũ id 'p1'
    const doc = new Y.Doc()
    upsertPageMeta(doc, { id: 'p1', title: 'Trang hiện tại trùng id', order: 0, createdAt: '' })

    // `page:p1` là doc dùng chung tên với id cũ, có thể còn dữ liệu sót lại từ
    // test KHÁC trong cùng file (module docManager cache Y.Doc theo tên, không
    // tự dọn giữa các test) — ghi marker RIÊNG của chính test này trước khi
    // migrate để phép so sánh "trước/sau" không phụ thuộc trạng thái sẵn có.
    const markerBlocks: Block[] = [
      {
        id: 'existing-marker',
        type: 'paragraph',
        props: {},
        content: [{ type: 'text', text: 'nội dung hiện tại của trang', styles: {} }],
        children: [],
      } as unknown as Block,
    ]
    const hMarker = openDoc('page:p1')
    await hMarker.whenLoaded
    blocksIntoFragment(markerBlocks, hMarker.doc.getXmlFragment('document-store'))
    hMarker.release()

    await migrateLegacyAppend(fakeWorkspace(doc))
    const pages = listPages(doc)
    expect(pages).toHaveLength(2)
    expect(pages.find((p) => p.id === 'p1')?.title).toBe('Trang hiện tại trùng id') // không bị ghi đè
    const newPage = pages.find((p) => p.title === 'Trang cũ')
    expect(newPage?.id).not.toBe('p1')

    // Lưới an toàn: nội dung (blocks) của trang legacy phải thật sự nằm ở doc
    // id MỚI — không phải chỉ meta đổi id còn nội dung vẫn ghi nhầm vào
    // `page:p1` (doc của trang hiện có, dùng chung tên với id cũ 'p1').
    const hNew = openDoc(`page:${newPage!.id}`)
    await hNew.whenLoaded
    const newBlocks = fragmentToBlocks(hNew.doc.getXmlFragment('document-store'))
    hNew.release()
    expect(blocksPlainText(newBlocks)).toContain('nội dung cũ')

    // Doc của trang hiện có ('page:p1') vẫn còn NGUYÊN marker, không bị nội
    // dung legacy ghi đè hay tràn vào.
    const hExisting = openDoc('page:p1')
    await hExisting.whenLoaded
    const existingBlocks = fragmentToBlocks(hExisting.doc.getXmlFragment('document-store'))
    hExisting.release()
    expect(blocksPlainText(existingBlocks)).toContain('nội dung hiện tại của trang')
    expect(blocksPlainText(existingBlocks)).not.toContain('nội dung cũ')
  })
})
