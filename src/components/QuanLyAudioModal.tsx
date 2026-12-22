import { urlServer } from '../lib/gocServer'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { useAppDispatch } from '../store/AppStoreProvider'
import { createId } from '../utils/id'
import { fetchCoKey } from '../sync/fetchCoKey'
import { LoiHttp, thongDiepHetPhien, laHetPhien } from '../sync/loiHttp'
import { docGiongLocal } from '../ai/taskApi'
import { dinhDangNgay } from '../utils/dinhDangThoiGian'
import EmptyState from './EmptyState'
import { ArtNoResults } from './emptyStateArt'
import { IconClose } from './icons'
import Tip from './Tip'
import { localeHienTai, t, tSo } from '../i18n'
import { laDungHopLe, napFileAudio, type Dung, type FileAudio } from './fileAudioApi'
import { gomBan, gomNhomBan, NHOM_MO_COI, soTrangDangDung, type BanAudio } from './banAudio'
import { dongGiong, type GiongChon } from './dubbing/giongDub'

interface QuanLyAudioModalProps {
  open: boolean
  onClose: () => void
  laAdmin: boolean
  /** Mở trang có id này (App chọn trang + đóng drawer mobile). Modal tự đóng sau đó. */
  onMoTrang: (pageId: string) => void
  /** Id các trang MỞ ĐƯỢC (không nằm trong thùng rác). Trang ngoài tập này chỉ hiện tên, không có nút mở. */
  trangMoDuoc: ReadonlySet<string>
}

/** `700_000` → `'0,7 MB'`; `1_073_741_824` → `'1.024 MB'` (nhóm nghìn theo locale giao diện). */
function mb(n: number): string {
  return `${(n / 1_048_576).toLocaleString(localeHienTai(), { maximumFractionDigits: 1 })} MB`
}

function phanTram(daDung: number, tran: number): number {
  if (tran <= 0) return 0
  return Math.min(100, (daDung / tran) * 100)
}

type Loc = 'tat-ca' | 'dang-dung' | 'mo-coi'

/**
 * Grace window that keeps a freshly uploaded sprite out of "Xoá mồ côi".
 * The dub worker uploads every sprite BEFORE `/xong` links it to a page, so a
 * file has no ref — and is therefore labelled an orphan — for as long as the
 * job runs. The label stays honest (the server computes it from refs alone);
 * only this bulk button steps around files that young. Keyed on `lastSeenAt`,
 * not `createdAt`: a sha256 dedupe hit hands an OLD orphan back to the worker
 * and the server bumps `last_seen_at` right then, so the same window covers
 * it; true orphans are never bumped, so their `lastSeenAt` stays old. Per-row
 * selection is untouched: deleting one on purpose is always allowed.
 * At bundle level a bundle is exempt when ANY of its files is that young,
 * which is exactly "its newest `lastSeenAt` is inside the window".
 */
const MOI_TAI_LEN_MS = 2 * 60 * 60 * 1000

/** Hộp chọn có trạng thái lưng chừng (`indeterminate` chỉ đặt được qua DOM, không qua prop). */
function HopChon({
  checked,
  indeterminate = false,
  onChange,
  label,
  testId,
}: {
  checked: boolean
  indeterminate?: boolean
  onChange: () => void
  label: string
  testId: string
}) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (ref.current !== null) ref.current.indeterminate = indeterminate
  }, [indeterminate])
  return (
    // Nhãn bao ngoài để vùng chạm đủ 44 px mà ô vuông bên trong vẫn nhỏ.
    <label className="audio-chon">
      <input ref={ref} type="checkbox" data-testid={testId} aria-label={label} checked={checked} onChange={onChange} />
    </label>
  )
}

/**
 * Màn quản lý audio lồng tiếng: liệt kê theo trang, mỗi dòng là một BẢN lồng
 * tiếng (các tệp của cùng trang + giọng), lọc/xoá bản mồ côi, xoá nhiều bản.
 *
 * Vì sao cần tồn tại: dub-worker sinh audio sprite theo (videoId, giọng) và
 * GC nền tự xoá file mồ côi sau 30 ngày (xem `server/src/fileGc.ts`), nhưng
 * giữa lúc đó người dùng không có cách nào TỰ xem cái gì đang chiếm dung
 * lượng audio hay chủ động dọn sớm. Đơn vị là bản chứ không phải tệp: xoá lẻ
 * một tệp của bản nhiều tệp làm hỏng cả bản mà không báo gì.
 */
