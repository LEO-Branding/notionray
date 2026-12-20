import { useEffect, useMemo, useRef, useState } from 'react'
import { danhDauDaXem, docPhanHoi, docTatCaPhanHoi, listPhanHoi, xoaPhanHoi, type PhanHoiChiTiet, type PhanHoiGon } from '../share/formPhanHoiApi'
import { laLinkDaBienMat } from '../share/publicLinksApi'
import { dienGiaiTraLoi, taoCsvPhanHoi } from './xuatCsvPhanHoi'
import { downloadBlob } from '../utils/downloadBlob'
import { tongHop, type CauTongHop } from './tongHopPhanHoi'
import { localeHienTai, t } from '../i18n'
import { kiemTraDuKieu } from '../blocknote/blocks/form/formModel'

export interface PanelPhanHoiProps {
  pageId: string
  onClose: () => void
  onLoi: (message: string) => void
  /** Gọi sau khi đã đánh dấu đã xem THÀNH CÔNG ở server — App đưa badge của trang này về 0. */
  onDaXem?: (pageId: string) => void
}

const dinhDang = (iso: string) => new Date(iso).toLocaleString(localeHienTai(), { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })

/**
 * "(xác minh)" chỉ khi nộp lúc link đang `dich_danh` — `cong_khai` (kể cả
 * có Bearer, `nguoiDungId` vẫn được ghi) là email TỰ KHAI, không phải điều
 * server xác minh được (xem `formPhanHoi.ts` nhánh `nguoiNop`).
 */
function NhanDanhTinh({ p }: { p: PhanHoiGon }) {
  return p.nguoiDungId != null && p.phamViLucNop === 'dich_danh'
    ? <span className="phan-hoi-xac-minh">{t('khung.form.phanHoi.xacMinh')}</span>
    : <span className="phan-hoi-tu-khai">{t('khung.form.phanHoi.tuKhai')}</span>
}

// Chép tay từ `QuestionInputs.tsx` thay vì import — cố tình, KHÔNG phải quên
// dọn. `QuestionInputs.tsx` hiện chỉ được app chính (qua `Editor` lazy) và
// trang công khai (qua `FormDien` lazy) chạm tới, mỗi bên qua MỘT ranh giới
// chunk động. `PanelPhanHoi` cũng là chunk lazy (`Main.tsx`), nhưng import tĩnh
// từ đây là thêm một chunk lazy THỨ HAI cùng kéo `QuestionInputs.tsx` (component
// lớn) — rollup tách hẳn nó ra một chunk CHUNG, chunk đó nằm trong closure
// `import()` của `Editor`, nên tên file mới của nó bị GHI THẲNG vào bảng
// `__vite__mapDeps` của chính entry trang công khai (không phải một chunk lazy
// khác), đội `publicEntrySize` từ 2447 lên 2465 B dù trang công
// khai không hề dùng `PanelPhanHoi`. Bốn dòng JSX này quá nhỏ để đáng đánh đổi
// đó — xem `src/publicEntrySize.test.ts` trước khi "dọn" lại thành import.
function DauBatBuoc() {
  return (
    <span className="form-question-bat-buoc">
      <span aria-hidden="true">*</span>
      <span className="sr-only">{t('khung.form.phanHoi.batBuoc')}</span>
    </span>
  )
}

/** Cỡ trang cho `listPhanHoi` (danh sách hiện + "Tải thêm") — không liên quan
 * `GIOI_HAN_CHI_TIET` bên `docTatCaPhanHoi` (dùng cho tab Tổng hợp/CSV). */
const GIOI_HAN_TRANG = 50

/** Trạng thái tải HẾT chi tiết — dùng chung cho Xuất CSV và (Lượt 7b) tab Tổng
 * hợp. Cache ở nhánh `xong` để đổi tab qua lại hay xuất CSV nhiều lần không
 * tải lại; mọi thao tác đổi dữ liệu (xoá, 404) phải reset về `chua`. */
type TongHopTrangThai =
  | { kind: 'chua' }
  | { kind: 'dang-tai'; daTai: number; tong: number }
  | { kind: 'loi' }
  | { kind: 'xong'; ds: PhanHoiChiTiet[] }

