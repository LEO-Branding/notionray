import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from './app.js'
import { loadConfig } from './config.js'
import type { Db } from './db.js'
import { createKeyDb } from './keyAuth.js'
// Import XUYÊN dự án (server → app) là CHỦ ĐÍCH của test này: nó khoá đúng cái
// giao kèo mà không file nào khác kiểm được — bytes server trả về từ đĩa vẫn
// phải qua nổi validator thật của client. Mock một trong hai đầu là
// bỏ mất chính chỗ hai bên có thể lệch nhau.
//
// `@ts-expect-error` là GIÁ PHẢI TRẢ để test của server được typecheck, và
// nó KHÔNG làm mất gì so với việc không typecheck. Lý do: hai dự án dùng hai
// `moduleResolution` khác nhau — server chạy `nodenext` (import phải có đuôi
// `.js`), app dùng `bundler` (không đuôi). Thêm `.js` vào đây thì `tsc` resolve
// được sang app và kéo NGUYÊN cây import của app vào chương trình server, nơi
// mọi import không-đuôi của app lập tức thành TS2835 — đã đo: một dòng sửa
// thành ~40 lỗi. Để không đuôi thì TS coi module là không resolve được: đúng
// bằng khi symbol import chéo là `any` (không có gì kiểm), chỉ khác là nó im
// lặng có chủ đích thay vì làm đỏ cả gate. Phần
// CÒN LẠI của file vẫn được typecheck đầy đủ — đó mới là thứ cần typecheck.
//
// Directive tự đỏ nếu lỗi biến mất, nên ngày nào hai dự án về chung một
// resolution thì nó sẽ nhắc gỡ, không âm thầm nằm lại.
// @ts-expect-error — xem khối comment ngay trên
import { parseImportedState } from '../../src/persistence/storage'

const ssoGia = async (): Promise<never> => {
  throw new Error('test này không đi qua SSO')
}

/** Fake Db tối giản — route dùng ở đây chỉ cần verify key qua bearer. */
function fakeDb(): Db {
  const rows: { username: string; hash: string }[] = []
  // Khai `Pick<Db, …>` TRƯỚC rồi mới cast, chứ không cast thẳng object literal:
  // cast thẳng thì tham số của mỗi method là implicit `any` và lệch chữ ký với
  // `Db` không có gì bắt. Khai kiểu ở đây vừa cho tham số kiểu thật, vừa biến
  // chính fake này thành một lưới đối chiếu với interface `Db`.
  const db: Pick<Db, 'hasApiKey' | 'insertApiKey'> = {
    async hasApiKey(u, h) {
      return rows.some((r) => r.username === u && r.hash === h)
    },
    async insertApiKey(u, _id, h) {
      rows.push({ username: u, hash: h })
    },
  }
  return db as unknown as Db
}

let dir: string
let db: Db
let key: string

function taoApp() {
  const config = loadConfig({
    BASE_URL: 'https://notes.example.com',
    SSO_JWKS_URL: 'https://id.example.com/api/auth/jwks',
    SSO_ISSUER: 'https://id.example.com',
    SSO_AUDIENCE: 'https://id.example.com',
    DATA_DIR: dir,
    DATABASE_URL: 'postgres://unused',
    PUBLIC_SHELL_PATH: './public.html',
  })
  return buildApp({ db, config, xacMinhDangNhap: ssoGia, telegram: null })
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'nt-contract-'))
  db = fakeDb()
  key = (await createKeyDb(db, 'leo', 'test', new Date())).key
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const doan = (text: string) => [{ type: 'text', text, styles: {} }]

/**
 * State "đủ nặng": mỗi loại block mà app thật sự sinh ra, tiếng Việt có dấu,
 * style trên inline content, và list lồng children. Bất cứ chỗ nào server làm
 * rơi rụng (chuẩn hoá JSON, mất unicode, phẳng hoá children) sẽ lộ ra ở
 * deep-equal cuối bài.
 */
