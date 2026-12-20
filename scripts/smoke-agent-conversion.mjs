// scripts/smoke-agent-conversion.mjs
//
// Smoke cho bundle chuyển đổi: chạy SAU `npm run build:agent`. Dùng lại được
// trước mỗi lần deploy để chắc bundle trên đĩa còn sống.
// Chạy: node scripts/smoke-agent-conversion.mjs
import { JSDOM } from 'jsdom'
import * as Y from 'yjs'

const dom = new JSDOM('<!doctype html><html><body></body></html>')
for (const k of [
  'document', 'DOMParser', 'Node', 'Text', 'Element', 'HTMLElement',
  'SVGElement', 'DocumentFragment', 'NodeFilter', 'XMLSerializer',
]) {
  if (globalThis[k] === undefined) globalThis[k] = dom.window[k]
}
if (globalThis.window === undefined) globalThis.window = dom.window

const conv = await import('../server/agent-bundle/chuyenDoi.mjs')

/**
 * Toàn bộ hợp đồng `BoChuyenDoi` (server/src/agentApi.ts). Phải kiểm ĐỦ, không
 * chỉ vài hàm: bundle thiếu đúng những hàm mà smoke không chạm vẫn in SMOKE OK,
 * deploy vẫn trót lọt, rồi route tương ứng 500 trên production. Giữ danh sách
 * này đồng bộ với `TEN_HAM_CHUYEN_DOI`.
 */
const HOP_DONG = [
  'markdownToBlocks', 'docMarkdownTuUpdate', 'docLoaiMatMat', 'suaNoiDungUpdate',
  'docDanhSachTrang', 'docDanhSachNhom', 'taoTrangUpdate', 'suaMetaUpdate', 'createId',
  'docTextTuUpdate', 'normalizeForSearch', 'thayDubtrackUpdate', 'docThamChieuFile', 'docDuLieuLongTieng',
  'docBangUpdate', 'suaHangBangUpdate',
]
const thieu = HOP_DONG.filter((ten) => typeof conv[ten] !== 'function')
if (thieu.length > 0) {
  console.error(`SMOKE FAIL: bundle thiếu hàm: ${thieu.join(', ')}`)
  process.exit(1)
}
/**
 * Phiên bản hợp đồng server đòi (`PHIEN_BAN_CHUYEN_DOI` ở server/src/agentApi.ts).
 * Chép tay như HOP_DONG — `agentApi.test.ts` đọc file này và ghim
 * cả hai bản chép khớp với server, nên lệch là test đỏ chứ không im lặng.
 */
const PHIEN_BAN_MONG_DOI = 4
if (conv.PHIEN_BAN_CHUYEN_DOI !== PHIEN_BAN_MONG_DOI) {
  console.error(`SMOKE FAIL: bundle lệch phiên bản hợp đồng: ${String(conv.PHIEN_BAN_CHUYEN_DOI)} ≠ ${PHIEN_BAN_MONG_DOI}`)
  process.exit(1)
}

function kiemTra(dieuKien, thongDiep) {
  if (!dieuKien) {
    console.error(`SMOKE FAIL: ${thongDiep}`)
    process.exit(1)
  }
}

// --- Đường nội dung ---
const md = '# Tiêu đề\n\nĐoạn văn **đậm**.\n\n```mermaid\ngraph TD;\nA-->B;\n```\n'
const blocks = conv.markdownToBlocks(md)
const update = conv.suaNoiDungUpdate(null, blocks, 'replace')
const ra = conv.docMarkdownTuUpdate(update)
console.log('--- markdown xuất lại ---\n' + ra)
kiemTra(ra.includes('Tiêu đề') && ra.includes('```mermaid'), 'markdown xuất lại thiếu nội dung.')

// `append` vào fragment RỖNG là luồng phổ biến nhất của agent (tạo trang không
// kèm markdown rồi append) — và cũng là nhánh dễ vỡ nhất trong bundle.
const themVaoRong = conv.docMarkdownTuUpdate(
  conv.suaNoiDungUpdate(null, conv.markdownToBlocks('Đoạn nối'), 'append'),
)
kiemTra(themVaoRong.includes('Đoạn nối'), 'append vào doc rỗng không giữ được nội dung.')

