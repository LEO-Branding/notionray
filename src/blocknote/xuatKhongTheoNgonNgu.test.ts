import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { HEADING_LONG_TIENG_XUAT } from './chuXuat'
import { napNgonNgu } from '../i18n/dich'
import { dungNgonNgu } from '../test/ngonNgu'
import { xuatTatCa } from '../test/xuat'
import { clearPageLinkContext, setPageLinkContext } from './pageLinkBridge'
import { serializeQuestion, EMPTY_QUESTION } from './blocks/form/formModel'
import { serializeQuote, EMPTY_QUOTE } from './blocks/quoteTable/quoteModel'
import { serializeProgress } from './blocks/progressTable/progressModel'
import { serializeHero } from './blocks/doc/docHeroModel'
import { ghiPrompt } from './blocks/prompt/promptModel'
import type { PartialBlock } from './schema'

// Nội dung xuất (markdown, external HTML) là hợp đồng dữ liệu với agent và blog: đổi ngôn ngữ giao
// diện không được đổi một byte, và không được lọt tên khoá catalog. Fixture phủ mọi block tuỳ biến
// trừ youtube/dubtrack, kèm các ca có chuỗi xuất thật (trang không tên, câu check, câu trống...).

const cauHoi = (id: string, patch: object) => ({
  id,
  type: 'formQuestion',
  props: { data: serializeQuestion({ ...EMPTY_QUESTION, ...patch }) },
})

const bangCongThuc = (text: string) => ({
  id: 'bang',
  type: 'table',
  props: {},
  content: { type: 'tableContent', rows: [{ cells: [[{ type: 'text', text, styles: {} }]] }] },
  children: [],
})

function fixtureDayDu(coCauHoiChuaTraLoi: boolean): PartialBlock[] {
  return [
    { type: 'codeBlock', props: { language: 'ts' }, content: 'const a = 1' },
    { type: 'mermaid', props: { source: 'graph TD;\n  A-->B;' } },
    { type: 'chart', props: { source: '{"type":"bar","labels":["A","B"]}' } },
    {
      type: 'prompt',
      props: { source: ghiPrompt({ tieuDe: 'Ảnh mẫu', loai: 'anh', prompt: 'Một con mèo', anh: '', anhMo: '', the: ['nhom', '16:9'], nguon: '', moHinh: '' }) },
    },
    { type: 'promptluoi', props: { source: '{}' } },
    cauHoi('q1', { key: 'Hạn', prompt: 'Hạn chốt', kind: 'date', answer: ['2026-08-20'] }),
    cauHoi('q2', { key: 'Đồng ý', prompt: 'Bạn đồng ý?', kind: 'check', answer: ['1'] }),
    cauHoi('q3', { key: '', prompt: '', kind: 'text', answer: ['x'] }),
    ...(coCauHoiChuaTraLoi ? [cauHoi('q4', { key: 'Ràng buộc', prompt: 'Ràng buộc là gì?', kind: 'text' })] : []),
    { id: 's1', type: 'formSummary', props: { data: JSON.stringify({ title: 'Tổng hợp' }) } },
    { type: 'quoteTable', props: { data: serializeQuote(EMPTY_QUOTE) } },
    {
      type: 'progressTable',
      props: {
        data: serializeProgress({
          milestones: [
            {
              id: 'm1',
              name: 'Giai đoạn 1',
              collapsed: false,
              tasks: [{ id: 't1', name: 'Việc', owner: 'A', status: 'doing', priority: 'high', due: '2026-08-20', percent: 40 }],
            },
          ],
        }),
      },
    },
    { type: 'callout', props: { tone: 'info' }, content: 'Một ghi chú' },
    { type: 'callout', props: { tone: 'ok' }, content: 'Kết quả tốt' },
    { type: 'callout', props: { tone: 'warn' }, content: 'Cẩn thận' },
    { type: 'docHero', props: { data: serializeHero({ description: 'Bản đặc tả v1', badges: ['Web', 'API'] } as never) } },
    { type: 'docTag', props: { text: 'Nhóm chức năng' } },
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Xem ', styles: {} },
        { type: 'pageLink', props: { pageId: 'trang-rong' } },
        { type: 'text', text: ' và ', styles: {} },
        { type: 'pageLink', props: { pageId: 'khong-co' } },
      ],
    },
    bangCongThuc('=SUM('),
  ] as unknown as PartialBlock[]
}

