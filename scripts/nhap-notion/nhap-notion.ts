// CLI nhập export Notion vào workspace notion-test.
//
//   npx tsx scripts/nhap-notion/nhap-notion.ts \
//     --base-url <URL> --nguon "E:/My_Downloads/Notion-new" --dot notion-new [--thu] [--gioi-han N]
//
// Key lấy từ NOTION_AGENT_KEY hoặc --env-file <đường dẫn tới file .env>.
// KHÔNG bao giờ in key ra màn hình.
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { phanTichThamSo } from './thamSo'
import { quetThuMuc, type NutNotion } from './quet'
import { chuyenDoiMarkdown, chuyenDoiCsv, chuyenDoiHtml, catTieuDe, type KetQuaChuyenDoi } from './chuyenDoi'
import { taiMediaVaThay, type BoQua } from './taiLen'
import { taoTrang, thayNoiDung, ledgerRong, type Ledger, type DepsDang } from './dang'
import { ensureDom } from './domGia'
import {
  khoaTrang, layParentId, canhBaoChaThieu, dungTraFileTheoDuongDan, vaLienKetMarkdown, laLoiXacThuc, goNhayBaoNgoai,
} from './dieuPhoi'

const ts = phanTichThamSo(process.argv.slice(2))
const THU_MUC_LEDGER = path.join(import.meta.dirname, '.ledger')
const DUONG_DAN_LEDGER = path.join(THU_MUC_LEDGER, `${ts.dot}.json`)
// F4 — tên file kèm dấu thời gian: F2 thêm `lienKetKhongTra` vào báo cáo, nếu
// vẫn ghi đè MỘT tên file cố định mỗi lượt chạy thì bằng chứng của lượt
// trước (link nào từng trượt, trang nào từng lỗi) bị xoá sạch trước khi có
// ai kịp đọc — nhất là khi hai lượt `--thu` rồi lượt ghi thật chạy sát nhau.
const DAU_THOI_GIAN = new Date().toISOString().replace(/[:.]/g, '-')
const DUONG_DAN_BAO_CAO = path.join(THU_MUC_LEDGER, `bao-cao-${ts.dot}-${DAU_THOI_GIAN}.json`)

function docKey(): string {
  if (ts.envFile !== null) {
    const dong = fs.readFileSync(ts.envFile, 'utf8').split('\n').find((d) => d.startsWith('NOTION_AGENT_KEY='))
    // .env có thể bọc giá trị bằng nháy đơn/kép — gỡ ra, nếu không khoá kèm
    // nháy gửi lên server luôn sai (401), dừng cả đợt vì lý do định dạng vớ
    // vẩn chứ không phải khoá thật sự hỏng.
    if (dong !== undefined) return goNhayBaoNgoai(dong.slice('NOTION_AGENT_KEY='.length))
  }
  const tuMoiTruong = process.env.NOTION_AGENT_KEY
  if (tuMoiTruong === undefined || tuMoiTruong === '') {
    throw new Error('Thiếu NOTION_AGENT_KEY — đặt biến môi trường hoặc dùng --env-file.')
  }
  return goNhayBaoNgoai(tuMoiTruong)
}

function docLedger(): Ledger {
  if (!fs.existsSync(DUONG_DAN_LEDGER)) return ledgerRong()
  return JSON.parse(fs.readFileSync(DUONG_DAN_LEDGER, 'utf8')) as Ledger
}

function ghiLedger(ledger: Ledger): void {
  fs.mkdirSync(THU_MUC_LEDGER, { recursive: true })
  fs.writeFileSync(DUONG_DAN_LEDGER, JSON.stringify(ledger, null, 2), 'utf8')
}