export default function QuanLyAudioModal({ open, onClose, laAdmin, onMoTrang, trangMoDuoc }: QuanLyAudioModalProps) {
  const dispatch = useAppDispatch()
  const [files, setFiles] = useState<FileAudio[] | null>(null)
  const [dung, setDung] = useState<Dung | null>(null)
  const [giongLocal, setGiongLocal] = useState<GiongChon[]>([])
  // Chọn theo BẢN (id bản = id tệp đầu tiên); `DELETE /api/files` vẫn nhận id tệp.
  const [daChon, setDaChon] = useState<Set<string>>(new Set())
  const [loc, setLoc] = useState<Loc>('tat-ca')
  // Xác nhận xoá 2 bước inline — KHÔNG window.confirm, cùng lý do đã ghi ở
  // ApiKeyModal/TrashModal (dialog chặn browser automation và không style được).
  const [xacNhan, setXacNhan] = useState<{ ids: string[]; soBan: number; soTrang: number } | null>(null)
  // Đang có một DELETE bay: khoá mọi nút xoá. `dangXoaRef` chặn cả cú bấm đúp trước khi React kịp render lại.
  const [dangXoa, setDangXoa] = useState(false)
  const dangXoaRef = useRef(false)
  const dialogRef = useRef<HTMLDivElement>(null)
  // Modal chỉ mount trong lúc `open` (App.tsx: `{audioOpen && <Suspense>…}`),
  // nên đóng modal giữa lúc GET/DELETE đang bay là UNMOUNT thật, không chỉ đổi
  // prop. `mountedRef` chặn setState sau khi unmount ở nhánh DELETE (xem `xoaBan`).
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const baoToast = useCallback(
    (message: string, tone: 'error' | 'success') => {
      dispatch({ type: 'toastAdd', toast: { id: createId(), message, durationMs: 7000, tone } })
    },
    [dispatch],
  )

  useEffect(() => {
    if (!open) return
    // Cờ huỷ cục bộ (thay vì `mountedRef`) vì effect này còn phải bỏ qua kết
    // quả của MỘT lượt gọi trước đó khi `open` đổi nhanh (StrictMode double
    // effect, hoặc đóng/mở lại) — `mountedRef` chỉ biết "đã unmount hẳn chưa",
    // không phân biệt được lượt fetch nào đã lỗi thời.
    let huy = false
    const napDanhSach = async (): Promise<void> => {
      try {
        const ketQua = await napFileAudio()
        if (huy) return
        // Giữ `files` là null khi lỗi: null = "chưa biết", [] = "chắc chắn
        // không có file nào". Gộp hai thứ đó lại là hiện trạng thái rỗng cho
        // một lượt tải hỏng — người dùng tưởng mình không còn audio nào.
        setFiles(ketQua.files)
        if (ketQua.dung !== null) setDung(ketQua.dung)
      } catch (error) {
        if (huy) return
        console.error('[audio] Could not load the audio list.', error)
        baoToast(laHetPhien(error) ? thongDiepHetPhien() : t('khung.audio.khongTai'), 'error')
      }
    }
    // Tên giọng local chỉ để hiển thị cho đẹp; `docGiongLocal` không bao giờ ném —
    // lỗi/rỗng thì `tenGiong` tự lùi về phần sau `local:`.
    const napGiong = async (): Promise<void> => {
      const ds = await docGiongLocal()
      if (!huy) setGiongLocal(ds)
    }
    void napDanhSach()
    void napGiong()
    return () => {
      huy = true
    }
  }, [open, baoToast])

  // Đóng modal thì quên sạch trạng thái tạm — cùng lý do ApiKeyModal.
  useEffect(() => {
    if (open) return
    setDaChon(new Set())
    setLoc('tat-ca')
    setXacNhan(null)
  }, [open])

  const bans = useMemo(() => gomBan(files ?? []), [files])
  const demTheoLoc = useMemo(() => {
    const moCoi = bans.filter((b) => b.moCoi).length
    return { 'tat-ca': bans.length, 'dang-dung': bans.length - moCoi, 'mo-coi': moCoi }
  }, [bans])
  const hienThi = useMemo(
    () => (loc === 'tat-ca' ? bans : bans.filter((b) => b.moCoi === (loc === 'mo-coi'))),
    [bans, loc],
  )
  const nhom = useMemo(() => gomNhomBan(hienThi), [hienThi])
  // Bản đã chọn VÀ đang hiện: đổi bộ lọc không được để bản bị ẩn lọt vào lệnh xoá.
  const banDaChon = useMemo(() => hienThi.filter((b) => daChon.has(b.id)), [hienThi, daChon])
  // Bản "Xoá mồ côi" được phép đụng tới — see `MOI_TAI_LEN_MS`.
  const xoaHangLoatDuoc = useMemo(() => {
    const moiNhat = Date.now() - MOI_TAI_LEN_MS
    return bans.filter((b) => b.moCoi && Date.parse(b.lastSeenAt) < moiNhat)
  }, [bans])
  // Bộ lọc "Đang dùng" không hiện bản mồ côi nào, nên nút hàng loạt không được xoá thứ người dùng không thấy.
  const xoaMoCoiDuoc = loc === 'dang-dung' ? [] : xoaHangLoatDuoc

  const toggleBan = (id: string): void => {
    setDaChon((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleNhom = (banTrongNhom: readonly BanAudio[]): void => {
    setDaChon((prev) => {
      const next = new Set(prev)
      const tatCaDaChon = banTrongNhom.every((b) => next.has(b.id))
      for (const b of banTrongNhom) {
        if (tatCaDaChon) next.delete(b.id)
        else next.add(b.id)
      }
      return next
    })
  }

  const moXacNhan = (chon: readonly BanAudio[]): void => {
    const tep = chon.flatMap((b) => b.files)
    setXacNhan({ ids: tep.map((f) => f.id), soBan: chon.length, soTrang: soTrangDangDung(tep) })
  }

  const xoaBan = async (): Promise<void> => {
    if (xacNhan === null || dangXoaRef.current) return
    const { ids } = xacNhan
    dangXoaRef.current = true
    setDangXoa(true)
    // Dòng vừa xác nhận sắp unmount; trả focus về dialog trước, nếu không
    // focus rơi về <body> và Esc lần sau không tới được Dialog nữa (cùng bẫy
    // đã ghi ở ApiKeyModal.thuHoi/TrashModal).
    dialogRef.current?.focus()
    setXacNhan(null)
    try {
      const res = await fetchCoKey(urlServer('/api/files'), {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ids }),
      })
      if (!res.ok) throw new LoiHttp(res.status)
      const body = (await res.json()) as { daXoa?: unknown; boQua?: unknown; dung?: unknown }
      // Toast đi qua store của app nên an toàn kể cả khi modal đã đóng; chỉ setState cục bộ mới phải bỏ qua.
      // Bỏ tệp theo PHẢN HỒI, không theo `ids` đã gửi: server trả `boQua` cho
      // id nó không xoá (không thuộc owner, hoặc đã biến mất). Bỏ cả `ids` thì
      // một tệp còn sống vẫn biến khỏi danh sách trong khi vẫn ăn quota. Bản có
      // tệp bị bỏ qua tự co lại còn các tệp sống khi gom lại từ `files`.
      const boQua = Array.isArray(body.boQua) ? body.boQua.filter((x): x is string => typeof x === 'string') : []
      const daXoaIds = ids.filter((id) => !boQua.includes(id))
      const daXoa = typeof body.daXoa === 'number' ? body.daXoa : daXoaIds.length
      if (mountedRef.current) {
        setFiles((prev) => (prev ?? []).filter((f) => !daXoaIds.includes(f.id)))
        setDaChon(new Set())
        if (laDungHopLe(body.dung)) setDung(body.dung)
      }
      const tep = tSo('khung.audio.tep', daXoa)
      baoToast(
        boQua.length > 0
          ? t('khung.audio.daXoaBoQua', { tep, boQua: tSo('khung.audio.tep', boQua.length) })
          : t('khung.audio.daXoa', { tep }),
        'success',
      )
    } catch (error) {
      console.error('[audio] Deleting the file failed.', error)
      baoToast(laHetPhien(error) ? thongDiepHetPhien() : t('khung.audio.xoaThatBai'), 'error')
    } finally {
      dangXoaRef.current = false
      if (mountedRef.current) setDangXoa(false)
    }
  }

  // Server gửi '' cho trang chưa đặt tên; rỗng/khoảng trắng coi như thiếu.
  const tenTrang = (tieuDe: string | null): string => (tieuDe === null || tieuDe.trim() === '' ? t('khung.trang.khongTen') : tieuDe)
  const tenBan = (b: BanAudio): string => (b.giong === null ? b.tenTep : dongGiong(b.giong, giongLocal))
  const vuotTran = dung !== null && dung.daDung >= dung.tran
  const heThongVuot = dung?.heThong !== undefined && dung.heThong.daDung >= dung.heThong.tran

  const cacLoc: { loc: Loc; nhan: string }[] = [
    { loc: 'tat-ca', nhan: t('khung.audio.locTatCa') },
    { loc: 'dang-dung', nhan: t('khung.audio.dangDung') },
    { loc: 'mo-coi', nhan: t('khung.audio.moCoi') },
  ]

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose()
      }}
    >
      <Dialog.Overlay className="search-overlay" data-testid="audio-overlay">
        {/* Không Portal — cùng pattern SearchModal/TrashModal/ApiKeyModal: Content
            nằm TRONG Overlay để dùng lại CSS flex-centering hiện có. */}
        <Dialog.Content
          ref={dialogRef}
          className="search-modal trash-modal audio-modal"
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            dialogRef.current?.focus()
          }}
        >
          <div className="trash-header">
            <Dialog.Title asChild>
              <h3 className="trash-title">{t('khung.audio.tieuDe')}</h3>
            </Dialog.Title>
            <Tip label={t('khung.trang.dong')}>
              <button
                type="button"
                className="trash-close-button"
                aria-label={t('khung.audio.dongAria')}
                onClick={onClose}
              >
                <IconClose width={14} height={14} />
              </button>
            </Tip>
          </div>
          <p className="trash-hint">
            {t('khung.audio.goiY')}
          </p>

          {dung !== null && (
            <div className="audio-quota">
              <div className="audio-quota-nhan">{t('khung.audio.quotaCuaBan')}</div>
              <div data-testid="audio-quota-owner">
                {mb(dung.daDung)} / {mb(dung.tran)}
              </div>
              <div
                className={vuotTran ? 'audio-quota-bar audio-quota-bar-vuot' : 'audio-quota-bar'}
                data-testid="audio-quota-bar-owner"
              >
                <span style={{ width: `${phanTram(dung.daDung, dung.tran)}%` }} />
              </div>
              {vuotTran && (
                <p className="audio-quota-canh-bao" role="alert" data-testid="audio-quota-vuot">
                  {dung.daDung > dung.tran
                    ? t('khung.audio.quotaVuot', { vuot: mb(dung.daDung - dung.tran) })
                    : t('khung.audio.quotaDay')}
                </p>
              )}
              {laAdmin && dung.heThong !== undefined && (
                <div
                  className="audio-quota-he-thong"
                  role="group"
                  aria-label={t('khung.audio.heThongNhan')}
                  data-testid="audio-quota-he-thong"
                >
                  <div className="audio-quota-nhan">{t('khung.audio.heThongNhan')}</div>
                  <div>
                    {mb(dung.heThong.daDung)} / {mb(dung.heThong.tran)}
                  </div>
                  <div className={heThongVuot ? 'audio-quota-bar audio-quota-bar-vuot' : 'audio-quota-bar'}>
                    <span style={{ width: `${phanTram(dung.heThong.daDung, dung.heThong.tran)}%` }} />
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="api-key-create audio-toolbar">
            {/* Radio thật (ẩn dưới nhãn kiểu tab): mũi tên đổi tab và Tab vào nhóm có sẵn từ trình duyệt. */}
            <div className="audio-tabs" role="radiogroup" aria-label={t('khung.audio.locNhan')}>
              {cacLoc.map((c) => (
                <label key={c.loc} className="audio-tab">
                  <input
                    type="radio"
                    name="audio-loc"
                    className="audio-tab-input"
                    data-testid={`audio-loc-${c.loc}`}
                    checked={loc === c.loc}
                    onChange={() => setLoc(c.loc)}
                  />
                  <span className="audio-tab-nhan">
                    {c.nhan} <span className="audio-tab-dem">{demTheoLoc[c.loc]}</span>
                  </span>
                </label>
              ))}
            </div>
            <div className="audio-toolbar-actions">
              <button
                type="button"
                data-testid="audio-xoa-mo-coi"
                className={xoaMoCoiDuoc.length > 0 && !dangXoa ? 'audio-nut-nguy-hiem' : undefined}
                disabled={xoaMoCoiDuoc.length === 0 || dangXoa}
                onClick={() => moXacNhan(xoaMoCoiDuoc)}
                title={t('khung.audio.xoaMoCoiTitle')}
              >
                {t('khung.audio.xoaMoCoi', { n: xoaMoCoiDuoc.length })}
              </button>
              <button
                type="button"
                data-testid="audio-xoa-da-chon"
                className={banDaChon.length > 0 && !dangXoa ? 'audio-nut-nguy-hiem' : undefined}
                disabled={banDaChon.length === 0 || dangXoa}
                onClick={() => moXacNhan(banDaChon)}
              >
                {t('khung.audio.xoaDaChon', { n: banDaChon.length })}
              </button>
            </div>
          </div>

          {xacNhan !== null && (
            <div className="trash-item audio-xac-nhan">
              <button
                type="button"
                className="trash-danger"
                data-testid="audio-xoa-xac-nhan"
                disabled={dangXoa}
                onClick={() => void xoaBan()}
              >
                {xacNhan.soTrang > 0
                  ? t('khung.audio.xacNhanCoTrang', {
                      ban: tSo('khung.audio.ban', xacNhan.soBan),
                      tep: tSo('khung.audio.tep', xacNhan.ids.length),
                      trang: tSo('khung.audio.trang', xacNhan.soTrang),
                    })
                  : t('khung.audio.xacNhan', {
                      ban: tSo('khung.audio.ban', xacNhan.soBan),
                      tep: tSo('khung.audio.tep', xacNhan.ids.length),
                    })}
              </button>
              <button type="button" data-testid="audio-xoa-huy" onClick={() => setXacNhan(null)}>
                {t('khung.trang.huy')}
              </button>
            </div>
          )}

          {files !== null && files.length === 0 ? (
            // Bọc div vì EmptyState không spread prop lạ xuống DOM — testid phải
            // nằm ở lớp ngoài (cùng pattern ApiKeyModal).
            <div data-testid="audio-empty">
              <EmptyState
                art={<ArtNoResults />}
                title={t('khung.audio.trongDanhSach')}
                description={t('khung.audio.trongMoTa')}
                size="sm"
              />
            </div>
          ) : files !== null && hienThi.length === 0 ? (
            // KHÁC audio-empty: có audio, chỉ là bộ lọc không khớp gì — báo
            // nhầm "chưa có audio nào" ở đây là nói dối chủ file.
            <p className="trash-hint" data-testid="audio-loc-rong">
              {loc === 'mo-coi' ? t('khung.audio.khongMoCoi') : t('khung.audio.khongDangDung')}
            </p>
          ) : (
            // ONE scroll box for every group, like the single list of ApiKeyModal: the header and the
            // quota stay put while the dubs scroll.
            <div className="trash-list">
              {nhom.map((n) => {
                const soChon = n.bans.filter((b) => daChon.has(b.id)).length
                const tenNhom = n.key === NHOM_MO_COI ? t('khung.audio.trongNhomMoCoi') : tenTrang(n.tieuDe)
                return (
                  <section key={n.key} data-testid={`audio-nhom-${n.key}`}>
                    <div className="audio-nhom-head">
                      <HopChon
                        checked={soChon === n.bans.length}
                        indeterminate={soChon > 0 && soChon < n.bans.length}
                        onChange={() => toggleNhom(n.bans)}
                        label={t('khung.audio.chonNhom', { ten: tenNhom })}
                        testId={`audio-chon-nhom-${n.key}`}
                      />
                      <h4 className="audio-nhom-title">
                        {n.pageId !== null && trangMoDuoc.has(n.pageId) ? (
                          <button
                            type="button"
                            className="audio-nhom-trang"
                            data-testid={`audio-mo-trang-${n.key}`}
                            title={t('khung.audio.moTrang', { ten: tenNhom })}
                            onClick={() => {
                              onMoTrang(n.pageId!)
                              onClose()
                            }}
                          >
                            {tenNhom}
                          </button>
                        ) : (
                          tenNhom
                        )}
                      </h4>
                      <span className="audio-nhom-size">{mb(n.size)}</span>
                    </div>
                    <ul className="audio-nhom-list">
                      {n.bans.map((b) => (
                        <li key={b.id} className="trash-item audio-row" data-testid={`audio-row-${b.id}`}>
                          <HopChon
                            checked={daChon.has(b.id)}
                            onChange={() => toggleBan(b.id)}
                            label={t('khung.audio.chonTep', { ten: tenBan(b) })}
                            testId={`audio-check-${b.id}`}
                          />
                          {/* Meta on its own line: inline it is cut off before the "Mồ côi / Đang dùng" status. */}
                          <span className="trash-item-title audio-row-title">
                            <span className="audio-row-name">{tenBan(b)}</span>
                            {b.moCoi && b.trangChet && (
                              <span className="trash-item-meta">{t('khung.audio.trangDaXoa', { ten: tenTrang(b.tieuDe) })}</span>
                            )}
                            <span className="trash-item-meta">
                              {`${tSo('khung.audio.phan', b.soPhan)} · ${mb(b.size)} · ${dinhDangNgay(b.createdAt)} · ${b.moCoi ? t('khung.audio.moCoi') : t('khung.audio.dangDung')}`}
                              {b.soTrangKhac > 0 && ` · ${tSo('khung.audio.trangKhac', b.soTrangKhac)}`}
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )
              })}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Overlay>
    </Dialog.Root>
  )
}
