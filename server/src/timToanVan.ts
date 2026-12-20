// server/src/timToanVan.ts
//
// Tìm toàn văn cho API agent. Ba việc: (1) lấy text
// theo block của từng trang qua cache trong RAM khoá theo `updated_at` của
// Postgres, (2) khớp sau `normalizeForSearch` của BUNDLE (một bản với app,
// không chép tay), (3) xếp hạng và cắt trích.
//
// Cache là LRU đơn giản bằng thứ tự chèn của `Map`: hit thì delete + set lại để
// đẩy xuống cuối, vượt trần thì xoá key đầu. Doc đang mở trong
// `collab.documents` LUÔN decode lại từ RAM: nó đang được sửa, `updated_at`
// chưa chắc đã đổi (Hocuspocus debounce 2 s). Entry của doc đã xoá tự trôi ra
// theo LRU — `trangSong` là nguồn duyệt nên không cần invalidation chủ động.
import * as Y from 'yjs'
import type { AgentDb, BoChuyenDoi, CollabTrucTiep, TrangMeta } from './agentApi.js'

/**
 * Trần cache text. PHẢI lớn hơn số trang SỐNG của kho lớn nhất đang phục vụ,
 * không phải một con số "đủ lớn" tuỳ ý: `tim()` quét TUẦN TỰ toàn bộ
 * `trangSong` theo cùng một thứ tự mỗi lượt, nên LRU nghiêm ngặt với trần NHỎ
 * HƠN kho là ca thoái hoá kinh điển — trang mà lượt sau cần luôn vừa bị chính
 * lượt trước đuổi ra.
 *
 * Điểm khiến nó đáng phòng xa: vách rơi ĐỘT NGỘT, không dốc dần. Kho ≤ trần thì
 * tỉ lệ trúng 100%; vượt trần đúng MỘT trang thì rơi thẳng về 0%, và mỗi lượt
 * tìm giải mã lại cả kho trong tiến trình Node đang chạy chung với Hocuspocus
 * và `/p/`.
 *
 * Đo trên production: **388 trang sống** (824 blob trong bảng
 * `documents`, phần chênh là trang đã xoá mềm và doc meta — chúng KHÔNG vào
 * `trangSong` nên không tính). Tức trần 500 chưa chạm vách, nhưng 2000 là
 * mua biên an toàn, không phải chữa cháy: kho này từng tăng 813 trang trong
 * một đợt nhập export Notion, nên khoảng cách 388 → 500 mỏng hơn một đợt nhập.
 * Hôm nay không tốn thêm byte nào — cache chỉ giữ tối đa đúng số trang thật.
 */
export const TRAN_CACHE_TEXT = 2000
/**
 * Trần thứ hai, theo BYTE (ước lượng: 2 byte mỗi đơn vị UTF-16 của `goc` +
 * `chuan`), đi kèm trần số trang ở trên: trần trang chỉ chặn SỐ entry, còn
 * một kho 2000 trang mà mỗi trang vài trăm KB chữ vẫn nuốt RAM của tiến trình
 * chạy chung Hocuspocus trên VPS 2 GB. Vượt thì đuổi LRU tới khi đủ — cùng
 * vách "kho > trần = trúng 0%" như trần trang, nên đặt rộng: 64 MiB đủ cho
 * ~30 KB chữ/trang × 2000 trang.
 */
export const TRAN_CACHE_BYTES = 64 * 1024 * 1024
export const SO_TRICH_TOI_DA = 3
export const DAI_TRICH_TOI_DA = 160

export interface KetQuaTim {
  meta: TrangMeta
  khopTieuDe: boolean
  soBlockKhop: number
  trich: string[]
}

export interface TimToanVanDeps {
  db: Pick<AgentDb, 'fetchDocument' | 'fetchDocumentsUpdatedAt'>
  collab: Pick<CollabTrucTiep, 'documents'>
  /** Hàm chứ không phải giá trị: bundle nạp SAU khi app dựng (xem `AgentDeps`). */
  layChuyenDoi: () => Pick<BoChuyenDoi, 'docTextTuUpdate' | 'normalizeForSearch'> | null
}

