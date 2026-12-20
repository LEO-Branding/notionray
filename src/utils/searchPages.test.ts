import { describe, expect, it } from 'vitest'
import type { Page } from '../models/types'
import { extractPageText, normalizeForSearch, preparePages, searchPages, searchPrepared } from './searchPages'

// Block tối giản đúng shape BlockNote: content là mảng inline {type:'text',text}.
function page(id: string, title: string, texts: string[] = []): Page {
  return {
    id,
    title,
    blocks: texts.map((text, i) => ({
      id: `${id}-b${i}`,
      type: 'paragraph',
      props: {},
      content: [{ type: 'text', text, styles: {} }],
      children: [],
    })) as unknown as Page['blocks'],
  }
}

describe('normalizeForSearch', () => {
  it('bỏ dấu + lowercase: "Báo Cáo" → "bao cao"', () => {
    expect(normalizeForSearch('Báo Cáo')).toBe('bao cao')
  })
  it('map đ/Đ → d (NFD không tách được chữ đ)', () => {
    expect(normalizeForSearch('Đường đi')).toBe('duong di')
  })
})

describe('extractPageText', () => {
  it('gom text từ mọi block, cả children lồng nhau', () => {
    const p = page('a', 'A', ['dòng một'])
    ;(p.blocks[0] as { children: unknown[] }).children = [
      { id: 'c1', type: 'paragraph', props: {}, content: [{ type: 'text', text: 'con lồng', styles: {} }], children: [] },
    ]
    expect(extractPageText(p)).toContain('dòng một')
    expect(extractPageText(p)).toContain('con lồng')
  })
  it('KHÔNG gom props (source của mermaid/chart không phải văn bản)', () => {
    const p = page('a', 'A')
    p.blocks = [
      { id: 'm', type: 'mermaid', props: { source: 'flowchart TD' }, content: undefined, children: [] },
    ] as unknown as Page['blocks']
    expect(extractPageText(p)).not.toContain('flowchart')
  })
  it('gom text trong bảng — ô dạng object {type:"tableCell", content:[...]} (BlockNote 0.52.1)', () => {
    const p = page('a', 'A')
    p.blocks = [
      {
        id: 't1',
        type: 'table',
        props: {},
        content: {
          type: 'tableContent',
          rows: [
            {
              cells: [
                { type: 'tableCell', props: {}, content: [{ type: 'text', text: 'ô bảng', styles: {} }] },
              ],
            },
          ],
        },
        children: [],
      },
    ] as unknown as Page['blocks']
    expect(extractPageText(p)).toContain('ô bảng')
  })
  it('gom text trong bảng — ô dạng mảng inline cũ {cells: [[...]]} vẫn được phủ', () => {
    const p = page('a', 'A')
    p.blocks = [
      {
        id: 't2',
        type: 'table',
        props: {},
        content: {
          type: 'tableContent',
          rows: [{ cells: [[{ type: 'text', text: 'ô bảng cũ', styles: {} }]] }],
        },
        children: [],
      },
    ] as unknown as Page['blocks']
    expect(extractPageText(p)).toContain('ô bảng cũ')
  })
})

describe('searchPages', () => {
  const pages = [
    page('p1', 'Kế hoạch Q3', ['nộp báo cáo trước thứ sáu']),
    page('p2', 'Ghi chú họp', ['bàn về báo cáo tài chính']),
    page('p3', 'Báo cáo tổng', ['nội dung khác hẳn']),
  ]
  it('query rỗng / toàn khoảng trắng → không kết quả', () => {
    expect(searchPages(pages, '')).toEqual([])
    expect(searchPages(pages, '   ')).toEqual([])
  })
  it('khớp không dấu trên CẢ tiêu đề lẫn thân', () => {
    const hits = searchPages(pages, 'bao cao')
    expect(hits.map((h) => h.pageId).sort()).toEqual(['p1', 'p2', 'p3'])
  })
  it('nhiều từ là AND: "bao cao tai chinh" chỉ khớp p2', () => {
    expect(searchPages(pages, 'bao cao tai chinh').map((h) => h.pageId)).toEqual(['p2'])
  })
  it('khớp tiêu đề xếp trước khớp thân', () => {
    const hits = searchPages(pages, 'bao cao')
    expect(hits[0].pageId).toBe('p3')
    expect(hits[0].titleMatched).toBe(true)
  })
  it('snippet chứa vùng khớp; tọa độ highlight trỏ đúng TERM khớp sớm nhất', () => {
    const hit = searchPages(pages, 'bao cao')!.find((h) => h.pageId === 'p1')!
    expect(hit.snippet).toContain('báo cáo')
    // Highlight phủ MỘT term (xem doc SearchHit): với query 'bao cao' trên thân
    // 'nộp báo cáo trước thứ sáu', term sớm nhất là 'bao' tại vị trí của 'báo'.
    expect(hit.snippet.slice(hit.matchStart, hit.matchStart + hit.matchLength)).toBe('báo')
  })
  it('chỉ khớp tiêu đề (không khớp thân) → snippet rỗng, không có tọa độ highlight', () => {
    // p3: 'Báo cáo tổng' / thân 'nội dung khác hẳn' — query chỉ khớp tiêu đề.
    const hit = searchPages(pages, 'bao cao')!.find((h) => h.pageId === 'p3')!
    expect(hit.titleMatched).toBe(true)
    expect(hit.snippet).toBe('')
    expect(hit.matchStart).toBe(-1)
    expect(hit.matchLength).toBe(0)
  })
  it('snippet bị cắt ở CẢ hai đầu khi vùng khớp nằm giữa thân dài → có "…" và tọa độ highlight vẫn trỏ đúng từ', () => {
    const before = 'a'.repeat(100)
    const after = 'b'.repeat(120)
    const longBody = `${before} tài liệu chứa từ khóa quan trọng ở giữa ${after}`
    const longPages = [page('long1', 'Tài liệu dài', [longBody])]
    const hit = searchPages(longPages, 'khoa')[0]
    expect(hit.snippet.startsWith('…')).toBe(true)
    expect(hit.snippet.endsWith('…')).toBe(true)
    expect(hit.snippet.slice(hit.matchStart, hit.matchStart + hit.matchLength)).toBe('khóa')
  })
  it('searchPrepared(preparePages(pages), q) cho kết quả giống hệt searchPages(pages, q)', () => {
    expect(searchPrepared(preparePages(pages), 'bao cao tai chinh')).toEqual(searchPages(pages, 'bao cao tai chinh'))
  })
})
