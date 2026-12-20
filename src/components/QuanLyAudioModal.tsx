import { urlServer } from '../lib/gocServer'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { useAppDispatch } from '../store/AppStoreProvider'
import { createId } from '../utils/id'
import { fetchCoKey } from '../sync/fetchCoKey'
import { LoiHttp, thongDiepHetPhien, laHetPhien } from '../sync/loiHttp'
import { dinhDangNgay } from '../utils/dinhDangThoiGian'
import EmptyState from './EmptyState'
import { ArtNoResults } from './emptyStateArt'
import { IconClose } from './icons'
import Tip from './Tip'
import { localeHienTai, t, tSo } from '../i18n'
import { laDungHopLe, napFileAudio, type Dung, type FileAudio } from './fileAudioApi'

interface QuanLyAudioModalProps {
  open: boolean
  onClose: () => void
  laAdmin: boolean
}

/** `700_000` → `'0,7 MB'`; `1_073_741_824` → `'1.024 MB'` (nhóm nghìn theo locale giao diện). */
function mb(n: number): string {
  return `${(n / 1_048_576).toLocaleString(localeHienTai(), { maximumFractionDigits: 1 })} MB`
}

function phanTram(daDung: number, tran: number): number {
  if (tran <= 0) return 0
  return Math.min(100, (daDung / tran) * 100)
}

interface Nhom {
  key: string
  title: string
  files: FileAudio[]
}

const NHOM_MO_COI = 'mo-coi'

/**
 * Grace window that keeps a freshly uploaded sprite out of "Xoá tất cả mồ côi".
 * The dub worker uploads every sprite BEFORE `/xong` links it to a page, so a
 * file has no ref — and is therefore labelled an orphan — for as long as the
 * job runs. The label stays honest (the server computes it from refs alone);
 * only this bulk button steps around files that young. Keyed on `lastSeenAt`,
 * not `createdAt`: a sha256 dedupe hit hands an OLD orphan back to the worker
 * and the server bumps `last_seen_at` right then, so the same window covers
 * it; true orphans are never bumped, so their `lastSeenAt` stays old. Per-row
 * selection is untouched: deleting one on purpose is always allowed.
 */
const MOI_TAI_LEN_MS = 2 * 60 * 60 * 1000

/**
 * Gom file theo trang đang dùng (pageId của ref đầu tiên còn `song: true`).
 * Mồ côi (kể cả file có ref nhưng ref đó đã chết) luôn về nhóm `mo-coi`,
 * xếp CUỐI danh sách — người dùng quan tâm trang đang dùng trước.
 */
function gomNhom(files: FileAudio[]): Nhom[] {
  const theoKhoa = new Map<string, Nhom>()
  for (const f of files) {
    const refSong = f.refs.find((r) => r.song)
    const khoa = !f.moCoi && refSong !== undefined ? refSong.pageId : NHOM_MO_COI
    let nhom = theoKhoa.get(khoa)
    if (nhom === undefined) {
      const title = khoa === NHOM_MO_COI ? t('khung.audio.trongNhomMoCoi') : (refSong?.tieuDe ?? refSong?.pageId ?? khoa)
      nhom = { key: khoa, title, files: [] }
      theoKhoa.set(khoa, nhom)
    }
    nhom.files.push(f)
  }
  const tatCa = [...theoKhoa.values()]
  const moCoi = tatCa.filter((n) => n.key === NHOM_MO_COI)
  const conLai = tatCa.filter((n) => n.key !== NHOM_MO_COI).sort((a, b) => a.title.localeCompare(b.title, 'vi'))
  return [...conLai, ...moCoi]
}

/** Số trang PHÂN BIỆT còn sống (`song: true`) trong tham chiếu của một tập file. */
function soTrangDangDung(files: FileAudio[]): number {
  const trang = new Set<string>()
  for (const f of files) {
    for (const r of f.refs) {
      if (r.song) trang.add(r.pageId)
    }
  }
  return trang.size
}

/**
 * Màn quản lý audio lồng tiếng: liệt kê theo trang, lọc/xoá file mồ côi (không
 * còn trang nào trỏ tới), xoá nhiều file đã chọn.
 *
 * Vì sao cần tồn tại: dub-worker sinh audio sprite theo (videoId, giọng) và
 * GC nền tự xoá file mồ côi sau 30 ngày (xem `server/src/fileGc.ts`), nhưng
 * giữa lúc đó người dùng không có cách nào TỰ xem mình đang dùng bao nhiêu
 * dung lượng audio hay chủ động dọn sớm một file không còn cần.
 */