export interface BoTimToanVan {
  /** `qChuan` đã qua `normalizeForSearch` và không rỗng; `trangSong` đã lọc sống. */
  tim(username: string, trangSong: TrangMeta[], qChuan: string): Promise<KetQuaTim[]>
  kichThuocCache(): number
  /** Tổng byte ước lượng của các entry đang giữ — để test ghim trần byte. */
  byteCache(): number
}

/** Entry cache: text đã decode, HOẶC dấu "doc hỏng ở mốc này" — doc không
 *  decode được cũng phải cache, nếu không mỗi lượt tìm lại decode (ném) và
 *  warn lại đúng trang đó, log đầy theo số lượt tìm. Mốc đổi thì thử lại. */
type EntryText =
  & { /** `updated_at` dạng ms — so bằng `===`, không so Date bằng tham chiếu. */ moc: number; byte: number }
  & ({ hong: false; goc: string[]; chuan: string[] } | { hong: true })

/**
 * Ánh xạ vị trí trên chuỗi ĐÃ chuẩn hoá về vị trí trên chuỗi gốc. Chuẩn hoá
 * từng ký tự gốc rồi cộng dồn độ dài: bỏ dấu kết hợp làm chuỗi ngắn đi (một
 * ký tự gốc có thể thành 0 ký tự chuẩn), nên không thể dùng chung một index.
 * Nếu tổng độ dài lệch với chuỗi chuẩn hoá cả khối (hiếm: chuẩn hoá phụ thuộc
 * ngữ cảnh) thì trả -1 để người gọi lùi về cắt từ đầu block.
 */
function anhXaViTri(goc: string, chuan: string, viTriChuan: number, chuanHoa: (s: string) => string): number {
  let dai = 0
  let i = 0
  for (const ch of goc) {
    if (dai >= viTriChuan) return i
    dai += chuanHoa(ch).length
    i += ch.length
  }
  return dai === chuan.length && viTriChuan >= chuan.length ? goc.length : -1
}

/**
 * Cắt một đoạn ≤ DAI_TRICH_TOI_DA ký tự quanh vị trí khớp, lùi về ranh giới từ
 * (chủ ý của chủ dự án). Không bao giờ cắt mất phần khớp: chỉ lùi
 * đầu đoạn tới trước vị trí khớp và cuối đoạn tới sau vị trí khớp.
 * `viTriChuan`/`doDaiKhop` tính trên `chuan`; đoạn lấy từ `goc`.
 */
export function catTrich(
  goc: string, chuan: string, viTriChuan: number, doDaiKhop: number,
  // Bắt buộc, KHÔNG mặc định hàm đồng nhất: một caller tương lai quên truyền
  // sẽ nhận toạ độ SAI ÂM THẦM (map trên `goc` như thể nó đã chuẩn hoá) thay
  // vì lỗi biên dịch.
  chuanHoa: (s: string) => string,
): string {
  if (goc.length <= DAI_TRICH_TOI_DA) return goc
  const dauKhop = anhXaViTri(goc, chuan, viTriChuan, chuanHoa)
  if (dauKhop < 0) return goc.slice(0, DAI_TRICH_TOI_DA).trimEnd()
  const cuoiKhopChuan = Math.min(chuan.length, viTriChuan + doDaiKhop)
  const cuoiKhopTam = anhXaViTri(goc, chuan, cuoiKhopChuan, chuanHoa)
  const cuoiKhop = cuoiKhopTam < 0 ? Math.min(goc.length, dauKhop + doDaiKhop) : cuoiKhopTam
  // Vùng khớp tự nó đã ≥ trần (query dài, tới 200 ký tự ở route /search):
  // co hẹp bình thường sẽ làm `nua` âm và cắt ĐÈ lên phần khớp. Ngoại lệ có
  // chủ đích — trả trọn phần khớp, chấp nhận đoạn trích vượt DAI_TRICH_TOI_DA,
  // vì giữ trọn khớp quan trọng hơn giữ đúng trần.
  if (cuoiKhop - dauKhop >= DAI_TRICH_TOI_DA) return goc.slice(dauKhop, cuoiKhop).trim()
  const nua = Math.floor((DAI_TRICH_TOI_DA - (cuoiKhop - dauKhop)) / 2)
  let dau = Math.max(0, dauKhop - nua)
  let cuoi = Math.min(goc.length, dau + DAI_TRICH_TOI_DA)
  if (dau > 0) {
    const cach = goc.indexOf(' ', dau)
    if (cach !== -1 && cach < dauKhop) dau = cach + 1
  }
  if (cuoi < goc.length) {
    const cach = goc.lastIndexOf(' ', cuoi)
    if (cach > cuoiKhop) cuoi = cach
  }
  return goc.slice(dau, cuoi).trim()
}

