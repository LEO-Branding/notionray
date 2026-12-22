import { createPortal } from 'react-dom'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import type { YoutubeBlockConfig } from '../../schema'
import LazyChunkBoundary from '../../../components/LazyChunkBoundary'
import { BlockSkeleton } from '../../../components/Skeleton'
import { batTatCanSua, demCanSuaSong, docNguonYoutube, ghiNguonYoutube, GIONG_OPENAI, type Giong } from './youtubeModel'
import { docVideoId } from './youtubeUrl'
import { docDoanPhuDe, KHONG_DOAN, layHang, timDuLieu, type BlockLike } from './timDuLieu'
import { useBanPhat } from './useBanPhat'
import { YoutubeSyncExtension } from '../../youtubeSyncExtension'
import { cacBanLongTieng, dongGiong } from '../../../components/dubbing/giongDub'
import { giao, layPhatNen, onPhatNenDoi, traVe, type TrangThaiPlayer } from './phatNen'
// CHỈ lấy kiểu: một import giá trị từ đây kéo `youtubeContext.ts` thành chunk
// dùng chung và đội entry trang công khai vượt trần — xem docblock trong
// `YoutubeBlock.tsx`, nơi context được đọc rồi truyền xuống thành prop.
import type { DieuKhienPlayer } from './Player'
import type { YoutubeContext } from './youtubeContext'
import { moTaLyDo, type KetQuaTask } from '../../../ai/guiTaskNen'
import { t, tSo } from '../../../i18n/dich'
import { urlServer } from '../../../lib/giaiUrlTep'

/** 5 s thay cho mặc định 30 s của `theoDoiTaskAi` — xem docblock `YoutubeContext`. */
const NHIP_POLL_MS = 5_000
/** Debounce lượt quét lại bảng/dubtrack sau `editor.onChange` — xem effect dưới. */
export const NHIP_QUET_LAI_MS = 300
/** maxWait của debounce trên — xem effect dưới. */
export const NHIP_QUET_LAI_TOI_DA_MS = 1_000
export { HAN_GIU_TAM_XONG_MS } from './useBanPhat'

// Chunk THỨ HAI, lồng trong chunk này: IFrame API + Web Audio + máy đồng bộ chỉ
// cần khi block đã có video, mà một trang nhiều block video thì vẫn chỉ tải một
// lần. Cùng khuôn `ChartBlockSpec.tsx`.
const Player = lazy(() => import('./Player'))
// Separate chunk, loaded only when the review overlay opens. Its CSS is imported by
// Editor.tsx: a CSS import inside the schema.ts tsc closure breaks the scripts typecheck (see youtube.css).
const DuyetLongTieng = lazy(() => import('./DuyetLongTieng'))

const THAM_SO_DUYET = 'duyet'
/** One instance, so the overlay's `canSua` memo survives renders of a block without marks. */
const KHONG_CAN_SUA: readonly number[] = []

/** Same `replaceState` pattern as `App.tsx`'s `page` sync, so other params survive. */
function ghiThamSoDuyet(id: string | null) {
  const url = new URL(window.location.href)
  if (id === null) url.searchParams.delete(THAM_SO_DUYET)
  else url.searchParams.set(THAM_SO_DUYET, id)
  window.history.replaceState(window.history.state, '', url)
}

/**
 * Thân thật của block `youtube`, nạp qua `React.lazy` từ `YoutubeBlock.tsx`.
 *
 * Tách ra chunk riêng vì `YoutubeBlock` nằm trong `schema.ts` — tải-ngay ở cả
 * app chính lẫn trang công khai — trong khi phần lớn người xem một trang không
 * bao giờ chạm tới nút nào ở đây. Cùng khuôn `ChartBlockSpec.tsx`.
 */