// --- Cảnh báo mất mát (nền cho gate 409 của PUT /content) ---
kiemTra(conv.docLoaiMatMat(update).length === 0, 'trang markdown thuần bị báo mất mát nhầm.')
const bang = conv.suaNoiDungUpdate(
  null,
  conv.markdownToBlocks('| A | B |\n| --- | --- |\n| 1 | =SUM(A1:A1) |\n'),
  'replace',
)
kiemTra(conv.docLoaiMatMat(bang).includes('table:congThuc'), 'bảng công thức không được báo mất mát.')

// --- Đường tìm toàn văn (W4) ---
const textBang = conv.docTextTuUpdate(bang)
kiemTra(textBang.includes('A') && textBang.includes('1'), `docTextTuUpdate không tách ô bảng: ${JSON.stringify(textBang)}`)
kiemTra(!textBang.some((t) => t.startsWith('=')), 'docTextTuUpdate không bỏ ô công thức.')
kiemTra(conv.docTextTuUpdate(update).includes('Tiêu đề'), 'docTextTuUpdate không đọc được heading.')
kiemTra(conv.normalizeForSearch('Kế Hoạch Đầu Tư') === 'ke hoach dau tu', 'normalizeForSearch trên bundle lệch app (bỏ dấu, đ→d).')

// --- Directive ::: callout/cột phải sống qua bundle THẬT,
// và không còn bị báo mất mát — nếu bundle build thiếu directive*.ts thì đây là
// chỗ duy nhất bắt được trước deploy.
const directive = conv.suaNoiDungUpdate(
  null,
  conv.markdownToBlocks(':::callout{tone=warn}\nCẩn thận\n:::\n\n::::columns\n:::column\na\n:::\n:::column\nb\n:::\n::::\n'),
  'replace',
)
const raDirective = conv.docMarkdownTuUpdate(directive)
kiemTra(raDirective.includes(':::callout{tone=warn}') && raDirective.includes('::::columns'), 'directive callout/cột không sống qua bundle.')
kiemTra(conv.docLoaiMatMat(directive).length === 0, 'callout/cột qua directive vẫn bị báo mất mát.')

