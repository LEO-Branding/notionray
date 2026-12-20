import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { daTraLoi, kiemTraLoi, trichCauHoi, trichCauHoiTuBytes, MAX_KY_TU_TRA_LOI, type KetQuaKiemTraLoi } from './formCauHoi.js'
import type { CauHoiSnapshot } from './db.js'

/** Bảng "đã trả lời?" dùng CHUNG với client `isAnswered` (`src/blocknote/blocks/form/formModel.test.ts` đọc cùng file). */
interface CaDaTraLoi { ten: string; kind: CauHoiSnapshot['kind']; options?: CauHoiSnapshot['options']; scaleMax?: number; answer: string[]; daTraLoi: boolean }
const docCaDaTraLoi = (): CaDaTraLoi[] =>
  (JSON.parse(readFileSync(new URL('./formCauHoi.fixture.json', import.meta.url), 'utf8')) as { cases: CaDaTraLoi[] }).cases

/** Dựng fragment theo đúng hình dạng dây BlockNote: blockGroup > blockContainer{id} > <type>{props}. */
function docVoi(blocks: { id: string; type: string; props?: Record<string, string> }[]): Y.Doc {
  const doc = new Y.Doc()
  const fragment = doc.getXmlFragment('document-store')
  const group = new Y.XmlElement('blockGroup')
  fragment.insert(0, [group])
  for (const b of blocks) {
    const container = new Y.XmlElement('blockContainer')
    container.setAttribute('id', b.id)
    const node = new Y.XmlElement(b.type)
    for (const [k, v] of Object.entries(b.props ?? {})) node.setAttribute(k, v)
    container.insert(0, [node])
    group.insert(group.length, [container])
  }
  return doc
}
/** Chuỗi hợp lệ UTF-16 thì encode UTF-8 rồi decode lại phải y nguyên; surrogate lẻ thành U+FFFD. */
const hopLeUtf8 = (s: string) => Buffer.from(s, 'utf8').toString('utf8') === s
const data = (m: Record<string, unknown>) => JSON.stringify({ key: '', prompt: '', kind: 'text', options: [], answer: [], note: '', unit: '', scaleMax: 5, ...m })

