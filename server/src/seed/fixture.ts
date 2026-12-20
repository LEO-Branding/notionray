// server/src/seed/fixture.ts
//
// Static data for the seed command (harness-spec Level 4, contracts/behaviour.md
// §1): 20 wiki pages + 1 form page + 2 public links + 3 form responses. The
// markdown content is deliberately REAL, not placeholder — the behaviour scenarios
// read it for real (titles, tree, internal links, varied blocks).
//
// `SEED_VERSION` bumps whenever the seed's shape changes (pages added/removed,
// ids changed) — `marker.ts` uses it to tell "this exact version was seeded"
// apart from "an older seed".

import type { CauHoiSnapshot } from '../db.js'

/** Bump when TRANG_SEED/TRANG_FORM/LINK_SEED/PHAN_HOI_SEED change shape. */
export const SEED_VERSION = '2026-09-19.1'

/** Default userId for the CLI (`server/src/seed.ts`) when `HARNESS_SEED_USER_ID` is not passed. */
export const USER_ID_MAC_DINH = 'notion-review'

/** Default email written for the seed user when `HARNESS_SEED_EMAIL` is not passed. */
export const EMAIL_SEED_MAC_DINH = 'notion-review@example.com'

export interface TrangSeed {
  id: string
  title: string
  icon?: string
  parentId?: string
  markdown: string
}

/**
 * 20 pages, shallow tree: seed-p02..seed-p05 are children of seed-p01 (the root
 * page that gets published — feeds the public tree in S04); seed-p11/seed-p12
 * are children of seed-p10 (NOT children of seed-p01 — S04 confirms this page
 * is not exposed publicly). The rest are standalone root pages.
 *
 * Together, the markdown covers: H1/H2/H3, bold/italic/inline code, bullet/
 * numbered/checklist, a 3×3 GFM table, a ```ts code block, blockquote, hr, an
 * external link, and an internal `?page=seed-p02` link on at least 3 pages
 * (seed-p01, seed-p09, seed-p10).
 */