export function taoBoTimToanVan(
  deps: TimToanVanDeps, tranCache = TRAN_CACHE_TEXT, tranByte = TRAN_CACHE_BYTES,
): BoTimToanVan {
  const cache = new Map<string, EntryText>()
  let tongByte = 0

  const xoaCache = (ten: string) => {
    const cu = cache.get(ten)
    if (cu === undefined) return
    tongByte -= cu.byte
    cache.delete(ten)
  }
  const ghiCache = (ten: string, entry: EntryText) => {
    xoaCache(ten)
    cache.set(ten, entry)
    tongByte += entry.byte
    // Đuổi LRU theo CẢ hai trần; entry vừa ghi có thể tự nó vượt trần byte —
    // vòng lặp dừng khi map rỗng, không kẹt.
    while (cache.size > tranCache || tongByte > tranByte) {
      const dauTien = cache.keys().next().value
      if (dauTien === undefined) break
      xoaCache(dauTien)
    }
  }
  const uocByte = (goc: string[], chuan: string[]): number => {
    let n = 0
    for (const s of goc) n += s.length
    for (const s of chuan) n += s.length
    return n * 2
  }

  /** Text theo block của một trang, hoặc `null` khi doc hỏng (đã warn).
   *  `moc` đã được TRA SẴN theo lô (xem `tim()`). `undefined` có HAI nguyên
   *  nhân, không phải một: trang chưa có document trong Postgres, HOẶC lúc
   *  chốt `canTra` nó còn nằm trong `collab.documents` nên bị loại khỏi truy
   *  vấn gộp. Trường hợp sau vẫn có thể rơi xuống đây nếu Hocuspocus gỡ doc
   *  khỏi RAM trước khi vòng lặp chạy tới trang đó. Nên `undefined` KHÔNG được
   *  suy thẳng thành "trang rỗng" — phải đọc db một lần nữa mới biết. */
  const layText = async (
    ten: string, id: string, moc: number | undefined,
    chuyenDoi: Pick<BoChuyenDoi, 'docTextTuUpdate' | 'normalizeForSearch'>,
  ): Promise<{ goc: string[]; chuan: string[] } | null> => {
    const decode = (update: Uint8Array): { goc: string[]; chuan: string[] } | null => {
      try {
        const goc = chuyenDoi.docTextTuUpdate(update)
        return { goc, chuan: goc.map((b) => chuyenDoi.normalizeForSearch(b)) }
      } catch (err) {
        console.warn(`[agent] tìm toàn văn: bỏ trang ${id} — doc không decode được: ${String(err)}`)
        return null
      }
    }
    const trongRam = deps.collab.documents.get(ten)
    if (trongRam !== undefined) {
      try {
        return decode(Y.encodeStateAsUpdate(trongRam))
      } catch (err) {
        // `Y.encodeStateAsUpdate` được gọi làm đối số cho `decode` nên một
        // Y.Doc RAM lỗi ném lỗi ở BƯỚC ENCODE, trước khi vào try/catch bên
        // trong `decode` (try/catch đó chỉ bọc `docTextTuUpdate`) — bọc thêm
        // lớp này để một doc lỗi không sập cả truy vấn nhiều trang.
        console.warn(`[agent] tìm toàn văn: bỏ trang ${id} — doc RAM không encode được: ${String(err)}`)
        return null
      }
    }
    if (moc === undefined) {
      // Không có mốc thì không khoá được cache, nhưng vẫn phải đọc: trả rỗng
      // ngay ở đây làm NỘI DUNG của đúng trang người dùng vừa đóng biến mất
      // khỏi kết quả, không log, không lỗi, agent không có cách nào biết.
      // Trang thật sự chưa có document thì `fetchDocument` trả `null` và ta
      // vẫn ra rỗng — chỉ tốn thêm một round-trip cho ca hiếm đó.
      const chuaCache = await deps.db.fetchDocument(ten)
      return chuaCache === null ? { goc: [], chuan: [] } : decode(chuaCache)
    }
    const co = cache.get(ten)
    if (co !== undefined && co.moc === moc) {
      ghiCache(ten, co)
      return co.hong ? null : co
    }
    const update = await deps.db.fetchDocument(ten)
    if (update === null) return { goc: [], chuan: [] }
    const ra = decode(update)
    ghiCache(ten, ra === null ? { moc, hong: true, byte: 0 } : { moc, hong: false, byte: uocByte(ra.goc, ra.chuan), ...ra })
    return ra
  }

  return {
    async tim(username, trangSong, qChuan) {
      const chuyenDoi = deps.layChuyenDoi()
      if (chuyenDoi === null) return []
      const tenTrang = (meta: TrangMeta) => `${username}/page:${meta.id}`
      // Một round-trip Postgres cho TOÀN BỘ `updated_at` của lượt tìm này,
      // thay N lời gọi tuần tự (kho 383 trang
      // × ~2 lời gọi/trang mỗi request). Trang đang mở trong RAM không cần
      // moc (nhánh RAM ở `layText` trả sớm) nên loại khỏi truy vấn — vẫn gọi
      // dù mảng rỗng để giữ bất biến "gọi đúng một lần mỗi `tim()`".
      const canTra = trangSong.map(tenTrang).filter((ten) => !deps.collab.documents.has(ten))
      const mocMap = await deps.db.fetchDocumentsUpdatedAt(canTra)
      const ra: KetQuaTim[] = []
      for (const meta of trangSong) {
        const khopTieuDe = chuyenDoi.normalizeForSearch(meta.title).includes(qChuan)
        const ten = tenTrang(meta)
        const text = await layText(ten, meta.id, mocMap.get(ten)?.getTime(), chuyenDoi)
        if (text === null) {
          // Doc hỏng (`layText` đã warn). Nội dung không đọc được, nhưng khớp
          // TIÊU ĐỀ không cần đọc nội dung — bỏ hẳn trang ở đây làm
          // `?noiDung=1` trả ÍT hơn `/search` thường cho cùng truy vấn, và
          // agent ingest (chỉ gọi đường `noiDung=1`) sẽ kết luận "chưa có
          // trang liên quan" rồi tạo trang wiki TRÙNG.
          if (khopTieuDe) ra.push({ meta, khopTieuDe, soBlockKhop: 0, trich: [] })
          continue
        }
        const trich: string[] = []
        let soBlockKhop = 0
        for (let i = 0; i < text.chuan.length; i++) {
          const vt = text.chuan[i].indexOf(qChuan)
          if (vt === -1) continue
          soBlockKhop++
          if (trich.length < SO_TRICH_TOI_DA) {
            trich.push(catTrich(text.goc[i], text.chuan[i], vt, qChuan.length, chuyenDoi.normalizeForSearch))
          }
        }
        if (khopTieuDe || soBlockKhop > 0) ra.push({ meta, khopTieuDe, soBlockKhop, trich })
      }
      ra.sort((a, b) =>
        Number(b.khopTieuDe) - Number(a.khopTieuDe) ||
        b.soBlockKhop - a.soBlockKhop ||
        a.meta.order - b.meta.order,
      )
      return ra
    },
    kichThuocCache: () => cache.size,
    byteCache: () => tongByte,
  }
}