// --- Đường workspace ---
const id = conv.createId()
kiemTra(/^[A-Za-z0-9_-]{1,64}$/.test(id), `createId sinh id sai quy ước tên doc: ${id}`)
const ws = conv.taoTrangUpdate(null, {
  id, title: 'Trang smoke', order: 0, createdAt: '2026-08-23T00:00:00.000Z',
})
const ds = conv.docDanhSachTrang(ws)
kiemTra(ds.length === 1 && ds[0].id === id, 'docDanhSachTrang không đọc lại được trang vừa tạo.')
// Bundle không có hàm TẠO nhóm (cố ý — hợp đồng chỉ có đường đọc), nên seed
// thẳng `Y.Map('categories')` bằng yjs của repo gốc rồi truyền BYTES sang, đúng
// ranh giới như khối `suaMetaUpdate` bên dưới. Phải kiểm NỘI DUNG chứ không chỉ
// `Array.isArray`: fixture `ws` không có nhóm nào, nên `[]` vừa là kết quả đúng
// vừa là kết quả của bug "trả cứng mảng rỗng" — không phân biệt được hai thứ.
kiemTra(conv.docDanhSachNhom(ws).length === 0, 'docDanhSachNhom phải trả rỗng khi workspace chưa có nhóm.')
const docNhom = new Y.Doc()
Y.applyUpdate(docNhom, ws)
docNhom.transact(() => {
  for (const [idNhom, ten, thuTu] of [['n-ghi-truoc', 'Ghi trước', 3], ['n-ghi-sau', 'Ghi sau', 1]]) {
    const entry = new Y.Map()
    entry.set('name', ten)
    entry.set('order', thuTu)
    docNhom.getMap('categories').set(idNhom, entry)
  }
})
const nhom = conv.docDanhSachNhom(Y.encodeStateAsUpdate(docNhom))
kiemTra(
  nhom.length === 2 && nhom[0].name === 'Ghi sau' && nhom[1].name === 'Ghi trước',
  `docDanhSachNhom không đọc đúng nhóm hoặc không sort theo order: ${JSON.stringify(nhom)}`,
)
// `suaMetaUpdate` trả DIFF chứ không trả state đầy đủ, nên phải gộp mới đọc
// lại được. Dùng `yjs` của repo gốc chỉ để GỘP BYTES — không chạm object Y.*
// nào của bundle, đúng ranh giới đã khai ở đầu chuyenDoiHeadless.ts.
const doc = new Y.Doc()
Y.applyUpdate(doc, ws)
Y.applyUpdate(doc, conv.suaMetaUpdate(ws, id, {
  title: 'Đã đổi tên', trangThaiBai: 'dang_dang', seo: { title: 'SEO smoke' },
  dichPhatHanh: ['blog-demo'], ghiChuPhatHanh: 'ghi chú smoke', tomTat: 'tóm tắt smoke',
  nhan: ['wiki', 'Smoke'], lienKet: ['trang-dich-1', 'trang-dich-2'],
  henDang: '2026-11-17T13:00:00Z', ngonNguGoc: 'en',
}))
const trangSau = conv.docDanhSachTrang(Y.encodeStateAsUpdate(doc)).find((p) => p.id === id)
kiemTra(trangSau?.title === 'Đã đổi tên', 'suaMetaUpdate không đổi được tiêu đề.')
kiemTra(trangSau?.trangThaiBai === 'dang_dang', 'suaMetaUpdate không ghi được trangThaiBai (dang_dang).')
kiemTra(trangSau?.seo?.title === 'SEO smoke', 'suaMetaUpdate không ghi được khối seo.')
kiemTra(trangSau?.dichPhatHanh?.[0] === 'blog-demo', 'suaMetaUpdate không ghi được dichPhatHanh.')
kiemTra(trangSau?.ghiChuPhatHanh === 'ghi chú smoke', 'suaMetaUpdate không ghi được ghiChuPhatHanh.')
// `tomTat` (W3): guard nạp bundle ở `server/src/index.ts` chỉ soi TÊN hàm, mà
// `suaMetaUpdate` đã có tên từ trước — bundle CŨ vẫn qua guard rồi bỏ im lặng
// khoá `tomTat` (PATCH trả 200, GET không có trường). Dòng dưới là chỗ DUY NHẤT
// chạy bundle .mjs thật sau khi triển khai, nên nó phải chạm từng trường mới.
kiemTra(trangSau?.tomTat === 'tóm tắt smoke', 'suaMetaUpdate không ghi được tomTat — bundle cũ?')
// `nhan` (A2) và `lienKet` (A1) đi cùng đường `suaMetaUpdate` — cùng lớp lỗi
// "bundle cũ đủ tên hàm, thiếu trường" như `tomTat` ở trên.
kiemTra(
  JSON.stringify(trangSau?.nhan) === JSON.stringify(['wiki', 'Smoke']),
  `suaMetaUpdate không ghi được nhan (giữ nguyên hoa/thường): ${JSON.stringify(trangSau?.nhan)}`,
)
kiemTra(
  JSON.stringify(trangSau?.lienKet) === JSON.stringify(['trang-dich-1', 'trang-dich-2']),
  `suaMetaUpdate không ghi được lienKet: ${JSON.stringify(trangSau?.lienKet)}`,
)
// `henDang`/`ngonNguGoc` (hợp đồng v4): cùng lớp lỗi bundle cũ bỏ im lặng khoá lạ.
kiemTra(trangSau?.henDang === '2026-11-17T13:00:00Z', `suaMetaUpdate không ghi được henDang: ${trangSau?.henDang}`)
kiemTra(trangSau?.ngonNguGoc === 'en', `suaMetaUpdate không ghi được ngonNguGoc: ${trangSau?.ngonNguGoc}`)
// `nhan: null` GỠ field (quy ước PATCH `nhan: null`/`[]`), không để lại mảng rỗng.
Y.applyUpdate(doc, conv.suaMetaUpdate(Y.encodeStateAsUpdate(doc), id, { nhan: null }))
const trangGoNhan = conv.docDanhSachTrang(Y.encodeStateAsUpdate(doc)).find((p) => p.id === id)
kiemTra(trangGoNhan?.nhan === undefined, `suaMetaUpdate nhan: null không gỡ được field: ${JSON.stringify(trangGoNhan?.nhan)}`)
kiemTra(trangGoNhan?.lienKet?.length === 2, 'gỡ nhan làm mất lienKet — hai field phải độc lập.')
// `henDang` hỏng trong CRDT phải thành cờ `henDangLoi` qua bundle thật — đây là lưới
// duy nhất giữ dispatcher không đọc "vắng henDang" thành "đăng ngay".
doc.getMap('pages').get(id).set('henDang', '2026-02-30T13:00:00Z')
const trangHenLoi = conv.docDanhSachTrang(Y.encodeStateAsUpdate(doc)).find((p) => p.id === id)
kiemTra(
  trangHenLoi?.henDangLoi === true && trangHenLoi?.henDang === undefined,
  `bundle không gắn cờ henDangLoi cho henDang hỏng: ${JSON.stringify({ henDang: trangHenLoi?.henDang, henDangLoi: trangHenLoi?.henDangLoi })}`,
)