export const TRANG_SEED: readonly TrangSeed[] = [
  {
    id: 'seed-p01',
    title: 'Trang công khai seed',
    markdown: [
      '# Trang công khai seed',
      '',
      'Đây là **trang gốc** của seed test, dùng để dựng cây công khai cho scenario S04.',
      '',
      'Xem thêm [Kế hoạch](?page=seed-p02) — đoạn văn này có `code inline` để phủ định dạng chữ.',
    ].join('\n'),
  },
  {
    id: 'seed-p02',
    title: 'Kế hoạch',
    parentId: 'seed-p01',
    markdown: [
      '## Kế hoạch seed',
      '',
      'Danh sách việc cần làm:',
      '',
      '- Chuẩn bị fixture',
      '- Viết test chaySeed',
      '- Chạy CI',
      '',
      'Tham khảo thêm tại [tài liệu Postgres](https://www.postgresql.org/docs/).',
    ].join('\n'),
  },
  {
    id: 'seed-p03',
    title: 'Ghi chú nhanh',
    parentId: 'seed-p01',
    markdown: [
      '### Ghi chú nhanh',
      '',
      '1. Bước một',
      '2. Bước hai',
      '3. Bước ba',
      '',
      'Đoạn văn có _in nghiêng_ để phủ định dạng chữ.',
    ].join('\n'),
  },
  {
    id: 'seed-p04',
    title: 'Việc cần làm',
    parentId: 'seed-p01',
    markdown: [
      '# Việc cần làm',
      '',
      '- [ ] Viết fixture',
      '- [ ] Viết marker',
      '- [x] Đọc brief',
      '',
      'Còn vài việc chưa xong.',
    ].join('\n'),
  },
  {
    id: 'seed-p05',
    title: 'Bảng dữ liệu seed',
    parentId: 'seed-p01',
    markdown: [
      '## Bảng dữ liệu seed',
      '',
      '| Tên | Vai trò | Trạng thái |',
      '| --- | --- | --- |',
      '| An | Chủ | Xong |',
      '| Bình | Khách | Đang chờ |',
      '| Chi | Khách | Đã nộp |',
      '',
      'Bảng 3×3 phủ cú pháp bảng GFM.',
    ].join('\n'),
  },
  {
    id: 'seed-p06',
    title: 'Mã nguồn mẫu',
    markdown: [
      '# Mã nguồn mẫu',
      '',
      '```ts',
      'export function chao(ten: string): string {',
      '  return `Chào ${ten}`',
      '}',
      '```',
      '',
      'Đoạn code TypeScript ở trên minh hoạ khối code có ngôn ngữ.',
    ].join('\n'),
  },
  {
    id: 'seed-p07',
    title: 'Trích dẫn',
    markdown: [
      '## Trích dẫn',
      '',
      '> Dữ liệu seed không phải dữ liệu thật — đừng lo lắng khi xoá.',
      '',
      'Một đoạn văn thường theo sau trích dẫn.',
    ].join('\n'),
  },
  {
    id: 'seed-p08',
    title: 'Phân cách nội dung',
    markdown: [
      '# Phân cách nội dung',
      '',
      'Đoạn văn phía trên.',
      '',
      '---',
      '',
      'Đoạn văn phía dưới đường phân cách.',
    ].join('\n'),
  },
  {
    id: 'seed-p09',
    title: 'Liên kết chéo',
    markdown: [
      '## Liên kết chéo',
      '',
      'Trang này trỏ ngược lại [Kế hoạch](?page=seed-p02) để phủ backlinks.',
      '',
      'Ngoài ra tham khảo [MDN](https://developer.mozilla.org).',
    ].join('\n'),
  },
  {
    id: 'seed-p10',
    title: 'Trang riêng seed',
    markdown: [
      '# Trang riêng seed',
      '',
      'Trang này **không** nằm trong cây công khai — dùng cho scenario S04 (kiểm tra ẩn).',
      '',
      'Có nhắc [Kế hoạch](?page=seed-p02) để phủ liên kết nội bộ ở nhánh riêng.',
    ].join('\n'),
  },
  {
    id: 'seed-p11',
    title: 'Con của trang riêng',
    parentId: 'seed-p10',
    markdown: [
      '## Con của trang riêng',
      '',
      'Nội dung đơn giản của trang con thứ nhất.',
      '',
      '- Mục một',
      '- Mục hai',
    ].join('\n'),
  },
  {
    id: 'seed-p12',
    title: 'Con thứ hai',
    parentId: 'seed-p10',
    markdown: [
      '### Con thứ hai',
      '',
      'Một đoạn văn có `mã inline` và **chữ đậm**.',
    ].join('\n'),
  },
  {
    id: 'seed-p13',
    title: 'Lịch làm việc',
    markdown: [
      '# Lịch làm việc',
      '',
      'Thứ Hai: họp sync. Thứ Tư: review PR. Thứ Sáu: demo tuần.',
      '',
      'Không có mục đặc biệt nào khác trong tuần này.',
    ].join('\n'),
  },
  {
    id: 'seed-p14',
    title: 'Câu hỏi thường gặp',
    markdown: [
      '## Câu hỏi thường gặp',
      '',
      '**Seed này có xoá được không?** Có, xoá tự do vì đây là dữ liệu giả.',
      '',
      '**Seed chạy khi nào?** Chỉ khi server đang tắt.',
    ].join('\n'),
  },
  {
    id: 'seed-p15',
    title: 'Quy trình duyệt bài',
    markdown: [
      '### Quy trình duyệt bài',
      '',
      '1. Tác giả viết bản nháp',
      '2. Reviewer góp ý',
      '3. Xuất bản',
      '',
      'Bước cuối cần xác nhận tay.',
    ].join('\n'),
  },
  {
    id: 'seed-p16',
    title: 'Thuật ngữ',
    markdown: [
      '# Thuật ngữ',
      '',
      '- CRDT: cấu trúc dữ liệu hội tụ',
      '- Y.Doc: tài liệu Yjs',
      '- Harness: bộ khung kiểm định',
      '',
      'Xem thêm tài liệu nội bộ nếu cần.',
    ].join('\n'),
  },
  {
    id: 'seed-p17',
    title: 'Nhật ký thay đổi',
    markdown: [
      '## Nhật ký thay đổi',
      '',
      '- 2026-09-17: khởi tạo seed Level 4',
      '- 2026-09-16: hoàn tất panel Chia sẻ',
      '',
      'Không có gì khác đáng chú ý.',
    ].join('\n'),
  },
  {
    id: 'seed-p18',
    title: 'Mẫu báo giá seed',
    markdown: [
      '# Mẫu báo giá seed',
      '',
      'Đơn giá dịch vụ demo: 100.000đ / giờ.',
      '',
      'Liên hệ qua email để biết chi tiết.',
    ].join('\n'),
  },
  {
    id: 'seed-p19',
    title: 'Ghi chú họp',
    markdown: [
      '## Ghi chú họp',
      '',
      'Chốt seed version `2026-09-17.1`.',
      '',
      'Việc kế tiếp: viết scenario S01-S08.',
    ].join('\n'),
  },
  {
    id: 'seed-p20',
    title: 'Trang cuối cùng',
    markdown: [
      '### Trang cuối cùng',
      '',
      'Trang này chỉ có một đoạn văn ngắn để khép seed lại.',
    ].join('\n'),
  },
]

