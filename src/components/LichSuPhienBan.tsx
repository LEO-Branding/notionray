// src/components/LichSuPhienBan.tsx
//
// "Lịch sử phiên bản" của MỘT trang,
// bố cục kiểu Notion Page history: PANEL bên phải liệt kê mốc (24 giờ + 30
// ngày, gộp mốc liên tiếp cùng hash), còn BẢN XEM read-only (BlockNote trên
// một Y.Doc TẠM trong RAM) THAY vùng editor sống trong `.main-content` —
// Main ẩn editor sống bằng `hidden` chứ KHÔNG unmount, vì Khôi phục đi qua
// `apiBaiViet.thayToanBo` của chính editor đó (Ctrl+Z phải còn).
//
// Component chỉ MOUNT khi đang mở (Main gate bằng `lichSuMo`), unmount là đóng:
// không còn prop `open`, mọi Y.Doc tạm huỷ theo cleanup của state `ban`.
// CHỈ Main.tsx import file này — nó kéo `lichSuApi` (sync/) và `collab/
// conversion`, không được lọt vào đồ thị bundle công khai.
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import * as Y from 'yjs'
import type { CauHinhCot } from '../blocknote/cot/cotModel'
import type { ApiBaiViet } from '../ai/apDungDanY'
import { fragmentToBlocks, soKhoiBiRot } from '../collab/conversion'
import { LoiLichSu, layMocCuaTrang, taiBanSnapshot, type MocSnapshot } from '../lichSuPhienBan/lichSuApi'
import { chiaNhom, gomMoc, type NhomMoc } from '../lichSuPhienBan/gomMoc'
import { nhanMoc } from '../utils/dinhDangThoiGian'
import { t, tSo } from '../i18n'
import LazyChunkBoundary from './LazyChunkBoundary'
import { EditorSkeleton } from './Skeleton'
import Tip from './Tip'
import { IconClose, IconHistory } from './icons'

// Cùng promise cache với Main (module scope, cùng specifier) — chunk Editor
// chỉ tải một lần cho cả trang sống lẫn bản xem.
const Editor = lazy(() => import('./Editor'))

export interface LichSuPhienBanProps {
  onClose: () => void
  pageId: string
  /** Cấu hình cột của trang SỐNG — nằm ở meta workspace, không có trong page doc. */
  cauHinhCot: CauHinhCot
  /** null = Editor trang sống chưa đăng ký → Khôi phục disabled kèm title. */
  apiBaiViet: ApiBaiViet | null
  /**
   * API MỚI NHẤT của Main (đọc từ ref, không qua render) — `hoanTac` sống lâu
   * hơn component này (toast 7 giây sau khi panel đã unmount) nên không thể
   * dựa vào prop; nó so giá trị này với API đã chụp lúc khôi phục để nhận ra
   * editor đã dựng lại/đổi trang (Main trả `null` khi không còn editor).
   */
  layApiBaiViet: () => ApiBaiViet | null
  /** Main dispatch toast "Đã khôi phục… [Hoàn tác]". */
  onKhoiPhucXong: (thongBao: { nhanMoc: string; hoanTac: () => void }) => void
  onLoi: (message: string) => void
  /** Tiêm cho test; mặc định `() => new Date()`. */
  bayGio?: () => Date
  /**
   * Main đang giữ panel thêm một nhịp hoạt ảnh trượt ra. Bản xem in-flow ẩn
   * NGAY (editor sống hiện lại cùng lúc), chỉ panel phải còn trượt.
   */
  dangDong?: boolean
}

type TrangThaiDanhSach =
  | { loai: 'tai' }
  | { loai: 'loi'; message: string }
  | { loai: 'xong'; nhom: NhomMoc[] }

type TrangThaiBan =
  | { loai: 'tai' }
  | { loai: 'loi'; message: string }
  | { loai: 'trong' }
  | { loai: 'hong' }
  /** Server trả 404: mốc đã bị dọn sau khi danh sách được tải. */
  | { loai: 'da-don' }
  /** `moc` gắn vào state để render chỉ dựng Editor khi bản đã tải KHỚP mốc đang chọn.
   *  `soKhoiRot` > 0: bản chụp có khối bản app hiện tại không dựng được —
   *  vẫn xem phần còn lại nhưng KHÔNG cho khôi phục (ghi bản thiếu). */
  | { loai: 'xong'; moc: MocSnapshot; doc: Y.Doc; fragment: Y.XmlFragment; soKhoiRot: number }

const FRAGMENT = 'document-store'