async function chinh(): Promise<void> {
  const nut = quetThuMuc(ts.nguon)
  const danhSach = ts.gioiHan === null ? nut : nut.slice(0, ts.gioiHan)
  console.log(`Quét xong: ${danhSach.length} nút (${danhSach.filter((n) => n.loai === 'vatChua').length} vật chứa).`)

  // Bộ chuyển đổi HTML chỉ nạp khi thật sự có trang HTML — bundle nặng và cần
  // DOM giả dựng TRƯỚC khi import.
  let doiHtml: ((html: string) => string) | null = null
  if (danhSach.some((n) => n.loai === 'html')) {
    ensureDom()
    const duongDanBundle = path.join(import.meta.dirname, '.bundle', 'htmlSangMarkdown.mjs')
    if (!fs.existsSync(duongDanBundle)) {
      throw new Error('Thiếu bundle chuyển đổi HTML — chạy `npm run build:nhap` trước.')
    }
    // Đường dẫn Windows tuyệt đối truyền thẳng vào `import()` NỔ với
    // ERR_UNSUPPORTED_ESM_URL_SCHEME (ESM chỉ nhận URL, không nhận `C:\...`)
    // — phải bọc qua `pathToFileURL(...).href`.
    doiHtml = ((await import(pathToFileURL(duongDanBundle).href)) as { htmlSangMarkdown: (h: string) => string })
      .htmlSangMarkdown
  }

  const chuyenDoiNut = (n: NutNotion): KetQuaChuyenDoi => {
    if (n.loai === 'vatChua') {
      return {
        tieuDe: catTieuDe(n.ten),
        markdown: '*(Trang nhóm — dựng lại từ thư mục trong bản export Notion.)*',
        media: [], lienKet: [],
      }
    }
    const noiDung = fs.readFileSync(n.duongDan, 'utf8')
    if (n.loai === 'md') return chuyenDoiMarkdown(noiDung, n.ten)
    if (n.loai === 'csv') return chuyenDoiCsv(noiDung, n.ten)
    return chuyenDoiHtml(noiDung, n.ten, doiHtml!)
  }

  const ledger = docLedger()
  const key = ts.thu ? '' : docKey()
  const deps: DepsDang = { fetchFn: fetch, baseUrl: ts.baseUrl, key }
  const loi: Array<{ nut: string; loi: string }> = []
  const boQuaTatCa: BoQua[] = []
  // Link chéo tra không ra file đích (trang đã xoá khỏi
  // export), gồm cả trang nguồn để đọc báo cáo biết sửa ở đâu.
  const lienKetKhongTra: Array<{ trang: string; dich: string }> = []
  // khoaTrang(notionId, loai) → { pageId, markdown, lienKet } để pha 5 vá link
  // mà không đọc lại đĩa. Khoá GỘP cả loai (không phải notionId trần) vì
  // Notion xuất CẢ csv LẪN trang nội dung của một database dưới CÙNG một
  // notionId — khoá trần sẽ khiến bản sinh sau ĐÈ MẤT bản sinh trước.
  const daNhap = new Map<string, { pageId: string; markdown: string; lienKet: KetQuaChuyenDoi['lienKet']; thuMuc: string; nhan: string }>()

  for (const n of danhSach) {
    const khoa = khoaTrang(n.notionId, n.loai)
    // CỐ Ý không `continue` khi trang đã có trong ledger: pha 5 cần `lienKet` và
    // `markdown` của MỌI trang trong đợt, kể cả trang được tạo ở lần chạy trước.
    // Bỏ qua sớm thì một đợt bị đứt giữa chừng sẽ vĩnh viễn không vá được link
    // của phần đã nhập. Chuyển đổi lại từ đĩa không tốn mạng; ảnh đã có trong
    // `ledger.anh` nên cũng không tải lại.
    const daCoPageId = ledger.trang[khoa]
    try {
      const kq = chuyenDoiNut(n)
      const thuMuc = n.duongDan === '' ? ts.nguon : path.dirname(n.duongDan)
      let markdown = kq.markdown
      if (!ts.thu) {
        const sauMedia = await taiMediaVaThay(markdown, kq.media, thuMuc, {
          fetchFn: fetch, baseUrl: ts.baseUrl, key, khoAnh: ledger.anh,
          docFile: (p) => {
            if (!fs.existsSync(p)) return null
            const duLieu = fs.readFileSync(p)
            return { duLieu: new Uint8Array(duLieu), kichThuoc: duLieu.length }
          },
        })
        markdown = sauMedia.markdown
        boQuaTatCa.push(...sauMedia.boQua)
      }
      if (markdown.trim() === '') markdown = '*(Trang rỗng trong bản export.)*'

      if (ts.thu) {
        console.log(`[thử] ${n.loai.padEnd(8)} ${kq.tieuDe} — ${markdown.length} ký tự, ${kq.media.length} ảnh, ${kq.lienKet.length} link`)
        continue
      }
      let pageId = daCoPageId
      if (pageId === undefined) {
        const parentId = layParentId(n.chaNotionId, ledger.trang)
        // I3 — cha CÓ khai báo nhưng chưa tra ra pageId (lỗi ở lượt trước,
        // hoặc lượt trước dừng giữa chừng) thì `taoTrang` vẫn chạy (tạo ở
        // gốc, không có 404) — phải ghi vết TRƯỚC khi gọi, nếu không cả
        // nhánh bung ra gốc lặng lẽ, lẫn vào các trang gốc hợp lệ khác.
        const canhBao = canhBaoChaThieu(n, parentId)
        if (canhBao !== null) loi.push(canhBao)
        pageId = await taoTrang(
          { title: kq.tieuDe, markdown, parentId, nhan: ['nhap-notion', ts.dot] },
          deps,
        )
        ledger.trang[khoa] = pageId
        ghiLedger(ledger)
        console.log(`✓ ${kq.tieuDe}`)
      }
      daNhap.set(khoa, {
        pageId, markdown, lienKet: kq.lienKet, thuMuc,
        nhan: n.duongDan === '' ? n.ten : n.duongDan,
      })
    } catch (e) {
      // Lỗi xác thực (401 — khoá API sai/hết hạn) là lỗi TOÀN CỤC: mọi trang
      // còn lại chắc chắn cũng hỏng cùng lý do, nên KHÔNG bắt-rồi-đi-tiếp như
      // các lỗi khác — ném ra ngoài để dừng hẳn cả đợt ngay lập tức, tránh
      // lặp vô ích hàng trăm lần với khoá đã hỏng.
      if (laLoiXacThuc(e)) {
        throw new Error(
          `Dừng đợt — lỗi xác thực khi xử lý "${n.ten}": ${(e as Error).message}. ` +
          `Khoá API sai hoặc đã hết hạn, mọi trang sau chắc chắn cũng hỏng cùng lý do.`,
        )
      }
      loi.push({ nut: n.duongDan === '' ? n.ten : n.duongDan, loi: (e as Error).message })
      console.error(`✗ ${n.ten}: ${(e as Error).message}`)
    }
  }

  // Pha 5 — vá link chéo. Chạy sau cùng vì cần ánh xạ đầy đủ.
  if (!ts.thu) {
    // notionId của mỗi file nguồn, tra theo đường dẫn tuyệt đối để đổi link
    // tương đối trong markdown.
    //
    // F3 — dựng từ `nut` (TOÀN BỘ cây quét được), KHÔNG phải `danhSach` (đã
    // `slice` theo `--gioi-han`). Dựng từ `danhSach` khiến link trỏ tới trang
    // nằm NGOÀI giới hạn bị hiểu nhầm là "không có trong export → vĩnh viễn
    // không vá được" (rơi vào `khongTraDuoc` sai, có thể khoá `vaLienKet`
    // vĩnh viễn sai) — trong khi trang đó chỉ đơn giản là chưa tới lượt tạo.
    const traFile = dungTraFileTheoDuongDan(nut)

    for (const [khoa, ban] of daNhap) {
      if (ban.lienKet.length === 0 || ledger.vaLienKet.includes(khoa)) continue
      const { markdown: moi, doi, hoanTat, khongTraDuoc } = vaLienKetMarkdown(ban.markdown, ban.lienKet, ban.thuMuc, traFile, ledger.trang)
      for (const kt of khongTraDuoc) lienKetKhongTra.push({ trang: ban.nhan, dich: kt.dich })
      if (!doi) continue
      try {
        await thayNoiDung(ban.pageId, moi, deps)
        // I1 — chỉ đánh dấu "đã vá xong" khi MỌI link đều tra ra được, nếu
        // không một trang có link tới B (đã tạo) và C (ngoài --gioi-han,
        // chưa tạo) sẽ vĩnh viễn không được vá nốt link tới C dù C được tạo
        // ở lượt sau — vẫn PUT phần đã vá được (đoạn `doi` phía trên), chỉ
        // không khoá lại để lượt sau tự thử lại toàn bộ.
        if (hoanTat) {
          ledger.vaLienKet.push(khoa)
          ghiLedger(ledger)
        }
      } catch (e) {
        // Cùng lý do dừng-hẳn như ở pha 4 phía trên.
        if (laLoiXacThuc(e)) {
          throw new Error(
            `Dừng đợt — lỗi xác thực khi vá link trang "${khoa}": ${(e as Error).message}. ` +
            `Khoá API sai hoặc đã hết hạn, mọi trang sau chắc chắn cũng hỏng cùng lý do.`,
          )
        }
        loi.push({ nut: khoa, loi: `vá link: ${(e as Error).message}` })
      }
    }
  }

  fs.mkdirSync(THU_MUC_LEDGER, { recursive: true })
  fs.writeFileSync(DUONG_DAN_BAO_CAO, JSON.stringify({ loi, boQua: boQuaTatCa, lienKetKhongTra }, null, 2), 'utf8')
  console.log(`\nXong. Trang đã tạo: ${Object.keys(ledger.trang).length}. Ảnh đã tải: ${Object.keys(ledger.anh).length}. Bỏ qua: ${boQuaTatCa.length}. Lỗi: ${loi.length}. Link chéo không tra ra: ${lienKetKhongTra.length}.`)
  console.log(`Báo cáo: ${DUONG_DAN_BAO_CAO}`)
}

chinh().catch((e) => {
  console.error(String((e as Error).message))
  process.exit(1)
})