describe('trichCauHoi', () => {
  it('gom formQuestion theo thứ tự tài liệu, lấy blockId từ blockContainer cha, BỎ answer', () => {
    const doc = docVoi([
      { id: 'p', type: 'paragraph' },
      { id: 'q1', type: 'formQuestion', props: { data: data({ key: 'K1', prompt: 'Một?', kind: 'single', options: [{ id: 'o1', label: 'A' }], answer: ['o1'] }) } },
      { id: 'q2', type: 'formQuestion', props: { data: data({ prompt: 'Hai?', kind: 'scale', scaleMax: 7, answer: ['3'] }) } },
    ])
    const ds = trichCauHoi(doc)
    expect(ds.map((c) => c.blockId)).toEqual(['q1', 'q2'])
    expect(ds[0]).toEqual({ blockId: 'q1', key: 'K1', prompt: 'Một?', kind: 'single', options: [{ id: 'o1', label: 'A' }], unit: '', scaleMax: 5, batBuoc: false })
    expect(ds[1].scaleMax).toBe(7)
    expect(JSON.stringify(ds)).not.toContain('answer')
  })
  // Client `parseQuestion` trả `EMPTY_QUESTION` cho JSON hỏng / không phải
  // object và VẼ ô text — server bỏ block đó là khách gõ vào bị `cau-hoi-la`,
  // rồi handler client gỡ câu trả lời khỏi nháp: mỗi lần gửi mất chữ.
  it('data hỏng / không phải object → câu text trống (cùng luật client), không ném; log object chỉ mang blockId', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const doc = docVoi([
      { id: 'q1', type: 'formQuestion', props: { data: '{rác-MẬT' } },
      { id: 'q2', type: 'formQuestion', props: { data: data({ prompt: 'OK?' }) } },
      { id: 'q3', type: 'formQuestion', props: { data: '[]' } },
      { id: 'q4', type: 'formQuestion', props: { data: 'null' } },
    ])
    const ds = trichCauHoi(doc)
    expect(ds.map((c) => c.blockId)).toEqual(['q1', 'q2', 'q3', 'q4'])
    for (const id of ['q1', 'q3', 'q4']) expect(ds.find((c) => c.blockId === id)).toMatchObject({ kind: 'text', prompt: '', options: [] })
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy.mock.calls[0][1]).toEqual({ blockId: 'q1' })
    expect(JSON.stringify(spy.mock.calls)).not.toContain('rác-MẬT')
    spy.mockRestore()
  })
  // Block vừa chèn bằng nút "+" mà chủ chưa soạn có `data: ''` — client
  // (`parseQuestion`) coi nó là câu hỏi text rỗng và VẼ ô nhập cho khách. Server
  // mà bỏ block này thì khách gõ vào ô đó là 400 `cau-hoi-la` vĩnh viễn: hai đầu
  // phải cùng một luật.
  it("data rỗng '' = câu hỏi text trống (cùng luật parseQuestion), KHÔNG bỏ", () => {
    const doc = docVoi([{ id: 'q', type: 'formQuestion', props: { data: '' } }])
    expect(trichCauHoi(doc)).toEqual([{ blockId: 'q', key: '', prompt: '', kind: 'text', options: [], unit: '', scaleMax: 5, batBuoc: false }])
  })
  // Danh sách 8 kind CHÉP TAY ở hai nơi (đây và `src/blocknote/blocks/form/formModel.ts`)
  // vì server không import `src/`. Test này cố ý hard-code cả 8: thêm kind thứ 9 ở
  // một bên mà quên bên kia thì ca này đỏ, thay vì validation riêng của kind mới
  // lặng lẽ biến mất (server rơi về 'text' nhận mọi chuỗi).
  it('nhận đúng 8 kind, kind ngoài danh sách → text; `in` không dính prototype chain', () => {
    const KIND = ['single', 'multi', 'select', 'text', 'number', 'date', 'scale', 'check'] as const
    for (const kind of KIND) {
      const doc = docVoi([{ id: 'q', type: 'formQuestion', props: { data: data({ kind }) } }])
      expect(trichCauHoi(doc)[0].kind).toBe(kind)
    }
    for (const kind of ['constructor', 'toString', 'kind9']) {
      const doc = docVoi([{ id: 'q', type: 'formQuestion', props: { data: data({ kind }) } }])
      expect(trichCauHoi(doc)[0].kind).toBe('text')
    }
  })
  it('kind lạ → text; scaleMax ngoài [2,10] → 5; options thiếu label → bỏ (chép luật parseQuestion)', () => {
    const doc = docVoi([{ id: 'q', type: 'formQuestion', props: { data: data({ kind: 'lạ', scaleMax: 99, options: [{ id: 'o1' }, { id: 'o2', label: 'B' }] }) } }])
    expect(trichCauHoi(doc)[0]).toMatchObject({ kind: 'text', scaleMax: 5, options: [{ id: 'o2', label: 'B' }] })
  })
  it('trichCauHoiTuBytes: từ update bytes, doc trống → []', () => {
    expect(trichCauHoiTuBytes(Y.encodeStateAsUpdate(new Y.Doc()))).toEqual([])
    const bytes = Y.encodeStateAsUpdate(docVoi([{ id: 'q', type: 'formQuestion', props: { data: data({}) } }]))
    expect(trichCauHoiTuBytes(bytes)).toHaveLength(1)
  })
  it('toString() hạ chữ hoa — hàm phải duyệt nodeName chứ không regex', () => {
    const doc = docVoi([{ id: 'q', type: 'formQuestion', props: { data: data({}) } }])
    expect(doc.getXmlFragment('document-store').toString()).toContain('<formquestion')
    expect(trichCauHoi(doc)).toHaveLength(1)
  })
  // F3: `batBuoc` chép luật client (`record.batBuoc === true`) — mọi giá trị
  // khác (thiếu, 'true', 1) là false. Snapshot cũ không có trường này.
  it('batBuoc: chỉ `true` thật mới là bắt buộc; thiếu/chuỗi/số → false', () => {
    const ds = trichCauHoi(docVoi([
      { id: 'a', type: 'formQuestion', props: { data: data({ batBuoc: true }) } },
      { id: 'b', type: 'formQuestion', props: { data: data({}) } },
      { id: 'c', type: 'formQuestion', props: { data: data({ batBuoc: 'true' }) } },
      { id: 'd', type: 'formQuestion', props: { data: data({ batBuoc: 1 }) } },
    ]))
    expect(ds.map((c) => c.batBuoc)).toEqual([true, false, false, false])
  })
})