const dinhDangKB = (bytes: number): string => `${Math.max(1, Math.round(bytes / 1024))} KB`

/** id DOM của option theo chỉ số trong `nhom` — dùng cho `aria-activedescendant`. */
const idMoc = (i: number): string => `lich-su-moc-${i}`

const thongDiepLoi = (e: unknown): string =>
  e instanceof LoiLichSu ? e.message : e instanceof Error && e.message !== '' ? e.message : t('khung.lichSu.khongDocDuoc')

function LichSuPhienBan({
  onClose, pageId, cauHinhCot, apiBaiViet, layApiBaiViet, onKhoiPhucXong, onLoi, bayGio = () => new Date(),
  dangDong = false,
}: LichSuPhienBanProps) {
  const panelRef = useRef<HTMLElement>(null)
  const [danhSach, setDanhSach] = useState<TrangThaiDanhSach>({ loai: 'tai' })
  const [chon, setChon] = useState<number>(0)
  const [ban, setBan] = useState<TrangThaiBan>({ loai: 'tai' })
  const [lanTai, setLanTai] = useState(0)
  const [lanTaiBan, setLanTaiBan] = useState(0)
  // Mốc "bây giờ" chốt MỘT LẦN lúc mount (component chỉ sống khi đang mở) —
  // nhãn "Hôm nay/Hôm qua" không nhảy giữa chừng vì render lại.
  const [luc] = useState<Date>(bayGio)

  const nhom = danhSach.loai === 'xong' ? danhSach.nhom : []
  const nhomChon: NhomMoc | undefined = nhom[chon]

  // Panel không modal (không overlay, không focus trap — như Notion): chỉ đưa
  // focus vào panel lúc mở để Esc/mũi tên có tác dụng ngay; trả focus về nút
  // "Lịch sử" là việc của Main lúc đóng.
  useEffect(() => { panelRef.current?.focus() }, [])

  // Tải danh sách khi mount (và khi bấm Thử lại / Tải lại danh sách).
  useEffect(() => {
    let huy = false
    setDanhSach({ loai: 'tai' })
    setChon(0)
    layMocCuaTrang(pageId)
      .then((moc: MocSnapshot[]) => { if (!huy) setDanhSach({ loai: 'xong', nhom: gomMoc(moc) }) })
      .catch((e: unknown) => { if (!huy) setDanhSach({ loai: 'loi', message: thongDiepLoi(e) }) })
    return () => { huy = true }
  }, [pageId, lanTai])

  // Tải bản đang chọn vào Y.Doc tạm. KHÔNG destroy doc ở effect này — vòng đời
  // doc buộc vào chính STATE `ban` giữ nó (effect riêng ngay dưới), không buộc
  // vào lượt chọn: đổi mốc là `ban` đổi → cleanup của giá trị cũ chạy SAU khi
  // `<Editor>` bám doc cũ đã bị gỡ ở cùng lượt commit.
  useEffect(() => {
    if (nhomChon === undefined) return
    let huy = false
    setBan({ loai: 'tai' })
    const { kind, name } = nhomChon.moiNhat
    taiBanSnapshot(pageId, kind, name)
      .then((bytes) => {
        if (huy) return
        const doc = new Y.Doc()
        try {
          Y.applyUpdate(doc, bytes)
        } catch (e) {
          doc.destroy()
          console.error('[lich-su] Snapshot could not be read', { pageId, kind, name }, e)
          setBan({ loai: 'hong' })
          return
        }
        const fragment = doc.getXmlFragment(FRAGMENT)
        // Guard fragment rỗng: snapshot chụp lúc doc chưa có nội dung — KHÔNG
        // được coi là "trang trắng để khôi phục" (bẫy Y.Doc rỗng tới khi nạp).
        if (fragment.length === 0) {
          doc.destroy()
          setBan({ loai: 'trong' })
          return
        }
        // Đếm TRƯỚC khi <Editor> bám fragment: y-prosemirror cắt im lặng khối
        // ngoài schema ngay trên fragment lúc dựng, sau đó không còn dấu vết.
        setBan({ loai: 'xong', moc: nhomChon.moiNhat, doc, fragment, soKhoiRot: soKhoiBiRot(fragment) })
      })
      .catch((e: unknown) => {
        if (huy) return
        // 404 = mốc có trong danh sách nhưng server đã dọn (slot hourly bị tỉa
        // mỗi 15 phút — panel để mở lâu là gặp). "Thử lại" trên route này chỉ
        // lặp 404; đường ra đúng là tải lại DANH SÁCH. Không tự tải lại để
        // tránh vòng lặp nếu server trả 404 cho mọi mốc.
        if (e instanceof LoiLichSu && e.status === 404) setBan({ loai: 'da-don' })
        else setBan({ loai: 'loi', message: thongDiepLoi(e) })
      })
    return () => { huy = true }
  }, [pageId, nhomChon, lanTaiBan])

  // Huỷ Y.Doc TẠM buộc vào chính giá trị `ban` đang giữ nó — kể cả lúc
  // unmount (đóng panel). React chạy hiệu ứng của CON trước CHA nên `<Editor>`
  // bản xem đã gỡ trước khi doc bị destroy.
  useEffect(() => {
    if (ban.loai !== 'xong') return
    const { doc } = ban
    return () => doc.destroy()
  }, [ban])

  const chonTheoPhim = useCallback((e: React.KeyboardEvent<HTMLUListElement>) => {
    if (nhom.length === 0) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setChon((i) => Math.min(nhom.length - 1, i + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setChon((i) => Math.max(0, i - 1)) }
    else if (e.key === 'Home') { e.preventDefault(); setChon(0) }
    else if (e.key === 'End') { e.preventDefault(); setChon(nhom.length - 1) }
    // "Enter/Space chọn": mũi tên đã chọn NGAY nên hai phím này chỉ
    // cần nuốt mặc định (Space cuộn trang) — không đổi state.
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault() }
  }, [nhom.length])

  // Esc đóng từ bất kỳ đâu trong panel hoặc bản xem (không có focus trap để
  // dựa vào Radix). `stopPropagation` để `useSearchShortcut`/sidebar không
  // nhận cùng một Esc.
  const dongKhiEsc = (e: React.KeyboardEvent) => {
    if (e.key !== 'Escape') return
    e.stopPropagation()
    onClose()
  }

  // Cuộn option đang chọn vào khung nhìn khi đổi bằng bàn phím — danh sách có
  // thể dài hơn viewport của panel. jsdom không cài `scrollIntoView` nên guard `?.`.
  useEffect(() => {
    document.getElementById(idMoc(chon))?.scrollIntoView?.({ block: 'nearest' })
  }, [chon])

  const nhanCua = (m: MocSnapshot) => nhanMoc(m.takenAt, luc)

  // Xác nhận hai bước inline — khuôn HAI BƯỚC lấy từ TrashModal (`confirmingId`),
  // còn bước xác nhận tự trở về sau 5 giây. KHÔNG window.confirm.
  // `danhSach` trong deps: danh sách tải lại có thể đặt mốc KHÁC vào cùng chỉ
  // số `chon` — bước 2 không được đứng lại trên mốc mới.
  const [xacNhan, setXacNhan] = useState(false)
  useEffect(() => { setXacNhan(false) }, [chon, danhSach])
  useEffect(() => {
    if (!xacNhan) return
    const t = setTimeout(() => setXacNhan(false), 5000)
    return () => clearTimeout(t)
  }, [xacNhan])

  function khoiPhuc(): void {
    if (ban.loai !== 'xong' || nhomChon === undefined || ban.moc !== nhomChon.moiNhat || ban.soKhoiRot > 0) return
    if (apiBaiViet === null) {
      onLoi(t('khung.lichSu.editorChuaSanSangThuLai'))
      return
    }
    const nhan = nhanCua(nhomChon.moiNhat)
    // Chụp lại API của LẦN KHÔI PHỤC NÀY — `hoanTac` sống lâu hơn cả toast lẫn
    // panel (người dùng có thể đổi trang trước khi bấm), nên nó tự so với
    // `layApiBaiViet()` (giá trị MỚI NHẤT của Main) lúc thật sự bấm "Hoàn tác".
    const api = apiBaiViet
    try {
      // Bước 1–3 đều đồng bộ: không có cửa sổ đua với gõ tay.
      const blocksTruoc = api.docBlocks()
      const blocksMoi = fragmentToBlocks(ban.fragment)
      api.thayToanBo(blocksMoi)
      setXacNhan(false)
      onClose()
      onKhoiPhucXong({
        nhanMoc: nhan,
        hoanTac: () => {
          // Ghi qua API MỚI NHẤT của Main, so theo `pageId` chứ không theo
          // object: editor dựng lại trên CÙNG trang (bật/tắt đồng bộ trong 7
          // giây) vẫn là cùng Y.Doc, `blocksTruoc` là JSON không buộc vào
          // instance nào. Đổi trang, trang bị xoá, hay editor đã unmount mà
          // ref chưa gỡ (`conSong`): `thayToanBo` chỉ chạm state headless,
          // không chạm Y.Doc, mà toast vẫn dismiss như thể đã hoàn tác — từ
          // chối rõ ràng thay vì no-op im lặng.
          const hienTai = layApiBaiViet()
          if (hienTai === null || hienTai.pageId !== api.pageId || !hienTai.conSong()) {
            onLoi(t('khung.lichSu.hoanTacKhong'))
            return
          }
          // ToastHost dismiss toast dù callback ném; lỗi ở đây (view đã huỷ,
          // block lạ) phải ra toast lỗi chứ không chỉ console.
          try {
            hienTai.thayToanBo(blocksTruoc)
          } catch (e) {
            onLoi(t('khung.lichSu.hoanTacLoi', { loi: e instanceof Error ? e.message : String(e) }))
          }
        },
      })
    } catch (e) {
      // Bước 1–2 chưa ghi gì; bước 3 ném (block lạ) thì BlockNote không đổi
      // document — an toàn để chỉ báo lỗi.
      onLoi(t('khung.lichSu.khoiPhucLoi', { loi: e instanceof Error ? e.message : String(e) }))
      setXacNhan(false)
    }
  }

  const renderNhom = (tieuDeNhom: string, ds: NhomMoc[]) =>
    ds.length === 0 ? null : (
      <li className="lich-su-nhom" role="presentation" key={tieuDeNhom}>
        <div className="lich-su-nhom-tieu-de" role="presentation">{tieuDeNhom}</div>
        <ul role="group" aria-label={tieuDeNhom} className="lich-su-nhom-ds">
          {ds.map((n) => {
            const i = nhom.indexOf(n)
            return (
              <li
                key={`${n.moiNhat.kind}/${n.moiNhat.name}`}
                id={idMoc(i)}
                role="option"
                aria-selected={i === chon}
                className={i === chon ? 'lich-su-moc is-selected' : 'lich-su-moc'}
                onClick={() => setChon(i)}
              >
                <span className="lich-su-moc-nhan">{nhanCua(n.moiNhat)}</span>
                {n.soMoc > 1 && <span className="lich-su-moc-phu">{t('khung.lichSu.khongDoiTu', { moc: nhanCua(n.cuNhat) })}</span>}
              </li>
            )
          })}
        </ul>
      </li>
    )

  const { gio, ngay } = chiaNhom(nhom)
  const banKhop = ban.loai === 'xong' && ban.moc === nhomChon?.moiNhat
  const soKhoiRot = ban.loai === 'xong' ? ban.soKhoiRot : 0
  const coTheKhoiPhuc = banKhop && apiBaiViet !== null && soKhoiRot === 0

  return (
    <>
      {/* Bản xem — in-flow, đứng đúng chỗ editor sống (Main đã `hidden` nó). */}
      <div className="lich-su-ban-xem" data-testid="lich-su-ban-xem" onKeyDown={dongKhiEsc} hidden={dangDong}>
        <div className="lich-su-banner">
          <IconHistory />
          {nhomChon !== undefined ? (
            <span className="lich-su-banner-nhan">
              {t('khung.lichSu.dangXem')}<strong>{nhanCua(nhomChon.moiNhat)}</strong>
              <span className="lich-su-phai-kich-thuoc" data-testid="lich-su-kich-thuoc"> · {dinhDangKB(nhomChon.moiNhat.bytes)}</span>
            </span>
          ) : (
            <span className="lich-su-banner-nhan">{t('khung.lichSu.tieuDe')}</span>
          )}
          <div className="lich-su-banner-hanh-dong">
            {xacNhan && (
              <button type="button" className="lich-su-huy" onClick={() => setXacNhan(false)}>{t('khung.lichSu.huy')}</button>
            )}
            {/* MỘT nút cho cả hai bước, `aria-live` gắn sẵn từ đầu: vùng live
                phải tồn tại TRƯỚC khi chữ đổi thì trình đọc màn hình mới đọc
                được. Cùng phần tử nên focus bàn phím ở lại nút. */}
            <button
              type="button"
              className={xacNhan ? 'lich-su-khoi-phuc is-xac-nhan' : 'lich-su-khoi-phuc'}
              aria-live="polite"
              disabled={!coTheKhoiPhuc}
              title={apiBaiViet === null ? t('khung.lichSu.editorChuaSanSang') : soKhoiRot > 0 ? t('khung.lichSu.khoiRotTitle') : undefined}
              onClick={xacNhan ? khoiPhuc : () => setXacNhan(true)}
            >
              {xacNhan ? t('khung.lichSu.xacNhanThay') : t('khung.lichSu.khoiPhuc')}
            </button>
          </div>
        </div>
        <div className="lich-su-xem" data-testid="lich-su-xem">
          {ban.loai === 'tai' && nhomChon !== undefined && <EditorSkeleton />}
          {danhSach.loai === 'xong' && nhom.length === 0 && (
            <p className="lich-su-trang-thai">{t('khung.lichSu.chuaCoBanDai')}</p>
          )}
          {ban.loai === 'trong' && <p className="lich-su-trang-thai">{t('khung.lichSu.trong')}</p>}
          {ban.loai === 'hong' && <p className="lich-su-trang-thai">{t('khung.lichSu.hong')}</p>}
          {ban.loai === 'da-don' && (
            <div className="lich-su-trang-thai" role="alert">
              <p>{t('khung.lichSu.daDon')}</p>
              <button type="button" onClick={() => setLanTai((n) => n + 1)}>{t('khung.lichSu.taiLaiDanhSach')}</button>
            </div>
          )}
          {ban.loai === 'loi' && (
            <div className="lich-su-trang-thai" role="alert">
              <p>{ban.message}</p>
              <button type="button" onClick={() => setLanTaiBan((n) => n + 1)}>{t('khung.lichSu.thuLai')}</button>
            </div>
          )}
          {banKhop && soKhoiRot > 0 && (
            <p className="lich-su-trang-thai" role="alert" data-testid="lich-su-khoi-rot">
              {tSo('khung.lichSu.khoiRot', soKhoiRot)}
            </p>
          )}
          {banKhop && ban.loai === 'xong' && (
            <LazyChunkBoundary label={t('khung.lichSu.banXem')} testid="lich-su-xem-failed">
              <Suspense fallback={<EditorSkeleton />}>
                <Editor
                  key={`${nhomChon?.moiNhat.kind}/${nhomChon?.moiNhat.name}`}
                  fragment={ban.fragment}
                  provider={null}
                  editable={false}
                  laBanXem
                  userName=""
                  userColor=""
                  cauHinhCot={cauHinhCot}
                />
              </Suspense>
            </LazyChunkBoundary>
          )}
        </div>
      </div>

      {/* Mobile: backdrop bấm để đóng (CSS chỉ hiện < 768px, cùng khuôn sidebar). */}
      <div className="lich-su-backdrop" data-testid="lich-su-backdrop" aria-hidden="true" onClick={onClose} />

      {/* Panel phải — fixed, không modal; Main đẩy `.main-content` bằng
          padding-right ở desktop, mobile thì phủ đè kèm backdrop ở trên. */}
      <aside
        ref={panelRef}
        className="lich-su-panel"
        data-testid="lich-su-panel"
        aria-label={t('khung.lichSu.tieuDe')}
        tabIndex={-1}
        onKeyDown={dongKhiEsc}
      >
        <div className="lich-su-panel-dau">
          <h3 className="lich-su-panel-tieu-de">{t('khung.lichSu.tieuDePanel')}</h3>
          <Tip label={t('khung.lichSu.dong')}>
            <button type="button" className="trash-close-button lich-su-dong" aria-label={t('khung.lichSu.dongAria')} onClick={onClose}>
              <IconClose width={14} height={14} />
            </button>
          </Tip>
        </div>
        <div className="lich-su-panel-than">
          {danhSach.loai === 'tai' && <p className="lich-su-trang-thai">{t('khung.lichSu.dangTai')}</p>}
          {danhSach.loai === 'loi' && (
            <div className="lich-su-trang-thai" role="alert">
              <p>{danhSach.message}</p>
              <button type="button" onClick={() => setLanTai((n) => n + 1)}>{t('khung.lichSu.thuLai')}</button>
            </div>
          )}
          {danhSach.loai === 'xong' && nhom.length === 0 && (
            <p className="lich-su-trang-thai">{t('khung.lichSu.chuaCoBan')}</p>
          )}
          {danhSach.loai === 'xong' && nhom.length > 0 && (
            <ul
              className="lich-su-listbox"
              role="listbox"
              aria-label={t('khung.lichSu.danhSachAria')}
              aria-activedescendant={nhomChon !== undefined ? idMoc(chon) : undefined}
              tabIndex={0}
              onKeyDown={chonTheoPhim}
            >
              {renderNhom(t('khung.lichSu.nhom24h'), gio)}
              {renderNhom(t('khung.lichSu.nhom30n'), ngay)}
            </ul>
          )}
        </div>
      </aside>
    </>
  )
}

export default LichSuPhienBan