// --- Kho lồng tiếng dùng chung: bảng phụ đề đọc qua bundle thật ---
const trangDub = conv.suaNoiDungUpdate(null, conv.markdownToBlocks([
  '```youtube', '{"url":"https://youtu.be/dQw4w9WgXcQ","videoId":"dQw4w9WgXcQ"}', '```', '',
  '| Thời gian | Gốc | Tiếng Việt |', '| --- | --- | --- |', '| 00:00.0–00:04.2 | Hello | Xin chào |', '',
].join('\n')), 'replace')
const duLieuDub = conv.docDuLieuLongTieng(trangDub, 'dQw4w9WgXcQ')
kiemTra(
  JSON.stringify(duLieuDub?.bang) === JSON.stringify([{ batDauMs: 0, ketThucMs: 4200, goc: 'Hello', viet: 'Xin chào' }]),
  `docDuLieuLongTieng không đọc được bảng phụ đề: ${JSON.stringify(duLieuDub)}`,
)

// --- Row-level table writes (/bang): server tests import the source, so only this
// run catches a built bundle that has both functions but breaks when called
// (rev hashing, raw Y.Xml edits).
let trangBang = conv.suaNoiDungUpdate(null, conv.markdownToBlocks(
  '## Mẫu\n\n| slug | Tên |\n| --- | --- |\n| a | Một |\n',
), 'replace')
const ghiHang = (yc) => {
  const kq = conv.suaHangBangUpdate(trangBang, yc)
  kiemTra(!('loi' in kq) && kq.update !== null, `suaHangBangUpdate ${JSON.stringify(yc)} → ${JSON.stringify(kq)}`)
  const d = new Y.Doc()
  Y.applyUpdate(d, trangBang)
  Y.applyUpdate(d, kq.update)
  trangBang = Y.encodeStateAsUpdate(d)
  return kq.ketQua
}
const hangA = conv.docBangUpdate(trangBang, 'Mẫu').hang?.[0]
kiemTra(hangA?.khoa === 'a' && /^[0-9a-f]+$/.test(hangA?.rev ?? ''), `docBangUpdate không đọc được hàng: ${JSON.stringify(hangA)}`)
const suaA = ghiHang({ tieuDe: 'Mẫu', khoa: 'a', o: { Tên: 'Một mới' }, ifMatch: hangA.rev })
ghiHang({ tieuDe: 'Mẫu', khoa: 'b', o: { Tên: 'Hai' } })
const sauGhi = conv.docBangUpdate(trangBang, 'Mẫu')
kiemTra(
  JSON.stringify(sauGhi.hang?.map((h) => h.o)) === JSON.stringify([{ slug: 'a', Tên: 'Một mới' }, { slug: 'b', Tên: 'Hai' }])
    && sauGhi.hang[0].rev === suaA.rev,
  `suaHangBangUpdate sửa/thêm hàng sai: ${JSON.stringify(sauGhi)}`,
)
kiemTra(ghiHang({ tieuDe: 'Mẫu', khoa: 'b', xoa: true }).daXoa === true, 'suaHangBangUpdate không xoá được hàng.')
kiemTra(conv.docBangUpdate(trangBang, 'Mẫu').hang?.length === 1, 'xoá hàng bảng không sống qua bundle.')

console.log('SMOKE OK')