describe('kiemTraLoi', () => {
  const ch: CauHoiSnapshot[] = [
    { blockId: 's', key: '', prompt: '', kind: 'single', options: [{ id: 'o1', label: 'A' }, { id: 'o2', label: 'B' }], unit: '', scaleMax: 5, batBuoc: false },
    { blockId: 'm', key: '', prompt: '', kind: 'multi', options: [{ id: 'o1', label: 'A' }, { id: 'o2', label: 'B' }], unit: '', scaleMax: 5, batBuoc: false },
    { blockId: 'sel', key: '', prompt: '', kind: 'select', options: [{ id: 'o1', label: 'A' }], unit: '', scaleMax: 5, batBuoc: false },
    { blockId: 't', key: '', prompt: '', kind: 'text', options: [], unit: '', scaleMax: 5, batBuoc: false },
    { blockId: 'n', key: '', prompt: '', kind: 'number', options: [], unit: '', scaleMax: 5, batBuoc: false },
    { blockId: 'd', key: '', prompt: '', kind: 'date', options: [], unit: '', scaleMax: 5, batBuoc: false },
    { blockId: 'sc', key: '', prompt: '', kind: 'scale', options: [], unit: '', scaleMax: 5, batBuoc: false },
    { blockId: 'c', key: '', prompt: '', kind: 'check', options: [], unit: '', scaleMax: 5, batBuoc: false },
  ]
  const loi = (r: KetQuaKiemTraLoi) => (r.ok ? null : `${r.ma}:${r.blockId ?? ''}`)

  it('hợp lệ đủ 8 kind → ok, giữ nguyên; câu vắng mặt = chưa trả lời', () => {
    const r = kiemTraLoi(ch, { s: ['o2'], m: ['o1', 'o2'], sel: ['o1'], t: ['xin chào'], n: ['12.5'], d: ['2026-09-13'], sc: ['4'], c: ['1'] })
    expect(r.ok).toBe(true)
    if (r.ok) expect(Object.keys(r.traLoi)).toHaveLength(8)
    expect(kiemTraLoi(ch, {}).ok).toBe(true)
  })
  it('không phải object → tra-loi-sai-dang', () => {
    expect(loi(kiemTraLoi(ch, null))).toBe('tra-loi-sai-dang:')
    expect(loi(kiemTraLoi(ch, []))).toBe('tra-loi-sai-dang:')
  })
  it('blockId lạ → cau-hoi-la kèm blockId', () => {
    expect(loi(kiemTraLoi(ch, { x: ['1'] }))).toBe('cau-hoi-la:x')
  })
  // Chủ xoá một câu sau khi khách đã lưu nháp, hoặc khách gõ rồi xoá trắng:
  // key mồ côi với giá trị `[]` là "không trả lời gì" — bỏ qua, đừng chặn cả
  // lượt nộp vì một câu không còn tồn tại.
  it('blockId lạ nhưng giá trị [] → bỏ qua im lặng, không vào traLoi', () => {
    const r = kiemTraLoi(ch, { x: [], t: ['a'] })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.traLoi).toEqual({ t: ['a'] })
  })
  it('mọi kind một-đáp-án từ chối > 1 giá trị (number/date/scale/check, không chỉ single/text)', () => {
    expect(loi(kiemTraLoi(ch, { n: ['1', '2'] }))).toBe('tra-loi-sai:n')
    expect(loi(kiemTraLoi(ch, { d: ['2026-09-13', '2026-09-14'] }))).toBe('tra-loi-sai:d')
    expect(loi(kiemTraLoi(ch, { sc: ['1', '2'] }))).toBe('tra-loi-sai:sc')
    expect(loi(kiemTraLoi(ch, { c: ['1', '1'] }))).toBe('tra-loi-sai:c')
    expect(loi(kiemTraLoi(ch, { sel: ['o1', 'o1'] }))).toBe('tra-loi-sai:sel')
  })
  it('sai dạng từng kind → tra-loi-sai kèm blockId', () => {
    expect(loi(kiemTraLoi(ch, { s: 'o1' }))).toBe('tra-loi-sai:s')            // không phải mảng
    expect(loi(kiemTraLoi(ch, { s: ['o1', 'o2'] }))).toBe('tra-loi-sai:s')    // single > 1
    expect(loi(kiemTraLoi(ch, { s: ['o9'] }))).toBe('tra-loi-sai:s')          // ngoài options
    expect(loi(kiemTraLoi(ch, { m: ['o1', 'o1'] }))).toBe('tra-loi-sai:m')    // trùng
    expect(loi(kiemTraLoi(ch, { sel: ['o2'] }))).toBe('tra-loi-sai:sel')
    expect(loi(kiemTraLoi(ch, { t: ['a', 'b'] }))).toBe('tra-loi-sai:t')      // text > 1
    expect(loi(kiemTraLoi(ch, { t: [1] }))).toBe('tra-loi-sai:t')             // không phải chuỗi
    expect(loi(kiemTraLoi(ch, { n: ['abc'] }))).toBe('tra-loi-sai:n')
    expect(loi(kiemTraLoi(ch, { n: ['Infinity'] }))).toBe('tra-loi-sai:n')
    expect(loi(kiemTraLoi(ch, { d: ['13/09/2026'] }))).toBe('tra-loi-sai:d')
    expect(loi(kiemTraLoi(ch, { d: ['2026-02-30'] }))).toBe('tra-loi-sai:d')
    expect(loi(kiemTraLoi(ch, { sc: ['6'] }))).toBe('tra-loi-sai:sc')         // > scaleMax
    expect(loi(kiemTraLoi(ch, { sc: ['0'] }))).toBe('tra-loi-sai:sc')
    expect(loi(kiemTraLoi(ch, { sc: ['2.5'] }))).toBe('tra-loi-sai:sc')
    expect(loi(kiemTraLoi(ch, { c: ['yes'] }))).toBe('tra-loi-sai:c')
  })
  it('mảng rỗng = chưa trả lời, hợp lệ với mọi kind', () => {
    expect(kiemTraLoi(ch, { s: [], m: [], t: [], n: [], d: [], sc: [], c: [] }).ok).toBe(true)
  })
  it('chuỗi dài bị CẮT ở MAX_KY_TU_TRA_LOI, không từ chối', () => {
    const r = kiemTraLoi(ch, { t: ['x'.repeat(MAX_KY_TU_TRA_LOI + 10)] })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.traLoi.t[0]).toHaveLength(MAX_KY_TU_TRA_LOI)
  })
  it('NUL trong câu trả lời bị GỠ trước khi lưu — Postgres jsonb ném lỗi với NUL', () => {
    const r = kiemTraLoi(ch, { t: ['a\u0000b\u0000'] })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.traLoi.t[0]).toBe('ab')
  })
  // jsonb Postgres cũng từ chối surrogate lẻ ("Unicode low surrogate must
  // follow a high surrogate") — cả khi khách gửi thẳng lẫn khi `slice(4000)`
  // cắt đúng giữa một cặp emoji. Chuẩn hoá về U+FFFD chứ không để INSERT ném 503.
  it('surrogate lẻ (gửi thẳng hoặc do cắt giữa cặp) được chuẩn hoá, không lọt xuống DB', () => {
    const r = kiemTraLoi(ch, { t: ['a\ud800b'] })
    expect(r.ok).toBe(true)
    if (r.ok) expect(hopLeUtf8(r.traLoi.t[0])).toBe(true)
    const cat = kiemTraLoi(ch, { t: ['x'.repeat(MAX_KY_TU_TRA_LOI - 1) + '😀'] })
    expect(cat.ok).toBe(true)
    if (cat.ok) {
      expect(cat.traLoi.t[0]).toHaveLength(MAX_KY_TU_TRA_LOI)
      expect(hopLeUtf8(cat.traLoi.t[0])).toBe(true)
    }
  })
  it('blockId "__proto__" không nuốt câu trả lời — tạo thuộc tính riêng, không đổi prototype', () => {
    const chProto: CauHoiSnapshot[] = [{ blockId: '__proto__', key: '', prompt: '', kind: 'text', options: [], unit: '', scaleMax: 5, batBuoc: false }]
    const r = kiemTraLoi(chProto, JSON.parse('{"__proto__": ["hi"]}'))
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.traLoi['__proto__']).toEqual(['hi'])
      expect(Object.entries(r.traLoi)).toContainEqual(['__proto__', ['hi']])
      expect(Object.getPrototypeOf(r.traLoi)).toBe(Object.prototype)
    }
  })
  // Bảng Record<Kind, true> để thêm kind thứ chín mà quên ở đây là tsc đỏ —
  // `ch` phía trên đã có đúng một phần tử cho mỗi kind, bảng này khoá điều đó.
  const DU_KIND: Record<CauHoiSnapshot['kind'], true> = {
    single: true, multi: true, select: true, text: true, number: true, date: true, scale: true, check: true,
  }
  it('thieu-bat-buoc: câu bắt buộc VẮNG (từng kind) → 400 kèm blockId; câu không bắt buộc vắng → ok', () => {
    for (const kind of Object.keys(DU_KIND) as CauHoiSnapshot['kind'][]) {
      const ch1 = ch.find((c) => c.kind === kind)
      if (ch1 === undefined) throw new Error(`fixture thiếu kind ${kind}`)
      expect(loi(kiemTraLoi([{ ...ch1, batBuoc: true }], {}))).toBe(`thieu-bat-buoc:${ch1.blockId}`)
      expect(kiemTraLoi([{ ...ch1, batBuoc: false }], {}).ok).toBe(true)
    }
  })
  it('daTraLoi: bảng fixture chung với client isAnswered — đủ 8 kind, mỗi ca đúng kỳ vọng', () => {
    const cases = docCaDaTraLoi()
    const kinds = new Set(cases.map((c) => c.kind))
    for (const kind of Object.keys(DU_KIND) as CauHoiSnapshot['kind'][]) expect(kinds.has(kind), `fixture thiếu kind ${kind}`).toBe(true)
    for (const c of cases) {
      const cau: CauHoiSnapshot = { blockId: 'x', key: '', prompt: '', kind: c.kind, options: c.options ?? [], unit: '', scaleMax: c.scaleMax ?? 5, batBuoc: true }
      expect(daTraLoi(cau, c.answer), c.ten).toBe(c.daTraLoi)
    }
  })
  it('thieu-bat-buoc: gửi rỗng/khoảng trắng/check "" cũng là chưa trả lời (cùng isAnswered client)', () => {
    expect(loi(kiemTraLoi([{ ...ch[0], batBuoc: true }], { s: [] }))).toBe('thieu-bat-buoc:s')
    expect(loi(kiemTraLoi([{ ...ch[3], batBuoc: true }], { t: ['   '] }))).toBe('thieu-bat-buoc:t')
    expect(loi(kiemTraLoi([{ ...ch[7], batBuoc: true }], { c: [] }))).toBe('thieu-bat-buoc:c')
    // Lựa chọn trỏ option KHÔNG NHÃN không tính là đã trả lời (chép luật client)
    const khongNhan = { ...ch[0], batBuoc: true, options: [{ id: 'o1', label: '  ' }] }
    expect(loi(kiemTraLoi([khongNhan], { s: ['o1'] }))).toBe('thieu-bat-buoc:s')
  })
  it('thieu-bat-buoc: trả blockId ĐẦU TIÊN theo thứ tự tài liệu; sai dạng ở câu khác báo TRƯỚC (sai trước thiếu)', () => {
    const hai = [{ ...ch[3], batBuoc: true }, { ...ch[4], batBuoc: true }]
    expect(loi(kiemTraLoi(hai, {}))).toBe('thieu-bat-buoc:t')
    expect(loi(kiemTraLoi(hai, { t: ['x'] }))).toBe('thieu-bat-buoc:n')
    expect(loi(kiemTraLoi(hai, { n: ['abc'] }))).toBe('tra-loi-sai:n')
    expect(kiemTraLoi(hai, { t: ['x'], n: ['1'] }).ok).toBe(true)
  })
  // Chỉ báo MỘT câu thiếu mỗi lần là khách phải thử N vòng.
  // `blockId` (câu đầu) giữ nguyên cho client cũ; `blockIds` mang ĐỦ, đúng thứ tự tài liệu.
  it('thieu-bat-buoc: blockIds liệt kê MỌI câu bắt buộc còn thiếu theo thứ tự tài liệu; blockId = phần tử đầu', () => {
    const ba = [{ ...ch[3], batBuoc: true }, { ...ch[4], batBuoc: false }, { ...ch[5], batBuoc: true }, { ...ch[6], batBuoc: true }]
    const r = kiemTraLoi(ba, { sc: ['3'] })
    expect(r).toEqual({ ok: false, ma: 'thieu-bat-buoc', blockId: 't', blockIds: ['t', 'd'] })
    const mot = kiemTraLoi(ba, { t: ['x'], sc: ['3'] })
    expect(mot).toEqual({ ok: false, ma: 'thieu-bat-buoc', blockId: 'd', blockIds: ['d'] })
  })
  // Hai `MOT_DAP_AN` cùng tên, khác giá trị ở `text` CÓ CHỦ
  // ĐÍCH (server siết một-đáp-án lúc nộp; client khoan dung khi đọc dữ liệu cũ).
  it('MOT_DAP_AN server siết text = một đáp án (khác client) — đừng "đồng bộ" hai bảng', () => {
    expect(loi(kiemTraLoi(ch, { t: ['a', 'b'] }))).toBe('tra-loi-sai:t')
  })
})
