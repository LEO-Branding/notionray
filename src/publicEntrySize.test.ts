import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import {
  DIST_ASSETS_DIR,
  distPublicEntryBundleName,
  gzipBytesOf,
  staticChunkClosure,
} from './test/ensureFreshDistBuild'

// Đo 2.865 B; trần 2.990, dư địa 125 B (gzip lệch vài byte giữa các bản zlib
// trên CI nên dư địa phải đủ chống ồn). Sửa CẢ số đo lẫn trần khi nới, VÀ đo lại
// sau mỗi đợt vá đụng nguồn: vá nguồn từng làm số ở đây lệch mà không sensor nào đỏ.
//
// Những thứ nằm trong entry này:
// - `headerBearer()` (đọc localStorage một lần), hai nhánh 401/403 trỏ tới chunk lazy
//   `ManChiaSeRieng` (câu chữ + nút đăng nhập KHÔNG nằm ở đây), cờ `laChu`/`coKhoa`
//   và một <a> Sao chép. Nhánh 401 đọc `error` của thân để tách màn `khoa-hong`
//   (key trên máy bị thu hồi) khỏi `can-dang-nhap` — link công khai cũng 401 khi
//   key hỏng nên không được nói "chia sẻ riêng".
// - Nhánh `FormDien` lazy: một `lazy()` cạnh `PublicToc` + một nhánh render
//   `state.form === null ? editorEl : <LazyChunkBoundary>…</LazyChunkBoundary>` bọc
//   Editor trong ngữ cảnh điền. UI điền thật — input, nút gửi, nháp localStorage —
//   nằm trong chunk `FormDien`, KHÔNG cộng vào trần này. `LazyChunkBoundary` +
//   `Suspense` riêng cho `FormDien` để chunk này tải hỏng không hạ cả trang; ba
//   field `cheDo`/`yeuCauDanhTinh`/`dongNhan` tương thích backend cũ — so
//   `=== 'form'`/`=== true` chứ không `??`, vì backend cũ thiếu field nghĩa là
//   "trang thường", không phải "để mặc định".
// - Bootstrap i18n (`khoiDongNgonNgu(...).then` bọc `createRoot`) nằm gọn trong trần
//   vì chữ Việt viết thẳng của PublicPage đã rời entry sang chunk catalog `congKhai`.
//
// Trần này KHÔNG phải để tiết kiệm 2 KB. Nó là chuông báo khi có ai vô tình
// kéo app chính vào trang công khai: chỉ cần lỡ import một thứ chạm editor
// hay store là entry nhảy từ 2 KB lên hàng trăm KB. Nới trần khi có tính năng
// thật là chính đáng; nới theo phản xạ vài lần thì chuông hết kêu.
//
// Ví dụ về việc trần làm đúng việc: nút đổi bề rộng
// cột cần một icon thay cho hai ký tự `<>`. Vẽ bằng JSX đội entry lên 2333 B
// dù đã rút còn một `path` và đẩy hết thuộc tính sang CSS. Cách thoát không
// phải nới trần mà là đặt icon TRỌN trong CSS bằng mask (xem
// `.public-width-toggle::before` trong App.css) — phần JS về 0 byte.
//
// Nợ: `cotModel` không nằm trong entry này (0 lần xuất hiện), mà nằm trong chunk
// tải-ngay `pageLinkBridge`, thứ trần NÀY không nhìn thấy đồng nào. Phần thu
// hồi được ~790 B gzip (gồm `demMucBiBo` và các nhánh đếm của nó). Đẩy `cotModel`
// khỏi chunk đó bằng cách cho `Editor` nhận chuỗi JSON thô và tự parse sẽ thu
// hồi số đó ở TRẦN THỨ HAI bên dưới (80 000 B) — KHÔNG phải ở trần này (chỉ
// thu được ~8 B ở đây, không đáng đổi kiến trúc). Kích hoạt khi trần 80 000 B
// còn dưới ~1 000 B dư địa, không phải khi trần này đỏ.
//
// Đồng bộ phụ đề ↔ trình phát: `Editor.tsx` (mà trang công khai nạp bằng `lazy()`)
// đăng ký `YoutubeSyncExtension`, nên `timDuLieu`/`thoiGian`/`youtubeModel`/
// `youtubeBus` có thêm một bên import NGOÀI hai chunk lazy `YoutubeBlockUI`/`Player`
// — Rollup tách phần dùng chung ra chunk riêng. Không một byte nào là mã mới trong
// file entry: phần tăng chỉ là TÊN của hai chunk (`timDuLieu-*.js`,
// `youtubeBus-*.js`) trong mảng dep của đường lazy (~38 B). Đây chính là cơ chế
// đã ghi ở docblock `YoutubeBlock.tsx` (context đọc ở block cha để không tạo chunk
// thứ ba), lần này KHÔNG né được: một plugin cấp tài liệu buộc phải đọc luật "hàng
// nào hợp lệ" và luật đọc giờ, mà chép lại hai luật đó vào bundle tải-ngay là đúng
// thứ trôi lệch mà `layChiSoHangHopLe` được export ra để tránh. Lượng mã THẬT khách
// vãng lai tải ngay không đổi: hai chunk kia vẫn lazy.
const PUBLIC_ENTRY_GZIP_LIMIT = 2_990