export default function YoutubeBlockUI({
  block,
  editor,
  ctx,
}: ReactCustomBlockRenderProps<YoutubeBlockConfig> & { ctx: YoutubeContext | null }) {
  // `props.source` đến từ dữ liệu chưa kiểm chứng (markdown do worker/agent
  // ghi vào), nên ép về string trước khi parse — cùng lý do ChartBlockSpec.
  const nguon = docNguonYoutube(String(block.props.source ?? ''))
  const videoId = nguon?.videoId ?? null
  const suaDuoc = editor.isEditable
  const coNut = ctx !== null && suaDuoc
  /**
   * Đọc `laBanXem` từ registry extension CÓ SẴN của BlockNote
   * (`editor.getExtension(YoutubeSyncExtension)`, đăng ký ở
   * `youtubeSyncExtension.ts`) thay vì thêm một cầu nối cấp module thứ năm:
   * mỗi Editor tự có registry riêng, nên cách này đúng ngay cả khi hai Editor
   * (trang sống + bản xem lịch sử) sống song song — khác ba cầu nối cấp module
   * hiện có, vốn giả định chỉ
   * một trang. `getExtension` tra theo THAM CHIẾU factory (không phải chuỗi
   * key), nên trả kiểu `laBanXem: boolean` thật thay vì phải ép kiểu tay.
   * `?.` vì test double của `editor` không có `getExtension`.
   */
  const laBanXem = Boolean(editor.getExtension?.(YoutubeSyncExtension)?.laBanXem)

  const [nhap, setNhap] = useState('')
  const [loiLink, setLoiLink] = useState<string | null>(null)
  /** Lỗi do `Player` báo lên (tải file âm hỏng) — hiện cùng chỗ với lỗi link. */
  const [loiAm, setLoiAm] = useState<string | null>(null)
  // '' = no voice on offer (plain user, no local voices): the dub button stays disabled.
  const [giong, setGiong] = useState<Giong>(ctx?.anGiongOpenai === true ? '' : GIONG_OPENAI[0])
  const [giongLocal, setGiongLocal] = useState<{ id: string; ten: string }[]>([])
  // Ref chứ không state: effect nạp danh sách chỉ cần ĐỌC cờ này lúc kết quả về,
  // không cần vẽ lại. Có cờ thì danh sách về muộn không được đè giọng đã chọn tay.
  const daChonTay = useRef(false)
  // The "no voice" hint waits for the list: until it settles an empty picker only means "still loading".
  const [daNapGiong, setDaNapGiong] = useState(ctx?.docGiongLocal === undefined)
  const docGiongLocal = ctx?.docGiongLocal
  useEffect(() => {
    if (docGiongLocal === undefined) return
    // Cờ huỷ riêng của effect (StrictMode mount hai lần): kết quả của lượt đã
    // cleanup bị bỏ, không ghi state vào component đã unmount.
    let huy = false
    docGiongLocal()
      .then((ds) => {
        if (huy) return
        setDaNapGiong(true)
        if (ds.length === 0) return
        setGiongLocal(ds)
        if (!daChonTay.current) setGiong(ds[0].id)
      })
      .catch(() => {
        // Danh sách local là phần thêm: lỗi tải thì picker chỉ còn nhóm OpenAI (nếu được hiện).
      })
    return () => {
      huy = true
    }
  }, [docGiongLocal])
  const [dangCho, setDangCho] = useState(false)
  // Đếm lượt tài liệu đổi. Không giữ kết quả quét ở state vì như thế là chép
  // một bản thứ hai của tài liệu; chỉ cần một lý do để tính lại.
  const [luotDoi, setLuotDoi] = useState(0)

  const dieuKhienRef = useRef<DieuKhienPlayer | null>(null)
  // Initial state from the URL so a reload restores the overlay; the guard on
  // `coNutDuyet` below keeps it from opening where the button would not show.
  const [yeuCauDuyet, setYeuCauDuyet] = useState(
    () => new URLSearchParams(window.location.search).get(THAM_SO_DUYET) === block.id,
  )
  const [batDauDuyetMs, setBatDauDuyetMs] = useState(0)

  const huyTheoDoi = useRef<(() => void) | null>(null)
  /** Set when this block sends a task: from then on a running dub found at mount is someone else's past. */
  const daGuiTask = useRef(false)
  /**
   * Context CÒN TƯƠI cho các nhánh chạy sau một `await`: giữa lúc bấm nút và
   * lúc POST về, người dùng có thể đã rời trang và `Editor.tsx` đã gán `null`.
   * Ghi trong lúc render là đúng khuôn "latest value ref" — giá trị đọc ra
   * luôn là prop của lượt render gần nhất.
   */
  const ctxRef = useRef(ctx)
  ctxRef.current = ctx
  /**
   * Đọc CÒN TƯƠI sau mỗi `await` và trong chính callback theo dõi — cùng lý do
   * `daThao` của `guiTaskNen.ts`: block có thể biến mất (đổi trang, người dùng
   * xoá block, editor remount) trong lúc POST còn đang bay, và khi đó không
   * còn ai cầm handle để huỷ `setInterval` nữa.
   */
  const daThao = useRef(false)

  useEffect(() => {
    daThao.current = false
    return () => {
      daThao.current = true
      huyTheoDoi.current?.()
      huyTheoDoi.current = null
    }
  }, [])

  /**
   * Bảng phụ đề do worker ghi về qua CRDT: tài liệu đổi mà PROP của block thì
   * không, nên không có gì bắt block vẽ lại. Thiếu đăng ký này thì nút "Lồng
   * tiếng" ở nguyên trạng thái disabled sau khi bảng đã về — đúng điều kịch
   * bản e2e S09 khẳng định ngược lại. Theo `isEditable` chứ không theo `coNut`:
   * người sửa trang không có context vẫn sửa tay bảng, và dòng phụ đề dưới
   * khung nổi phải theo chữ mới. Trang chỉ đọc không đổi nên không cần.
   *
   * Debounce `NHIP_QUET_LAI_MS`: `editor.onChange` bắn ở MỖI phím
   * gõ trên cả trang (không chỉ trong block này), và mỗi lượt tính lại
   * `duLieuTrang` là một lượt `editor.document` (toàn bộ cây ProseMirror →
   * block) rồi quét lại `timDuLieu` — O(doc) hai lần mỗi phím gõ trên một
   * bảng 600 dòng. Gõ dồn chỉ trả một lượt quét sau khi ĐÃ ngừng gõ.
   *
   * `NHIP_QUET_LAI_TOI_DA_MS` (maxWait) bên cạnh trailing timer thường: gõ
   * LIÊN TỤC với khoảng cách dưới `NHIP_QUET_LAI_MS` (gõ nhanh, hoặc một
   * transaction lập trình bắn dồn) reset trailing timer mãi mà không bao giờ
   * tới lượt chạy — nút "Lồng tiếng" đứng disabled suốt lúc đó. maxWait đặt
   * mốc ở lượt gõ ĐẦU của một chuỗi và luôn chạy đúng hạn đó dù chuỗi còn tiếp.
   */
  useEffect(() => {
    if (!suaDuoc) return
    let dongHo: ReturnType<typeof setTimeout> | null = null
    let dongHoToiDa: ReturnType<typeof setTimeout> | null = null
    const chay = () => {
      if (dongHo !== null) {
        clearTimeout(dongHo)
        dongHo = null
      }
      if (dongHoToiDa !== null) {
        clearTimeout(dongHoToiDa)
        dongHoToiDa = null
      }
      setLuotDoi((n) => n + 1)
    }
    const huy = editor.onChange(() => {
      if (dongHo !== null) clearTimeout(dongHo)
      dongHo = setTimeout(chay, NHIP_QUET_LAI_MS)
      // Chỉ đặt ở lượt ĐẦU chuỗi — đặt lại ở mỗi phím gõ thì maxWait trôi theo
      // trailing timer và mất hết tác dụng.
      if (dongHoToiDa === null) dongHoToiDa = setTimeout(chay, NHIP_QUET_LAI_TOI_DA_MS)
    })
    return () => {
      if (dongHo !== null) clearTimeout(dongHo)
      if (dongHoToiDa !== null) clearTimeout(dongHoToiDa)
      huy()
    }
  }, [suaDuoc, editor])

  // Một lượt đọc `editor.document` cho cả hai: getter này dựng lại toàn bộ cây
  // block mỗi lần gọi, mà memo chạy ở mỗi `editor.onChange` (mỗi phím gõ).
  const duLieuTrang = useMemo(() => {
    // `luotDoi` chỉ là cái cớ để tính lại (xem effect ngay trên); đọc ở đây để
    // nó không bị coi là dependency thừa.
    void luotDoi
    const blocks = editor.document as unknown as BlockLike[]
    const tim = timDuLieu(blocks, block.id, videoId ?? '')
    const bang = tim.bangId === null ? undefined : blocks.find((b) => b.id === tim.bangId)
    /** Chữ của các hàng phụ đề cho dòng dưới trình phát nổi (`KhungVideo`). */
    const doan = bang === undefined ? KHONG_DOAN : docDoanPhuDe(layHang(bang.content))
    return { ...tim, doan }
  }, [editor, block.id, videoId, luotDoi])

  /**
   * Chiều rộng kéo được ghi vào chính `source` (xem `NguonYoutube.rong`).
   * Chỉ cần `isEditable`, không cần context: kéo là sửa trang, không phải gửi
   * task, nên trang lịch sử/công khai (read-only) không có tay kéo còn người
   * sửa trang thì luôn có.
   */
  const doiRong = useCallback(
    (rong: number | null) => {
      if (nguon === null) return
      // Spread `nguon` so review marks (`canSua`) survive a resize.
      const { rong: _cu, ...giu } = nguon
      const moi = rong === null ? giu : { ...giu, rong }
      editor.updateBlock(block, { props: { source: ghiNguonYoutube(moi) } })
    },
    [block, editor, nguon],
  )

  const { dubtrackTrang, dubtrackPhat, dangSinh, tienDo, chonBan, nhanTam, xongTam, boTam } = useBanPhat(
    duLieuTrang.dubtracks,
    duLieuTrang.dubtrack,
    duLieuTrang.doan,
  )
  // `ctx.docGiongLocal` exists only for signed-in admins; a public page or a plain user has no voice list, yet the
  // names are public (`GET /api/dubbing/giong`). Kept apart from `giongLocal` so it never feeds the new-dub picker.
  const [tenGiongCongKhai, setTenGiongCongKhai] = useState<{ id: string; ten: string }[]>([])
  const canTenCongKhai = docGiongLocal === undefined && duLieuTrang.dubtracks.some((d) => d.giong.startsWith('local:'))
  useEffect(() => {
    if (!canTenCongKhai) return
    let huy = false
    fetch(urlServer('/api/dubbing/giong'))
      .then((res) => (res.ok ? res.json() : null))
      .then((body: unknown) => {
        const ds = (body as { giong?: unknown } | null)?.giong
        if (huy || !Array.isArray(ds)) return
        setTenGiongCongKhai(ds.flatMap((g) => (typeof g?.id === 'string' && typeof g?.ten === 'string' ? [{ id: g.id, ten: g.ten }] : [])))
      })
      .catch(() => {
        // 404 with dubbing off or a network error: the id stays as the label.
      })
    return () => {
      huy = true
    }
  }, [canTenCongKhai])
  const tenGiong = giongLocal.length > 0 ? giongLocal : tenGiongCongKhai
  const cacBan = useMemo(() => cacBanLongTieng(duLieuTrang.dubtracks, tenGiong), [duLieuTrang.dubtracks, tenGiong])

  const coNutDuyet = suaDuoc && !laBanXem && dubtrackTrang !== null
  const canSua = nguon?.canSua ?? KHONG_CAN_SUA
  const soCanSua = demCanSuaSong(canSua, duLieuTrang.doan)
  const dangDuyet = coNutDuyet && yeuCauDuyet && videoId !== null

  // The only writer of the param: an unmount while open (page change, block deleted) must
  // also drop it, or the overlay reopens on return.
  useEffect(() => {
    if (!dangDuyet) return
    ghiThamSoDuyet(block.id)
    return () => ghiThamSoDuyet(null)
  }, [dangDuyet, block.id])

  const nutDuyetRef = useRef<HTMLButtonElement | null>(null)
  const traFocusRef = useRef(false)
  // After the commit, not in dongDuyet: until the overlay unmounts its focus trap pulls focus back.
  useEffect(() => {
    if (dangDuyet || !traFocusRef.current) return
    traFocusRef.current = false
    nutDuyetRef.current?.focus()
  }, [dangDuyet])

  const moDuyet = useCallback(() => {
    const tay = dieuKhienRef.current
    tay?.tamDung()
    setBatDauDuyetMs(tay?.layThoiGianMs() ?? 0)
    setYeuCauDuyet(true)
  }, [])

  const dongDuyet = useCallback((ms: number) => {
    traFocusRef.current = true
    setYeuCauDuyet(false)
    dieuKhienRef.current?.tua(ms)
  }, [])

  const ghiCanSua = useCallback(
    (batDauMs: number) => {
      // Read at call time: `nguon` is the last render, and a mark from another
      // device may already be in the document (narrows the last-write-wins window).
      const hienTai = docNguonYoutube(String(editor.getBlock(block.id)?.props.source ?? ''))
      if (hienTai === null) return
      editor.updateBlock(block, {
        props: { source: ghiNguonYoutube({ ...hienTai, canSua: batTatCanSua(hienTai.canSua ?? [], batDauMs) }) },
      })
    },
    [block, editor],
  )

  /** Polls task `id` until it ends. Shared by a task this block just sent and a running dub found at mount. */
  const theoDoi = useCallback((c: YoutubeContext, id: string, cauXong: string) => {
    const huy = c.theoDoiTaskAi(
      id,
      (kq: KetQuaTask) => {
        if (daThao.current) return
        setDangCho(false)
        if (kq.loai === 'xong') xongTam()
        else boTam()
        if (kq.loai === 'xong') c.thongBao(cauXong, 'ok')
        else if (kq.loai === 'loi') c.thongBao(t('editor.youtube.workerLoi', { thongBao: kq.thongBao }), 'loi')
        // Nhánh thứ ba KHÔNG phải "worker báo lỗi": chính client mất dấu, task
        // vẫn có thể đang chạy tốt — xem docblock `KetQuaTask`.
        else c.thongBao(t('editor.youtube.matTheoDoi', { lyDo: moTaLyDo(kq) }), 'loi')
      },
      NHIP_POLL_MS,
      (ketQuaTam) => {
        if (daThao.current) return
        nhanTam(ketQuaTam)
      },
    )
    if (daThao.current) {
      huy()
      return
    }
    huyTheoDoi.current = huy
  }, [nhanTam, xongTam, boTam])

  const chayTask = useCallback(
    // `yeuCau` giữ ĐÚNG hình dạng của `GuiTask` (`duLieu` khớp `loai`):
    // một tham số duy nhất, discriminated union, nên gọi lệch cặp
    // (`loai: 'phu_de'` với `duLieu` của `long_tieng`) đỏ ngay ở typecheck
    // thay vì lộ ra ở HTTP 400 lúc bấm nút.
    async (
      yeuCau:
        | { loai: 'phu_de'; duLieu: { url: string; videoId: string } }
        | { loai: 'long_tieng'; duLieu: { videoId: string; giong: string } },
      cauXong: string,
    ) => {
      const c = ctxRef.current
      if (c === null) return
      daGuiTask.current = true
      huyTheoDoi.current?.()
      huyTheoDoi.current = null
      boTam()
      setDangCho(true)
      let id: string
      try {
        id = await c.guiTask({ ...yeuCau, pageId: c.pageId })
      } catch (error) {
        if (daThao.current) return
        setDangCho(false)
        c.thongBao(error instanceof Error ? error.message : t('editor.youtube.guiThatBai'), 'loi')
        return
      }
      if (daThao.current) return
      theoDoi(c, id, cauXong)
    },
    [theoDoi, boTam],
  )

  // After a reload the block no longer holds the task it started, so a running dub would stay silent
  // until /xong writes the page block. Skipped once this block sent a task of its own, even one still in flight.
  const timTaskDangChay = laBanXem ? undefined : ctx?.timTaskLongTiengDangChay
  useEffect(() => {
    if (timTaskDangChay === undefined || videoId === null) return
    let boQua = false
    void timTaskDangChay(videoId).then((id) => {
      const c = ctxRef.current
      if (boQua || id === null || c === null || daThao.current || daGuiTask.current) return
      setDangCho(true)
      theoDoi(c, id, t('editor.youtube.xongLongTieng'))
    })
    return () => {
      boQua = true
    }
  }, [timTaskDangChay, videoId, theoDoi])

  const guiPhuDe = useCallback(
    (url: string, id: string) => {
      // Ghi `source` TRƯỚC khi POST: nếu POST hỏng, block vẫn giữ được video vừa
      // dán và người dùng chỉ phải bấm lại, không phải dán lại link.
      // Bỏ qua khi không có gì đổi — `updateBlock` luôn dispatch một transaction
      // ProseMirror, commit vô nghĩa đẩy rác vào undo history (xem ChartBlockSpec).
      if (nguon === null || nguon.url !== url || nguon.videoId !== id) {
        editor.updateBlock(block, { props: { source: ghiNguonYoutube({ url, videoId: id }) } })
      }
      void chayTask({ loai: 'phu_de', duLieu: { url, videoId: id } }, t('editor.youtube.xongPhuDe'))
    },
    [block, chayTask, editor, nguon],
  )

  const layPhuDe = useCallback(() => {
    if (ctxRef.current === null) return
    let url: string
    let id: string
    if (nguon !== null) {
      url = nguon.url
      id = nguon.videoId
    } else {
      const daNhap = nhap.trim()
      const idNhap = docVideoId(daNhap)
      if (idNhap === null) {
        setLoiLink(t('editor.youtube.linkKhongHopLe'))
        return
      }
      url = daNhap
      id = idNhap
    }
    setLoiLink(null)
    if (duLieuTrang.bangId !== null && !window.confirm(t('editor.youtube.xacNhanLayLai'))) return
    guiPhuDe(url, id)
  }, [duLieuTrang.bangId, guiPhuDe, nguon, nhap])

  const longTieng = useCallback(() => {
    if (videoId === null || duLieuTrang.bangId === null || giong === '') return
    void chayTask(
      { loai: 'long_tieng', duLieu: { videoId, giong } },
      t('editor.youtube.xongLongTieng'),
    )
  }, [chayTask, duLieuTrang.bangId, giong, videoId])

  // The bar holds this very video of this page: the block shows a card instead of a second player.
  // `duLieu` only: its identity is stable across the periodic state reports (`NHIP_TRANG_THAI_MS`), so the block does not re-render with them.
  const duLieuNen = useSyncExternalStore(onPhatNenDoi, () => layPhatNen()?.duLieu ?? null)
  const dangNen =
    duLieuNen !== null && ctx !== null && videoId !== null && duLieuNen.pageId === ctx.pageId && duLieuNen.videoId === videoId
  /** Position `traVe()` returned; the player of this mount resumes there and starts by itself (the tap is the gesture). */
  const [batDauVe, setBatDauVe] = useState<number | null>(null)

  // Last state the player reported (at most one `NHIP_TRANG_THAI_MS` old). The unmount hand-off reads this and not `dieuKhienRef`:
  // child and parent cleanups run in an order that decides whether `Player` has already nulled the ref.
  const trangThaiRef = useRef<TrangThaiPlayer | null>(null)
  const baoTrangThai = useCallback((t: TrangThaiPlayer) => {
    trangThaiRef.current = t
  }, [])
  if (dangNen) trangThaiRef.current = null

  const giaoNen = useCallback(
    (batDauMs: number) => {
      if (ctx === null || videoId === null || dubtrackPhat === null) return
      // A later return (the bar closed with x) is a plain remount: it must not seek or autoplay with the old position.
      setBatDauVe(null)
      giao({
        pageId: ctx.pageId,
        videoId,
        giong: dubtrackPhat.giong,
        nhanGiong: dongGiong(dubtrackPhat.giong, tenGiong),
        dubtrack: dubtrackPhat,
        doan: duLieuTrang.doan,
        batDauMs,
      })
    },
    [ctx, videoId, dubtrackPhat, tenGiong, duLieuTrang.doan],
  )
  // A history-version preview closing is not leaving the page, hence `laBanXem`.
  const coThePhatNen = ctx !== null && !laBanXem && !dangSinh && dubtrackPhat !== null && !dangNen
  const giaoNenRef = useRef<(() => void) | null>(null)
  giaoNenRef.current = coThePhatNen
    ? () => {
        const tt = trangThaiRef.current
        if (tt !== null && tt.dangChay && tt.coLongTieng) giaoNen(tt.thoiGianMs)
      }
    : null
  useEffect(
    () => () => {
      giaoNenRef.current?.()
    },
    [],
  )

  const duaVeTrang = useCallback(() => {
    setBatDauVe(traVe())
  }, [])

  return (
    <div className="youtube-block" data-testid="youtube-block">
      {dangNen ? (
        <div className="youtube-dang-nen" data-testid="youtube-dang-phat-nen">
          <span>{t('editor.youtube.dangNen')}</span>
          <button type="button" data-testid="youtube-dua-ve-trang" onClick={duaVeTrang}>
            {t('editor.youtube.duaVe')}
          </button>
        </div>
      ) : videoId !== null ? (
        <LazyChunkBoundary label={t('editor.youtube.nhanTrinhPhat')} testid="youtube-player-load-failed">
          <Suspense fallback={<BlockSkeleton testid="youtube-player-loading" />}>
            <Player
              videoId={videoId}
              dubtrack={dubtrackPhat}
              dangSinh={dangSinh}
              tienDo={tienDo}
              onLoiAm={setLoiAm}
              rong={nguon?.rong ?? null}
              onDoiRong={suaDuoc ? doiRong : null}
              doan={duLieuTrang.doan}
              laBanXem={laBanXem}
              dieuKhienRef={dieuKhienRef}
              cacBan={cacBan}
              onChonBan={chonBan}
              batDauMs={batDauVe ?? undefined}
              tuPhat={batDauVe !== null}
              onTrangThai={baoTrangThai}
              onPhatNen={coThePhatNen ? giaoNen : undefined}
            />
          </Suspense>
        </LazyChunkBoundary>
      ) : null}

      {coNut ? (
        <div className="youtube-thanh">
          {videoId === null ? (
            <input
              data-testid="youtube-link-input"
              className="youtube-link-input"
              type="url"
              value={nhap}
              placeholder={t('editor.youtube.danLink')}
              aria-label={t('editor.youtube.linkAria')}
              onChange={(e) => {
                setNhap(e.currentTarget.value)
                setLoiLink(null)
              }}
            />
          ) : null}
          <button type="button" data-testid="youtube-lay-phu-de" onClick={layPhuDe} disabled={dangCho}>
            {t('editor.youtube.layPhuDe')}
          </button>
          {videoId !== null ? (
            <>
              <select
                data-testid="youtube-giong"
                aria-label={t('editor.youtube.giongAria')}
                value={giong}
                onChange={(e) => {
                  daChonTay.current = true
                  setGiong(e.currentTarget.value as Giong)
                }}
              >
                {giongLocal.length > 0 ? (
                  <optgroup label={t('editor.youtube.nhomGiong.local')}>
                    {giongLocal.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.ten}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
                {ctx.anGiongOpenai === true ? null : (
                  <optgroup label={t('editor.youtube.nhomGiong.openai')}>
                    {GIONG_OPENAI.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              <button
                type="button"
                data-testid="youtube-long-tieng"
                onClick={longTieng}
                disabled={duLieuTrang.bangId === null || giong === '' || dangCho}
                title={
                  duLieuTrang.bangId === null
                    ? t('editor.youtube.thieuBang')
                    : giong === '' && daNapGiong
                      ? t('editor.youtube.khongCoGiong')
                      : undefined
                }
              >
                {t('editor.youtube.longTieng')}
              </button>
            </>
          ) : null}
          {dangCho ? (
            <span className="youtube-chip" data-testid="youtube-chip">
              {t('editor.youtube.dangCho')}
            </span>
          ) : null}
        </div>
      ) : videoId === null ? (
        <div className="youtube-trong">{t('editor.youtube.chiQuanTri')}</div>
      ) : null}

      {coNutDuyet ? (
        <div className="youtube-thanh">
          <button type="button" ref={nutDuyetRef} data-testid="youtube-duyet" onClick={moDuyet}>
            {t('editor.youtube.duyet.tieuDe')}
          </button>
          {soCanSua > 0 ? (
            <span className="youtube-chip" data-testid="youtube-can-sua">
              {tSo('editor.youtube.canSua', soCanSua)}
            </span>
          ) : null}
        </div>
      ) : null}

      {dangDuyet && dubtrackTrang !== null
        ? createPortal(
            // Portaled out of BlockNote's contenteditable: inside it every key
            // target looks like a text field and shortcuts would leak to the page.
            <LazyChunkBoundary label={t('editor.youtube.nhanManDuyet')} testid="youtube-duyet-load-failed">
              <Suspense fallback={null}>
                <DuyetLongTieng
                  videoId={videoId}
                  dubtrack={dubtrackTrang}
                  doan={duLieuTrang.doan}
                  canSua={canSua}
                  batDauMs={batDauDuyetMs}
                  onBatTatCanSua={ghiCanSua}
                  onDong={dongDuyet}
                />
              </Suspense>
            </LazyChunkBoundary>,
            document.body,
          )
        : null}

      {loiLink !== null ? (
        <div className="youtube-loi" role="alert" data-testid="youtube-link-loi">
          {loiLink}
        </div>
      ) : null}

      {loiAm !== null ? (
        <div className="youtube-loi" role="alert" data-testid="youtube-am-loi">
          {loiAm}
        </div>
      ) : null}
    </div>
  )
}