const FIXTURE_TRONG = [
  { id: 's1', type: 'formSummary', props: { data: '' } },
] as unknown as PartialBlock[]

beforeEach(() => {
  setPageLinkContext({
    getPages: () => [{ id: 'trang-rong', title: '' }],
    subscribe: () => () => {},
    navigate: () => {},
  })
})

afterEach(async () => {
  clearPageLinkContext()
  await dungNgonNgu('vi')
})

async function baTrangThai(blocks: PartialBlock[]) {
  await dungNgonNgu('vi')
  const vi = await xuatTatCa(blocks)
  await dungNgonNgu('en')
  const en = await xuatTatCa(blocks)
  // Kho rỗng giống server headless: không vùng nào được nạp.
  await napNgonNgu('en', {})
  const trong = await xuatTatCa(blocks)
  return { vi, en, trong }
}

describe('nội dung xuất không đổi theo ngôn ngữ giao diện', () => {
  it.each([
    ['mọi block, còn câu chưa trả lời', fixtureDayDu(true)],
    ['mọi block, đã trả lời hết', fixtureDayDu(false)],
    ['khối tổng hợp không có câu hỏi nào', FIXTURE_TRONG],
  ])('%s: vi, en và kho rỗng cho cùng một chuỗi, không lọt tên khoá', async (_ten, blocks) => {
    const { vi, en, trong } = await baTrangThai(blocks)
    expect(en).toBe(vi)
    expect(trong).toBe(vi)
    expect(vi).not.toMatch(/\beditor\.[a-zA-Z]/)
  })

  it('bản vi giữ đúng các chuỗi xuất tiếng Việt hiện có', async () => {
    await dungNgonNgu('vi')
    const ra = await xuatTatCa(fixtureDayDu(true))
    const [markdown, html] = ra.split('\n<!--html-->\n')
    expect(markdown).toMatchInlineSnapshot(`
      "\`\`\`ts
      const a = 1
      \`\`\`

      \`\`\`mermaid
      graph TD;
        A-->B;
      \`\`\`

      \`\`\`chart
      {"type":"bar","labels":["A","B"]}
      \`\`\`

      \`\`\`prompt
      {"tieuDe":"Ảnh mẫu","loai":"anh","prompt":"Một con mèo","anh":"","anhMo":"","the":["nhom","16:9"],"nguon":"","moHinh":""}
      \`\`\`

      \`\`\`promptluoi
      {}
      \`\`\`

      **Hạn chốt**

      20/08/2026

      **Bạn đồng ý?**

      Có

      **Câu hỏi chưa đặt tên**

      x

      **Ràng buộc là gì?**

      Chưa trả lời

      ## Tổng hợp

      Đã trả lời 3/4 câu · 1 câu còn trống

      - **Hạn:** 20/08/2026
      - **Đồng ý:** Có
      - **Câu hỏi chưa đặt tên:**
        > x

      ⚠ Chưa trả lời: Ràng buộc

      [Bảng báo giá — xem bản đầy đủ trên web]

      [Bảng theo dõi tiến độ — xem bản đầy đủ trên web]

      :::callout{tone=info}

      Một ghi chú

      :::

      :::callout{tone=ok}

      Kết quả tốt

      :::

      :::callout{tone=warn}

      Cẩn thận

      :::

      Bản đặc tả v1

      Web · API

      **Nhóm chức năng**

      Xem [Trang không tên](?page=trang-rong) và [khong-co](?page=khong-co)

      |            |
      | ---------- |
      | #CT        |
      "
    `)
    for (const chu of ['Trang không tên', 'Chưa trả lời', '[Bảng báo giá — xem bản đầy đủ trên web]']) {
      expect(html).toContain(chu)
    }
  })
})

// chuyenDoiHeadless xoá heading này khi lồng tiếng lại; server tự viết heading bằng chữ (hai tsconfig
// không import chéo được). Lệch một bên là mỗi lần lồng tiếng lại để thêm một heading trùng.
describe('HEADING_LONG_TIENG_XUAT', () => {
  it('khớp heading mà server/src/agentTasks.ts chèn trước khối dubtrack', () => {
    const nguon = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../server/src/agentTasks.ts'), 'utf8')
    expect(nguon).toContain(`'## ${HEADING_LONG_TIENG_XUAT}\\n`)
  })
})