// Đo 79.710 B qua các chunk tải-ngay; trần = 80.000, dư địa 290 B = 0,36%.
// Sửa CẢ số đo lẫn trần khi nới — và cả khi chỉ đo lại mà không nới. Số này tăng
// từng nấc do `demMucBiBo` và các nhánh đếm ép-kiểu/cắt-chuỗi của nó (hơn 300 B).
//
// Con số này là thứ quyết định khi nào trả nợ `cotModel` ghi ở trần bên trên:
// ngưỡng kích hoạt là "dư địa dưới ~1.000 B". NGƯỠNG ĐÓ ĐÃ CHẠM (dư địa 290 B). Nói
// cách khác: tính năng kế tiếp nào đụng `cotModel` phải trả nợ đó TRƯỚC, chứ
// không nới trần này. Đồng bộ phụ đề không đụng `cotModel` nên không phải nó
// trả — phần nó thêm vào đây chỉ là tên hai chunk, xem đoạn trần bên trên.
//
// VÌ SAO `demMucBiBo` đội chunk tải-ngay dù trang công khai không hề gọi nó:
// tree-shaking KHÔNG cắt qua ranh giới chunk DÙNG CHUNG. `cotModel` nằm trong
// `pageLinkBridge`, mà app chính có dùng `demMucBiBo`, nên nó ở lại chunk đó và
// trang công khai vẫn phải tải. Muốn cắt thật thì phải TÁCH FILE, không phải
// trông vào tree-shaking.
//
// WHY cần trần THỨ HAI bên cạnh cái ở trên: trần entry đo đúng MỘT file
// entry, mà rollup lại đẩy phần dùng chung sang chunk hàng xóm — hiện là
// `pageLinkBridge-*.js` (~75 KB gzip, được `modulepreload` trong
// dist/public.html). Nên "chuông báo khi ai kéo app chính vào trang công khai"
// mà comment ở trên mô tả có thể im lặng trong khi lượng tải thật của trang
// công khai gấp 34 lần con số nó canh. Gate của app chính cũng cần cùng cách đo
// này (xem bundleEntrySize.test.ts).
//
// GIỮ cả hai chứ không thay thế: trần entry có độ nhạy tới từng chục byte
// (nó đã bắt được một icon JSX làm đội 33 B), thứ mà một trần 80 KB không bao
// giờ thấy. Hai phép đo canh hai lớp hồi quy khác nhau.
const PUBLIC_EAGER_GZIP_LIMIT = 80_000

function requirePublicEntry(): string {
  const entry = distPublicEntryBundleName()
  if (entry === null) throw new Error('Không đọc được entry script từ dist/public.html')
  return entry
}

describe('kích thước entry trang công khai', () => {
  it(`entry public gzip ≤ ${PUBLIC_ENTRY_GZIP_LIMIT} B`, () => {
    const gzipped = gzipSync(readFileSync(join(DIST_ASSETS_DIR, requirePublicEntry())))
    // eslint-disable-next-line no-console
    console.log(`[bundle] entry public gzip: ${gzipped.byteLength} B (trần ${PUBLIC_ENTRY_GZIP_LIMIT})`)
    expect(gzipped.byteLength).toBeLessThanOrEqual(PUBLIC_ENTRY_GZIP_LIMIT)
  })

  it(`toàn bộ chunk tải-ngay của trang công khai gzip ≤ ${PUBLIC_EAGER_GZIP_LIMIT} B`, () => {
    const chunks = staticChunkClosure(requirePublicEntry())
    const tong = gzipBytesOf(chunks)
    // eslint-disable-next-line no-console
    console.log(
      `[bundle] public tải-ngay gzip: ${tong} B qua ${chunks.length} chunk (trần ${PUBLIC_EAGER_GZIP_LIMIT})`,
    )
    expect(tong).toBeLessThanOrEqual(PUBLIC_EAGER_GZIP_LIMIT)
  })

  // Assertion NỘI DUNG: đây mới đúng là thứ mà "kéo app chính vào trang công
  // khai" trông như thế nào. Trang công khai render nội dung đã lưu, KHÔNG dựng
  // editor — một chunk tải-ngay chứa BlockNote/ProseMirror nghĩa là ai đó vừa
  // import tĩnh xuyên qua ranh giới hai entry, dù tổng byte có thể vẫn dưới
  // trần.
  it('không chunk tải-ngay nào của trang công khai chứa BlockNote/ProseMirror', () => {
    const dinhLiu = staticChunkClosure(requirePublicEntry()).filter((name) =>
      /ProseMirror|blockContainer|BlockNoteEditor/.test(
        readFileSync(join(DIST_ASSETS_DIR, name), 'utf8'),
      ),
    )
    expect(dinhLiu).toEqual([])
  })
})