type Tab = 'danh-sach' | 'tong-hop'

/**
 * Panel phải "Phản hồi" của trang form — cùng vỏ CSS với LichSuPhienBan nhưng
 * KHÔNG ẩn editor (không có bản xem). Chi tiết phản hồi đọc từ SNAPSHOT câu hỏi
 * của chính nó, không từ doc hiện tại. Xoá: hai bước inline, không window.confirm.
 */
export default function PanelPhanHoi({ pageId, onClose, onLoi, onDaXem }: PanelPhanHoiProps) {
  const panelRef = useRef<HTMLElement>(null)
  const [ds, setDs] = useState<PhanHoiGon[] | null>(null)
  // Tab hiện hành — reset về 'danh-sach' mỗi khi đổi trang/Tải lại (cùng effect
  // xoá cache Tổng hợp bên dưới): dữ liệu tổng hợp cũ không còn đúng thì tab
  // đang xem nó cũng nên nhường chỗ.
  const [tab, setTab] = useState<Tab>('danh-sach')
  // Tổng thật trong DB — đọc từ server phân trang theo cursor, không có
  // trần cứng: dùng thẳng cho tiêu đề, không cần so `tong > ds.length`.
  const [tong, setTong] = useState(0)
  // Cursor trang kế — `null` nghĩa là đã hết, ẩn nút "Tải thêm".
  const [tiep, setTiep] = useState<string | null>(null)
  const [dangTaiThem, setDangTaiThem] = useState(false)
  // Lỗi tải là trạng thái RIÊNG, không fallback `[]`: toast của App chỉ sống
  // 7 s, sau đó panel mà hiện "Chưa có phản hồi nào (0)" là nói dối chủ form.
  const [loiTai, setLoiTai] = useState(false)
  const [chon, setChon] = useState<PhanHoiChiTiet | null>(null)
  const [xacNhan, setXacNhan] = useState(false)
  const [dangXuat, setDangXuat] = useState(false)
  // Dùng cho Xuất CSV (và Lượt 7b: tab Tổng hợp) — tải HẾT chi tiết theo
  // cursor riêng với danh sách gọn ở trên, cache lại để không tải trùng.
  const [tongHopTrangThai, setTongHopTrangThai] = useState<TongHopTrangThai>({ kind: 'chua' })
  // Promise của lượt `docTatCa` ĐANG chạy — bấm Xuất CSV trong lúc tab Tổng
  // hợp còn "Đang tải…" (hoặc ngược lại) gọi `docTatCa` lần hai trước khi
  // lượt đầu kịp ghi `tongHopTrangThai: 'xong'` (cổng cache-check ở đầu hàm
  // chưa kịp thấy); giữ promise ở đây để lượt hai dùng lại thay vì bắn thêm
  // một vòng `docTatCaPhanHoi` song song.
  const dangTaiHetRef = useRef<Promise<PhanHoiChiTiet[] | null> | null>(null)
  // Thế hệ dữ liệu — tăng mỗi khi cache Tổng hợp bị huỷ (xoá/404 một dòng,
  // đổi trang, Tải lại). Lượt `docTatCa` đang bay ghi nhớ thế hệ lúc bắt đầu;
  // về tới nơi mà thế hệ đã khác thì kết quả đó chứa dòng vừa xoá (hoặc thuộc
  // trang/lượt trước) → KHÔNG được ghi vào cache, không thì tab Tổng hợp/CSV
  // kế tiếp dùng số cũ mà không có lỗi gì.
  const theHeRef = useRef(0)
  const huyCacheTongHop = () => {
    theHeRef.current += 1
    dangTaiHetRef.current = null
    setTongHopTrangThai({ kind: 'chua' })
  }
  // Đếm lượt bấm "Tải lại" — CÙNG khuôn `lanTai` của LichSuPhienBan. Effect nạp
  // bên dưới chỉ phụ thuộc [pageId, lanTai], KHÔNG phụ thuộc `onLoi`: Main
  // truyền `onLoi` là arrow function inline (định danh mới mỗi lần Main
  // render), nên đưa thẳng nó vào deps sẽ nạp lại API mỗi lần Main render chứ
  // không chỉ khi thật sự cần.
  const [lanTai, setLanTai] = useState(0)

  // `onLoi` MỚI NHẤT qua ref — cùng khuôn `apiBaiVietRef` ở Main.tsx: gán
  // thẳng trong thân render (không cần effect riêng), effect nạp bên dưới đọc
  // qua ref nên không phải liệt kê `onLoi` vào deps của nó.
  const onLoiRef = useRef(onLoi)
  onLoiRef.current = onLoi
  const onDaXemRef = useRef(onDaXem)
  onDaXemRef.current = onDaXem

  // Panel không modal (không overlay chặn tương tác, không focus trap) — đưa
  // focus vào panel lúc mở để Esc có tác dụng ngay, cùng khuôn LichSuPhienBan;
  // trả focus về nút "Phản hồi" là việc của Main lúc đóng.
  useEffect(() => { panelRef.current?.focus() }, [])

  // Đổi trang hay bấm "Tải lại" đều phải xoá cache Tổng hợp — dữ liệu cũ
  // (nếu còn) sẽ thuộc pageId hoặc lượt tải trước, không còn đúng nữa.
  useEffect(() => {
    let huy = false
    setLoiTai(false)
    huyCacheTongHop()
    setTab('danh-sach')
    listPhanHoi(pageId, { gioiHan: GIOI_HAN_TRANG })
      .then((kq) => {
        if (huy) return
        setDs(kq.phanHoi)
        setTong(kq.tong)
        setTiep(kq.tiep)
        // Mốc đã xem đặt Ở SERVER sau khi danh sách về. Chỉ lỗi PATCH bị
        // nuốt im lặng (badge tự đúng lại ở lượt poll kế); dùng `.then(cb, onErr)`
        // thay vì `.then(cb).catch(...)` để lỗi NÉM TỪ `onDaXemRef.current` (App)
        // không bị `.catch` phía sau nuốt luôn — chỉ nhánh reject của
        // `danhDauDaXem` mới được nuốt.
        danhDauDaXem(pageId)
          .then(() => { if (!huy) onDaXemRef.current?.(pageId) }, () => {})
      })
      .catch((error: unknown) => {
        if (huy) return
        onLoiRef.current(error instanceof Error ? error.message : t('khung.form.phanHoi.khongTai'))
        setDs(null)
        setLoiTai(true)
      })
    return () => { huy = true }
  }, [pageId, lanTai])
  useEffect(() => { setXacNhan(false) }, [chon])

  const taiThem = async () => {
    if (tiep === null || dangTaiThem) return
    setDangTaiThem(true)
    try {
      const kq = await listPhanHoi(pageId, { gioiHan: GIOI_HAN_TRANG, sau: tiep })
      setDs((d) => [...(d ?? []), ...kq.phanHoi])
      setTong(kq.tong)
      setTiep(kq.tiep)
    } catch (error) {
      onLoi(error instanceof Error ? error.message : t('khung.form.phanHoi.khongTaiThem'))
    } finally {
      setDangTaiThem(false)
    }
  }

  // Gỡ một dòng khỏi panel — dùng chung cho xoá thành công VÀ 404 (link đã
  // biến mất phía server, ví dụ bị xoá ở thiết bị khác). Huỷ luôn cache Tổng
  // hợp vì dữ liệu đã đổi, không thì tab Tổng hợp/CSV tiếp theo dùng số cũ.
  const goDong = (id: string) => {
    setDs((d) => (d ?? []).filter((p) => p.id !== id))
    setTong((n) => Math.max(0, n - 1))
    setChon((c) => (c?.id === id ? null : c))
    huyCacheTongHop()
  }

  const moChiTiet = async (id: string) => {
    try {
      setChon(await docPhanHoi(pageId, id))
    } catch (error) {
      if (laLinkDaBienMat(error)) {
        goDong(id)
        onLoi(t('khung.form.phanHoi.khongConTonTai'))
        return
      }
      onLoi(error instanceof Error ? error.message : t('khung.form.phanHoi.khongTai'))
    }
  }
  const xoa = async () => {
    if (chon === null) return
    const id = chon.id
    try {
      await xoaPhanHoi(pageId, id)
      goDong(id)
    } catch (error) {
      if (laLinkDaBienMat(error)) {
        goDong(id)
        onLoi(t('khung.form.phanHoi.khongConTonTai'))
        return
      }
      onLoi(error instanceof Error ? error.message : t('khung.form.phanHoi.khongXoa'))
    }
  }

  /** Tải HẾT chi tiết cho Xuất CSV (và Lượt 7b: tab Tổng hợp) — cache ở
   * `tongHopTrangThai`, chỉ tải lại sau khi `goDong` xoá cache. */
  const docTatCa = (): Promise<PhanHoiChiTiet[] | null> => {
    if (tongHopTrangThai.kind === 'xong') return Promise.resolve(tongHopTrangThai.ds)
    if (dangTaiHetRef.current !== null) return dangTaiHetRef.current
    setTongHopTrangThai({ kind: 'dang-tai', daTai: 0, tong })
    const theHe = theHeRef.current
    // Lượt này còn "sống" khi chưa có `huyCacheTongHop` nào chen vào giữa —
    // mọi lần ghi state bên dưới đều phải qua cổng này (cả tiến độ lẫn kết quả).
    const conSong = () => theHe === theHeRef.current
    const chay = async (): Promise<PhanHoiChiTiet[] | null> => {
      try {
        const ketQua = await docTatCaPhanHoi(pageId, (daTai, tongMoi) => { if (conSong()) setTongHopTrangThai({ kind: 'dang-tai', daTai, tong: tongMoi }) })
        if (!conSong()) {
          onLoi(t('khung.form.phanHoi.daThayDoi'))
          return null
        }
        setTongHopTrangThai({ kind: 'xong', ds: ketQua })
        return ketQua
      } catch (error) {
        if (!conSong()) return null
        setTongHopTrangThai({ kind: 'loi' })
        onLoi(error instanceof Error ? error.message : t('khung.form.phanHoi.khongTai'))
        return null
      } finally {
        // `huyCacheTongHop` có thể đã xoá ref rồi gán lượt MỚI vào — chỉ xoá
        // khi ref vẫn là chính lượt này.
        if (dangTaiHetRef.current === promise) dangTaiHetRef.current = null
      }
    }
    const promise = chay()
    dangTaiHetRef.current = promise
    return promise
  }
  // Chọn tab — vào "Tổng hợp" LẦN ĐẦU (cache còn `chua`) mới tự tải; các lượt
  // sau tái dùng cache tới khi bị `goDong`/đổi trang xoá.
  const chonTab = (ma: Tab) => {
    setTab(ma)
    if (ma === 'tong-hop' && tongHopTrangThai.kind === 'chua') void docTatCa()
  }
  const xuatCsv = async () => {
    if (dangXuat) return
    setDangXuat(true)
    try {
      const chiTiet = await docTatCa()
      if (chiTiet === null) return
      try {
        // Dùng chung `downloadBlob` với useXuatTrang/DataSection — không
        // chép tay đường tải file: revoke object URL NGAY sau `click()` là
        // điều `downloadBlob.ts` cảnh báo có thể khiến một số trình duyệt huỷ
        // download đang dang dở.
        downloadBlob(`phan-hoi-${pageId}.csv`, taoCsvPhanHoi(chiTiet), 'text/csv;charset=utf-8')
      } catch {
        // Phải bọc: nếu không, lỗi ném ra ngoài thành unhandled rejection và nút
        // "đơ" mà không ai biết vì sao.
        onLoi(t('khung.form.phanHoi.khongXuatCsv'))
      }
    } finally {
      setDangXuat(false)
    }
  }
  const dongKhiEsc = (e: React.KeyboardEvent) => { if (e.key === 'Escape') onClose() }

  return (
    <>
      {/* Mobile: backdrop bấm để đóng (CSS chỉ hiện < 768px) — cùng khuôn
          `.lich-su-backdrop` của LichSuPhienBan. */}
      <div className="lich-su-backdrop" data-testid="phan-hoi-backdrop" aria-hidden="true" onClick={onClose} />
      <aside
        ref={panelRef}
        className="lich-su-panel phan-hoi-panel"
        data-testid="phan-hoi-panel"
        aria-label={t('khung.form.phanHoi.ten')}
        tabIndex={-1}
        onKeyDown={dongKhiEsc}
      >
        <div className="lich-su-panel-dau">
          <h3 className="lich-su-panel-tieu-de">
            {ds !== null ? t('khung.form.phanHoi.tieuDeCoSo', { tong }) : t('khung.form.phanHoi.ten')}
          </h3>
          <div className="phan-hoi-dau-nut">
            <button type="button" className="phan-hoi-nut-nho" onClick={() => setLanTai((n) => n + 1)}>{t('khung.form.phanHoi.taiLai')}</button>
            {/* Khoá theo `tong` (số thật trong DB), không theo `ds.length`: xoá hết
                dòng ĐÃ TẢI khi server còn trang sau thì CSV vẫn có dữ liệu để xuất
                (`docTatCa` không đọc `ds`). */}
            <button type="button" className="phan-hoi-nut-nho" disabled={dangXuat || ds === null || tong === 0} onClick={() => void xuatCsv()}>{t('khung.form.phanHoi.xuatCsv')}</button>
            <button type="button" className="phan-hoi-nut-nho" aria-label={t('khung.trang.dong')} onClick={onClose}>✕</button>
          </div>
        </div>
        <div className="phan-hoi-tabs" role="tablist" aria-label={t('khung.form.phanHoi.ten')}>
          {(['danh-sach', 'tong-hop'] as const).map((ma) => (
            <button
              key={ma}
              type="button"
              role="tab"
              id={`phan-hoi-tab-${ma}`}
              aria-selected={tab === ma}
              aria-controls={`phan-hoi-panel-${ma}`}
              tabIndex={tab === ma ? 0 : -1}
              data-testid={`phan-hoi-tab-${ma}`}
              className={tab === ma ? 'phan-hoi-tab active' : 'phan-hoi-tab'}
              onClick={() => chonTab(ma)}
              onKeyDown={(e) => {
                // Roving tabindex như CategoryTabs: ←/→ đổi tab, focus theo.
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
                e.preventDefault()
                const khac = ma === 'danh-sach' ? 'tong-hop' : 'danh-sach'
                chonTab(khac)
                document.getElementById(`phan-hoi-tab-${khac}`)?.focus()
              }}
            >
              {t(ma === 'danh-sach' ? 'khung.form.phanHoi.tabDanhSach' : 'khung.form.phanHoi.tabTongHop')}
            </button>
          ))}
        </div>
        <div className="lich-su-panel-than" role="tabpanel" id={`phan-hoi-panel-${tab}`} aria-labelledby={`phan-hoi-tab-${tab}`}>
          {tab === 'tong-hop' ? (
            <TongHopView trangThai={tongHopTrangThai} onThuLai={() => void docTatCa()} />
          ) : chon !== null ? (
            <div className="phan-hoi-chi-tiet">
              <button type="button" className="phan-hoi-nut-nho" onClick={() => setChon(null)}>{t('khung.form.phanHoi.veDanhSach')}</button>
              <p className="phan-hoi-meta">{dinhDang(chon.nopLuc)} · {chon.ten ?? t('khung.form.phanHoi.anDanh')}{chon.email !== null && <> · {chon.email} <NhanDanhTinh p={chon} /></>}</p>
              <dl className="phan-hoi-cau">
                {chon.cauHoi.map((c) => (
                  <div key={c.blockId} className="phan-hoi-cau-dong">
                    <dt>{c.prompt.trim() === '' ? (c.key || t('khung.form.phanHoi.cauHoi')) : c.prompt}</dt>
                    <dd className={c.kind === 'text' ? 'is-multiline' : undefined}>{dienGiaiTraLoi(c, chon.traLoi[c.blockId] ?? []) || <em>{t('khung.form.phanHoi.chuaTraLoi')}</em>}</dd>
                  </div>
                ))}
              </dl>
              <button
                type="button"
                className={xacNhan ? 'phan-hoi-xoa is-xac-nhan' : 'phan-hoi-xoa'}
                aria-live="polite"
                onClick={xacNhan ? () => void xoa() : () => setXacNhan(true)}
              >
                {t(xacNhan ? 'khung.form.phanHoi.xoaThat' : 'khung.form.phanHoi.xoa')}
              </button>
            </div>
          ) : loiTai ? (
            <p className="phan-hoi-trong" role="alert">{t('khung.form.phanHoi.khongTai')}</p>
          ) : ds === null ? (
            <p className="phan-hoi-trong">{t('khung.form.phanHoi.dangTai')}</p>
          ) : ds.length === 0 && tiep === null ? (
            <p className="phan-hoi-trong">{t('khung.form.phanHoi.chuaCo')}</p>
          ) : (
            <>
              {/* `ds` rỗng mà `tiep` còn = chủ đã xoá hết trang đầu, server vẫn còn
                  dòng — không nói "Chưa có phản hồi nào" (tiêu đề đang nói ngược),
                  chỉ chừa nút Tải thêm. */}
              {ds.length > 0 && (
                <ul className="lich-su-listbox">
                  {ds.map((p) => (
                    <li key={p.id}>
                      <button type="button" className="phan-hoi-dong" onClick={() => void moChiTiet(p.id)}>
                        <span className="phan-hoi-ten">{p.ten ?? t('khung.form.phanHoi.anDanh')}</span>
                        {p.email !== null && <span className="phan-hoi-email">{p.email} <NhanDanhTinh p={p} /></span>}
                        <span className="phan-hoi-luc">{dinhDang(p.nopLuc)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {tiep !== null && (
                <button
                  type="button"
                  className="phan-hoi-nut-nho phan-hoi-tai-them"
                  data-testid="phan-hoi-tai-them"
                  disabled={dangTaiThem}
                  onClick={() => void taiThem()}
                >
                  {t(dangTaiThem ? 'khung.form.phanHoi.dangTai' : 'khung.form.phanHoi.taiThem')}
                </button>
              )}
            </>
          )}
        </div>
      </aside>
    </>
  )
}

interface TongHopViewProps {
  trangThai: TongHopTrangThai
  onThuLai: () => void
}

/**
 * Nội dung tab "Tổng hợp" — thuần hiển thị theo `trangThai` (nạp/huỷ cache là
 * việc của `PanelPhanHoi`/`docTatCa`). `moRong` (câu văn bản đã bấm "Hiện
 * thêm") sống Ở ĐÂY vì chỉ có ý nghĩa trong một lượt xem: `PanelPhanHoi` vẽ
 * `TongHopView` hay nhánh tab Danh sách bằng MỘT nhánh rẽ tại cùng một chỗ
 * trong cây, nên mỗi lần rời rồi quay lại tab Tổng hợp, React coi đây là
 * component MỚI (unmount/mount) — `moRong` tự về rỗng, không cần effect riêng.
 */
function TongHopView({ trangThai, onThuLai }: TongHopViewProps) {
  const [moRong, setMoRong] = useState<Set<string>>(new Set())
  const toggleMoRong = (blockId: string) => {
    setMoRong((s) => {
      const n = new Set(s)
      if (n.has(blockId)) n.delete(blockId)
      else n.add(blockId)
      return n
    })
  }
  const ds = trangThai.kind === 'xong' ? trangThai.ds : null
  const cauHoi = useMemo(() => (ds === null ? [] : tongHop(ds)), [ds])

  if (trangThai.kind === 'loi') {
    return (
      <>
        <p className="phan-hoi-trong" role="alert">{t('khung.form.phanHoi.khongTai')}</p>
        <button type="button" className="phan-hoi-nut-nho" onClick={onThuLai}>{t('khung.form.phanHoi.thuLai')}</button>
      </>
    )
  }
  if (trangThai.kind === 'chua' || trangThai.kind === 'dang-tai') {
    const daTai = trangThai.kind === 'dang-tai' ? trangThai.daTai : 0
    const tong = trangThai.kind === 'dang-tai' ? trangThai.tong : 0
    return <p className="phan-hoi-trong">{t('khung.form.phanHoi.dangTaiTienDo', { daTai, tong })}</p>
  }
  if (ds === null || ds.length === 0) return <p className="phan-hoi-trong">{t('khung.form.phanHoi.chuaCo')}</p>
  return (
    <div className="phan-hoi-tong-hop" data-testid="phan-hoi-tong-hop">
      {cauHoi.map((c) => (
        <section key={c.dinhNghia.blockId} className="phan-hoi-th-cau">
          <h4>{c.nhan}{c.dinhNghia.batBuoc && <DauBatBuoc />}</h4>
          <p className="phan-hoi-meta">
            {t('khung.form.phanHoi.tongHop.daTraLoi', { da: c.daTraLoi, chua: c.chuaTraLoi })}
            {c.khacKieu > 0 && t('khung.form.phanHoi.tongHop.khacKieu', { n: c.khacKieu })}
          </p>
          {theoLoai(c, moRong, toggleMoRong)}
        </section>
      ))}
    </div>
  )
}

/** Diễn giải một `CauTongHop` theo đúng `loai` — thuần JSX, không state riêng
 * (trừ nút "Hiện thêm" của câu văn bản, đọc/ghi qua `moRong` của TongHopView). */
function theoLoai(c: CauTongHop, moRong: Set<string>, toggleMoRong: (blockId: string) => void) {
  switch (c.loai) {
    case 'lua-chon': {
      const mauSo = Math.max(c.daTraLoi, 1)
      return (
        <ul>
          {c.muc.map((m) => (
            <li key={m.id} className="phan-hoi-th-muc">
              <span>{m.label}{m.daXoa && t('khung.form.phanHoi.tongHop.daXoa')} — {m.dem}</span>
              <div className="phan-hoi-th-thanh" style={{ width: `${(m.dem / mauSo) * 100}%` }} />
            </li>
          ))}
        </ul>
      )
    }
    case 'thang':
      return (
        <>
          <ul>
            {c.phanBo.map((n, i) => (
              <li key={i} className="phan-hoi-th-muc">
                <span>{i + 1}/{c.dinhNghia.scaleMax} — {n}</span>
                <div className="phan-hoi-th-thanh" style={{ width: `${(n / Math.max(c.daTraLoi, 1)) * 100}%` }} />
              </li>
            ))}
          </ul>
          <p className="phan-hoi-meta">
            {c.trungBinh === null ? t('khung.form.phanHoi.tongHop.chuaCoDuLieuThang') : t('khung.form.phanHoi.tongHop.trungBinhThang', { tb: c.trungBinh, max: c.dinhNghia.scaleMax })}
            {c.ngoaiThang > 0 && t('khung.form.phanHoi.tongHop.ngoaiThang', { n: c.ngoaiThang })}
          </p>
        </>
      )
    case 'so':
      return (
        <p className="phan-hoi-meta">
          {t('khung.form.phanHoi.tongHop.so', { n: c.n, min: c.min ?? '—', max: c.max ?? '—', tb: c.trungBinh ?? '—', unit: c.dinhNghia.unit })}
        </p>
      )
    case 'tick':
      return <p className="phan-hoi-meta">{t('khung.form.phanHoi.tongHop.tick', { co: c.co, khong: c.chuaTraLoi })}</p>
    case 'ngay':
      return (
        <p className="phan-hoi-meta">
          {t('khung.form.phanHoi.tongHop.ngay', { n: c.n, som: c.somNhat ?? '—', muon: c.muonNhat ?? '—' })}
        </p>
      )
    case 'van-ban': {
      const GIOI_HAN_DONG = 20
      const rong = moRong.has(c.dinhNghia.blockId)
      const hien = rong ? c.dong : c.dong.slice(0, GIOI_HAN_DONG)
      const conLai = c.dong.length - hien.length
      return (
        <>
          {hien.map((d, i) => (
            <blockquote key={i}>
              {d.giaTri}
              <span className="phan-hoi-meta"> — {d.ten ?? t('khung.form.phanHoi.anDanh')} · {dinhDang(d.nopLuc)}</span>
            </blockquote>
          ))}
          {conLai > 0 && (
            <button type="button" className="phan-hoi-nut-nho" onClick={() => toggleMoRong(c.dinhNghia.blockId)}>
              {t('khung.form.phanHoi.tongHop.hienThem', { n: conLai })}
            </button>
          )}
        </>
      )
    }
    default:
      return kiemTraDuKieu(c, null)
  }
}