export default function QuanLyAudioModal({ open, onClose, laAdmin }: QuanLyAudioModalProps) {
  const dispatch = useAppDispatch()
  const [files, setFiles] = useState<FileAudio[] | null>(null)
  const [dung, setDung] = useState<Dung | null>(null)
  const [daChon, setDaChon] = useState<Set<string>>(new Set())
  const [chiMoCoi, setChiMoCoi] = useState(false)
  // Xác nhận xoá 2 bước inline — KHÔNG window.confirm, cùng lý do đã ghi ở
  // ApiKeyModal/TrashModal (dialog chặn browser automation và không style được).
  const [xacNhan, setXacNhan] = useState<{ ids: string[]; soTrang: number } | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  // Modal chỉ mount trong lúc `open` (App.tsx: `{audioOpen && <Suspense>…}`),
  // nên đóng modal giữa lúc GET/DELETE đang bay là UNMOUNT thật, không chỉ đổi
  // prop. `mountedRef` chặn setState sau khi unmount ở nhánh DELETE (xem `xoaTep`).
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
    void napDanhSach()
    return () => {
      huy = true
    }
  }, [open, baoToast])

  // Đóng modal thì quên sạch trạng thái tạm — cùng lý do ApiKeyModal.
  useEffect(() => {
    if (open) return
    setDaChon(new Set())
    setChiMoCoi(false)
    setXacNhan(null)
  }, [open])

  const hienThi = useMemo(() => {
    const nguon = files ?? []
    return chiMoCoi ? nguon.filter((f) => f.moCoi) : nguon
  }, [files, chiMoCoi])

  const nhom = useMemo(() => gomNhom(hienThi), [hienThi])
  // Files "Xoá tất cả mồ côi" is allowed to touch — see `MOI_TAI_LEN_MS`.
  const xoaHangLoatDuoc = useMemo(() => {
    const moiNhat = Date.now() - MOI_TAI_LEN_MS
    return (files ?? []).filter((f) => f.moCoi && Date.parse(f.lastSeenAt) < moiNhat)
  }, [files])
  const soMoCoi = xoaHangLoatDuoc.length

  const toggleChon = (id: string): void => {
    setDaChon((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const moXacNhanDaChon = (): void => {
    const chon = (files ?? []).filter((f) => daChon.has(f.id))
    setXacNhan({ ids: [...daChon], soTrang: soTrangDangDung(chon) })
  }

  const moXacNhanMoCoi = (): void => {
    setXacNhan({ ids: xoaHangLoatDuoc.map((f) => f.id), soTrang: soTrangDangDung(xoaHangLoatDuoc) })
  }

  const xoaTep = async (): Promise<void> => {
    if (xacNhan === null) return
    const { ids } = xacNhan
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
      if (!mountedRef.current) return
      // Bỏ hàng theo PHẢN HỒI, không theo `ids` đã gửi: server trả `boQua` cho
      // id nó không xoá (không thuộc owner, hoặc đã biến mất). Bỏ cả `ids` thì
      // một tệp còn sống vẫn biến khỏi danh sách trong khi vẫn ăn quota.
      const boQua = Array.isArray(body.boQua) ? body.boQua.filter((x): x is string => typeof x === 'string') : []
      const daXoaIds = ids.filter((id) => !boQua.includes(id))
      const daXoa = typeof body.daXoa === 'number' ? body.daXoa : daXoaIds.length
      setFiles((prev) => (prev ?? []).filter((f) => !daXoaIds.includes(f.id)))
      setDaChon(new Set())
      if (laDungHopLe(body.dung)) setDung(body.dung)
      const tep = tSo('khung.audio.tep', daXoa)
      baoToast(
        boQua.length > 0
          ? t('khung.audio.daXoaBoQua', { tep, boQua: tSo('khung.audio.tep', boQua.length) })
          : t('khung.audio.daXoa', { tep }),
        'success',
      )
    } catch (error) {
      if (!mountedRef.current) return
      console.error('[audio] Deleting the file failed.', error)
      baoToast(laHetPhien(error) ? thongDiepHetPhien() : t('khung.audio.xoaThatBai'), 'error')
    }
  }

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
          className="search-modal trash-modal"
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
              <div data-testid="audio-quota-owner">
                {mb(dung.daDung)} / {mb(dung.tran)}
              </div>
              <div className="audio-quota-bar">
                <span style={{ width: `${phanTram(dung.daDung, dung.tran)}%` }} />
              </div>
              {laAdmin && dung.heThong !== undefined && (
                <>
                  <div data-testid="audio-quota-he-thong">
                    {t('khung.audio.heThong', { daDung: mb(dung.heThong.daDung), tran: mb(dung.heThong.tran) })}
                  </div>
                  <div className="audio-quota-bar">
                    <span style={{ width: `${phanTram(dung.heThong.daDung, dung.heThong.tran)}%` }} />
                  </div>
                </>
              )}
            </div>
          )}

          <div className="api-key-create">
            <button
              type="button"
              data-testid="audio-xoa-da-chon"
              disabled={daChon.size === 0}
              onClick={moXacNhanDaChon}
            >
              {t('khung.audio.xoaDaChon', { n: daChon.size })}
            </button>
            <label className="audio-loc">
              <input
                type="checkbox"
                data-testid="audio-loc-mo-coi"
                checked={chiMoCoi}
                onChange={(e) => setChiMoCoi(e.target.checked)}
              />
              {t('khung.audio.chiMoCoi')}
            </label>
            <button
              type="button"
              data-testid="audio-xoa-mo-coi"
              disabled={soMoCoi === 0}
              onClick={moXacNhanMoCoi}
              title={t('khung.audio.xoaMoCoiTitle')}
            >
              {t('khung.audio.xoaMoCoi', { n: soMoCoi })}
            </button>
          </div>

          {xacNhan !== null && (
            <div className="trash-item audio-xac-nhan">
              <button
                type="button"
                className="trash-danger"
                data-testid="audio-xoa-xac-nhan"
                onClick={() => void xoaTep()}
              >
                {xacNhan.soTrang > 0
                  ? t('khung.audio.xacNhanCoTrang', {
                      tep: tSo('khung.audio.tep', xacNhan.ids.length),
                      trang: tSo('khung.audio.trang', xacNhan.soTrang),
                    })
                  : t('khung.audio.xacNhan', { tep: tSo('khung.audio.tep', xacNhan.ids.length) })}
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
            // KHÁC audio-empty: có audio, chỉ là bộ lọc "Chỉ mồ côi" không khớp
            // gì — báo nhầm "chưa có audio nào" ở đây là nói dối chủ file.
            <p className="trash-hint" data-testid="audio-loc-rong">
              {t('khung.audio.khongMoCoi')}
            </p>
          ) : (
            // ONE scroll box for every group, like the single list of ApiKeyModal: the header and the
            // quota stay put while the files scroll.
            <div className="trash-list">
              {nhom.map((n) => (
                <section key={n.key} data-testid={`audio-nhom-${n.key}`}>
                  <h4 className="audio-nhom-title">{n.title}</h4>
                  <ul className="audio-nhom-list">
                    {n.files.map((f) => (
                      <li key={f.id} className="trash-item" data-testid={`audio-row-${f.id}`}>
                        <input
                          type="checkbox"
                          data-testid={`audio-check-${f.id}`}
                          aria-label={t('khung.audio.chonTep', { ten: f.name })}
                          checked={daChon.has(f.id)}
                          onChange={() => toggleChon(f.id)}
                        />
                        {/* Meta on its own line: inline it is cut off before the "Mồ côi / Đang dùng" status. */}
                        <span className="trash-item-title audio-row-title">
                          <span className="audio-row-name">{f.name}</span>
                          <span className="trash-item-meta">
                            {`${f.refs[0]?.giong ?? '—'} · ${mb(f.size)} · ${dinhDangNgay(f.createdAt)} · ${f.moCoi ? t('khung.audio.moCoi') : t('khung.audio.dangDung')}`}
                            {f.refs.length > 0 &&
                              ` · ${f.refs.map((r) => r.song ? (r.tieuDe ?? r.pageId) : t('khung.audio.trangDaXoa', { ten: r.tieuDe ?? r.pageId })).join(', ')}`}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Overlay>
    </Dialog.Root>
  )
}