const stateThat = {
  version: 2,
  activePageId: 'trang-1',
  pages: [
    {
      id: 'trang-1',
      title: 'Ghi chú tiếng Việt — đủ dấu, đủ kiểu',
      blocks: [
        {
          id: 'b-doan',
          type: 'paragraph',
          props: { backgroundColor: 'blue', textColor: 'red', textAlignment: 'center' },
          content: [
            { type: 'text', text: 'Đoạn văn ', styles: {} },
            { type: 'text', text: 'in đậm nghiêng', styles: { bold: true, italic: true } },
            { type: 'text', text: ' và gạch chân “nháy kép”.', styles: { underline: true } },
          ],
          children: [],
        },
        {
          id: 'b-tieu-de',
          type: 'heading',
          props: {
            backgroundColor: 'default',
            textColor: 'default',
            textAlignment: 'left',
            level: 2,
          },
          content: doan('Tiêu đề mức hai'),
          children: [],
        },
        {
          id: 'b-viec',
          type: 'checkListItem',
          props: {
            backgroundColor: 'default',
            textColor: 'default',
            textAlignment: 'left',
            checked: true,
          },
          content: doan('Việc đã xong ✅'),
          children: [],
        },
        {
          id: 'b-ma',
          type: 'codeBlock',
          props: { language: 'typescript' },
          content: doan('const chao = "Xin chào, thế giới!"\nconsole.log(chao)'),
          children: [],
        },
        {
          id: 'b-mermaid',
          type: 'mermaid',
          props: {
            source: 'graph TD\n  A[Máy A] -->|đồng bộ| B[Máy B]\n  B --> C[Ổ đĩa]',
          },
          content: undefined,
          children: [],
        },
        {
          id: 'b-chart',
          type: 'chart',
          props: {
            source: JSON.stringify({
              type: 'bar',
              data: { labels: ['Một', 'Hai', 'Ba'], datasets: [{ data: [1, 2, 3] }] },
            }),
          },
          content: undefined,
          children: [],
        },
        {
          id: 'b-danh-sach',
          type: 'bulletListItem',
          props: { backgroundColor: 'default', textColor: 'default', textAlignment: 'left' },
          content: doan('Mục cha'),
          children: [
            {
              id: 'b-con-1',
              type: 'bulletListItem',
              props: { backgroundColor: 'default', textColor: 'default', textAlignment: 'left' },
              content: doan('Mục con thứ nhất'),
              children: [],
            },
            {
              id: 'b-con-2',
              type: 'numberedListItem',
              props: {
                backgroundColor: 'default',
                textColor: 'default',
                textAlignment: 'left',
                start: 1,
              },
              content: doan('Mục con đánh số'),
              children: [],
            },
          ],
        },
      ],
    },
    {
      id: 'trang-2',
      title: 'Trang thứ hai',
      // Đúng MỘT block: trang rỗng bị normalizeState cấp một paragraph mặc
      // định (id ngẫu nhiên) — hành vi đúng của app, nhưng nó làm deep-equal
      // vô nghĩa nên ca này không dùng trang rỗng.
      blocks: [
        {
          id: 'b-trang-2',
          type: 'paragraph',
          props: { backgroundColor: 'default', textColor: 'default', textAlignment: 'left' },
          content: doan('Nội dung trang thứ hai'),
          children: [],
        },
      ],
    },
  ],
}

describe('contract client ⇄ server (đường legacy chỉ-đọc)', () => {
  // Client ghi qua CRDT, không còn PUT /api/state. Test này chỉ giữ đường
  // legacy còn sống: bytes NẰM SẴN trên đĩa (mô phỏng dữ
  // liệu để lại từ bản trước) phải đi qua GET /api/state rồi qua nổi
  // parseImportedState của client mà KHÔNG rơi rụng gì — đây là đường client
  // dùng để migrate lần đầu.
  it('state thật nằm trên đĩa → GET /api/state trả về → parseImportedState không rơi rụng gì', async () => {
    const userDir = join(dir, 'users', 'leo')
    mkdirSync(userDir, { recursive: true })
    const raw = JSON.stringify(stateThat)
    writeFileSync(join(userDir, 'state.json'), raw, 'utf8')
    // Tiếng Việt phải nằm trên đĩa dưới dạng ký tự thật, không phải escape hỏng.
    expect(raw).toContain('Xin chào, thế giới!')

    const app = taoApp()
    const get = await app.request('/api/state', { headers: { Authorization: `Bearer ${key}` } })
    expect(get.status).toBe(200)
    const { state } = (await get.json()) as { state: unknown }

    // Đúng đường client dùng khi nhận bản server (useSyncEngine.adoptServer).
    const parsed = parseImportedState(JSON.stringify(state))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.state.pages).toEqual(stateThat.pages)
    expect(parsed.state.activePageId).toBe('trang-1')
  })
})