/**
 * What a `formQuestion` block stores in `props.data`: the server's `CauHoiSnapshot`
 * plus the answer fields the server strips on submit. Tied to `CauHoiSnapshot`
 * so a field added there is a compile error here, not a runtime surprise in S08.
 */
export type DuLieuCauHoiSeed = Omit<CauHoiSnapshot, 'blockId'> & { answer: string[]; note: string }
export interface CauHoiSeed { blockId: string; data: DuLieuCauHoiSeed }

// `blockId` marked `as const` per entry (not on the whole object — `options`
// must stay a mutable `{id,label}[]` for `DuLieuCauHoiSeed`, and `as const` on
// the outer literal would make it readonly, same reason PHAN_HOI_SEED below
// avoids a blanket `as const`). `satisfies` checks the shape without widening
// the blockId literals back to `string`.
export const TRANG_FORM = {
  id: 'seed-form',
  title: 'Khảo sát seed',
  cauHoi: [
    { blockId: 'seed-q1' as const, data: { key: 'ho_ten', prompt: 'Họ tên của bạn?', kind: 'text', options: [], answer: [], note: '', unit: '', scaleMax: 5, batBuoc: true } },
    { blockId: 'seed-q2' as const, data: { key: 'muc_do', prompt: 'Mức độ hài lòng', kind: 'scale', options: [], answer: [], note: '', unit: '', scaleMax: 5, batBuoc: false } },
    { blockId: 'seed-q3' as const, data: { key: 'kenh', prompt: 'Bạn biết đến qua kênh nào?', kind: 'single', options: [{ id: 'o1', label: 'Bạn bè' }, { id: 'o2', label: 'Mạng xã hội' }, { id: 'o3', label: 'Khác' }], answer: [], note: '', unit: '', scaleMax: 5, batBuoc: false } },
  ],
} satisfies { id: string; title: string; cauHoi: readonly CauHoiSeed[] }

/** Literal union of the form's block ids, derived from TRANG_FORM itself — keeps
 *  PHAN_HOI_SEED[].traLoi keys tied to TRANG_FORM.cauHoi[].blockId at the type
 *  level: a typo or a renamed question id is a compile error, not a silently
 *  dropped answer in S06/S08. */
export type CauHoiBlockId = (typeof TRANG_FORM)['cauHoi'][number]['blockId']

export const LINK_SEED = [
  { slug: 'seed-trang-cong-khai', pageId: 'seed-p01', title: 'Trang công khai seed', cheDo: 'trang' },
  { slug: 'seed-form', pageId: 'seed-form', title: 'Khảo sát seed', cheDo: 'form' },
] as const

// `Partial`: `seed-q2` is not `batBuoc` (TRANG_FORM.cauHoi above), so a real
// response is allowed to leave it out entirely — a seed fixture that forces
// every key present (old `Record<CauHoiBlockId, string[]>`) could never
// represent that case.
export interface PhanHoiSeed { id: string; ten: string; email: string; traLoi: Partial<Record<CauHoiBlockId, string[]>> }
// No `as const` on PHAN_HOI_SEED itself: `insertPhanHoi` wants a mutable
// `Record<string, string[]>`, and a readonly tuple would not be assignable
// (tsc -p tsconfig.build.json would error).
export const PHAN_HOI_SEED: readonly PhanHoiSeed[] = [
  { id: 'seed-ph-01', ten: 'Nguyễn Văn A', email: 'a@example.com', traLoi: { 'seed-q1': ['Nguyễn Văn A'], 'seed-q2': ['4'], 'seed-q3': ['o1'] } },
  // seed-q2 left blank on purpose (optional, batBuoc: false) — exercises the path above.
  { id: 'seed-ph-02', ten: 'Trần Thị B', email: 'b@example.com', traLoi: { 'seed-q1': ['Trần Thị B'], 'seed-q3': ['o2'] } },
  { id: 'seed-ph-03', ten: 'Lê C', email: 'c@example.com', traLoi: { 'seed-q1': ['Lê C'], 'seed-q2': ['3'], 'seed-q3': ['o3'] } },
]
