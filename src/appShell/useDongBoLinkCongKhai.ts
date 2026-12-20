import { useCallback, useEffect, useRef, type Dispatch, type SetStateAction } from 'react'
import { dangKyXaTruocKhiTaiLai } from '../collab/xaTruocKhiTaiLai'
import {
  revokePublicLink,
  updatePublicLink,
  laLinkDaBienMat,
  thongDiepLoiCapNhatLink,
} from '../share/publicLinksApi'
import type { AppAction } from '../store/appStore'
import { t } from '../i18n/dich'
import { createId } from '../utils/id'

/** Hai đường gọi `dongBoMetaLinkCongKhai`, phân biệt theo BẢN CHẤT hành động. */
type NguonDongBo = 'doi-ten' | 'dat-icon'

/**
 * Chính sách đồng bộ meta link công khai, theo nguồn gọi.
 *
 * Đổi tên là chuỗi sự kiện gõ từng phím: phải gom lại (800ms) và im lặng.
 * Đặt icon là một click rời rạc: phải đi NGAY, và phải nói khi hỏng.
 *
 * Bảng này là hợp đồng của hàm — thêm đường gọi thứ ba trong tương lai buộc
 * phải khai báo chính sách của nó, không thừa hưởng ngầm như trước.
 */
const CHINH_SACH_DONG_BO: Record<NguonDongBo, { treMs: number; hienToastLoi: boolean }> = {
  'doi-ten': { treMs: 800, hienToastLoi: false },
  'dat-icon': { treMs: 0, hienToastLoi: true },
}

export function useDongBoLinkCongKhai({
  publicSlugs,
  setPublicSlugs,
  khongBietLink,
  xoaTrangThaiLink,
  dispatch,
  baoLoi,
}: {
  publicSlugs: Map<string, string>
  setPublicSlugs: Dispatch<SetStateAction<Map<string, string>>>
  khongBietLink: boolean
  xoaTrangThaiLink: (pageId: string) => void
  dispatch: Dispatch<AppAction>
  baoLoi: (message: string) => void
}) {
  // Ô tiêu đề là controlled, ghi mỗi phím (Main.tsx:54) — không debounce thì
  // mỗi ký tự là một PATCH.
  const patchTimers = useRef<Map<string, { timer: ReturnType<typeof setTimeout>; chay: () => Promise<void> }>>(new Map())
  useEffect(() => {
    const timers = patchTimers.current
    // A deliberate reload must not drop a pending public-link meta PATCH.
    const huyXa = dangKyXaTruocKhiTaiLai(async () => {
      const dangChay: Promise<void>[] = []
      for (const { timer, chay } of [...timers.values()]) {
        clearTimeout(timer)
        dangChay.push(chay())
      }
      await Promise.all(dangChay)
    })
    return () => {
      huyXa()
      for (const { timer } of timers.values()) clearTimeout(timer)
    }
  }, [])

  /**
   * Đẩy meta (tiêu đề + icon) của trang lên link công khai, độ trễ tuỳ nguồn
   * gọi (xem `CHINH_SACH_DONG_BO`) — tham số `nguon` chọn chính sách đó.
   *
   * Dùng CHUNG cho đổi tên và đặt icon: `renderShell` phía server ghép
   * "icon + tiêu đề" thành một nhãn duy nhất cho `<title>` và `og:title`, nên
   * icon là một nửa nhận dạng của link chứ không phải trang trí. Trước đây chỉ
   * đổi tên mới đồng bộ, nên icon gắn SAU lúc chia sẻ không bao giờ ra tới thẻ
   * preview (đã gặp thật trên production: link tạo trước, icon gắn sau, thẻ
   * mãi trống icon).
   *
   * Trang không công khai thì không có gì để đẩy — thoát sớm, không hẹn giờ.
   */
  function dongBoMetaLinkCongKhai(
    pageId: string,
    title: string,
    icon: string | undefined,
    nguon: NguonDongBo,
  ) {
    const slug = publicSlugs.get(pageId)
    if (slug === undefined) return
    const { treMs, hienToastLoi } = CHINH_SACH_DONG_BO[nguon]
    const cu = patchTimers.current.get(pageId)
    if (cu !== undefined) clearTimeout(cu.timer)
    const chay = (): Promise<void> => {
      patchTimers.current.delete(pageId)
      // Lệch meta trên trang công khai KHÔNG cùng hạng ở hai đường: đổi tên là
      // gõ từng phím nên im lặng; đặt icon là một click rời rạc mà người dùng
      // đang chờ kết quả, nên phải nói. Chính sách nằm ở CHINH_SACH_DONG_BO.
      return updatePublicLink(slug, title, icon).catch((error: unknown) => {
        // 404 KHÔNG phải chuyện thẩm mỹ: link đã bị thu hồi ở tab/thiết bị
        // khác. Giữ nguyên trạng thái "đang công khai" thì SharePopover vẫn
        // khoe công tắc bật cùng nút Sao chép, và người dùng gửi đi một link
        // chết. Gỡ khỏi publicSlugs để giao diện nói đúng sự thật. Ca này
        // KHÔNG toast ở cả hai đường — giao diện tự sửa là đủ.
        if (laLinkDaBienMat(error)) {
          setPublicSlugs((m) => {
            const next = new Map(m)
            next.delete(pageId)
            return next
          })
          // Link đã biến mất thì cũng không còn là form nữa — nếu không,
          // `formIds` giữ một pageId treo mà `publicSlugs` không còn slug,
          // và nút "Phản hồi" hiện ra cho một link đã bị thu hồi.
          xoaTrangThaiLink(pageId)
          return
        }
        console.warn(
          `[public] Could not update public link metadata (pageId=${pageId}, slug=${slug}).`,
          error,
        )
        if (hienToastLoi) baoLoi(thongDiepLoiCapNhatLink(error))
      })
    }
    patchTimers.current.set(pageId, { timer: setTimeout(chay, treMs), chay })
  }
  // Effect purge chạy sau `waitProviderSynced` (tới 8s) nên closure của nó giữ
  // bản `publicSlugs` từ lần render cũ — thường là bản RỖNG lúc mount, trước
  // khi listPublicLinks trả về. Đọc qua ref để mọi caller thấy bản mới nhất.
  const publicSlugsRef = useRef(publicSlugs)
  const khongBietLinkRef = useRef(khongBietLink)
  useEffect(() => {
    publicSlugsRef.current = publicSlugs
    khongBietLinkRef.current = khongBietLink
  }, [publicSlugs, khongBietLink])
  function canhBaoThuHoiHong(khoiPhucDuoc: boolean) {
    dispatch({
      type: 'toastAdd',
      toast: {
        id: createId(),
        // Nói rõ hậu quả (trang VẪN xem được) và một hành động THẬT SỰ làm
        // được. Trang trong thùng rác mở lại được nên còn đường tắt Chia sẻ;
        // trang đã xoá vĩnh viễn thì không, đừng bảo người dùng "thử lại".
        message: khoiPhucDuoc ? t('khung.trang.thuHoiLink.khoiPhucDuoc') : t('khung.trang.thuHoiLink.daXoaHan'),
        durationMs: 8000,
        tone: 'warn', // chưa hỏng: trang vẫn xem được, chỉ là link cũ chưa bị thu hồi
      },
    })
  }
  /**
   * Thu hồi link công khai của MỘT NHÁNH trang sắp biến mất khỏi giao diện.
   *
   * Nhận sẵn `ids` chứ không tự suy ra: caller phải tính TRƯỚC khi xoá khỏi
   * Y.Doc (sau đó không còn cây để duyệt), và thứ tự "thu hồi trước, xoá sau"
   * là điều App.publicLinks.test.tsx đang khoá.
   *
   * Vì sao cả nhánh chứ không riêng trang bị bấm: xoá một trang là xoá cả cây
   * con. Trang con đang công khai rơi vào thùng rác — không mở được nữa nên
   * mất luôn đường thu hồi qua giao diện — trong khi `/p/<slug>` của nó vẫn
   * phục vụ nội dung tới lượt orphan GC (tối đa ~60 ngày).
   */
  function thuHoiLinkCuaNhanh(ids: readonly string[], canhBao: 'khoi-phuc-duoc' | 'khong-khoi-phuc' | 'im-lang') {
    // Huỷ timer PATCH debounce của CẢ nhánh — thiếu bước này thì đổi tên rồi
    // xoá trong vòng 800ms vẫn bắn PATCH trễ cho slug vừa thu hồi.
    for (const id of ids) {
      const cho = patchTimers.current.get(id)
      if (cho !== undefined) {
        clearTimeout(cho.timer)
        patchTimers.current.delete(id)
      }
    }
    // Không biết trang nào đang công khai (đang nạp, hoặc nạp hỏng) thì KHÔNG
    // được im lặng bỏ qua: rất có thể đang có link sống mà client không nhìn
    // thấy. Trước đây chỉ ca "nạp hỏng" được canh, nên xoá trang trong lúc lượt
    // nạp còn đang bay sẽ bỏ luôn bước thu hồi mà không cảnh báo gì.
    if (khongBietLinkRef.current) {
      if (canhBao !== 'im-lang') canhBaoThuHoiHong(canhBao === 'khoi-phuc-duoc')
      return
    }
    const canThuHoi = ids.flatMap((id) => {
      const slug = publicSlugsRef.current.get(id)
      return slug === undefined ? [] : [{ id, slug }]
    })
    if (canThuHoi.length === 0) return
    void (async () => {
      const ketQua = await Promise.allSettled(canThuHoi.map(({ slug }) => revokePublicLink(slug)))
      // 404 = link đã biến mất sẵn (thu hồi ở tab khác) — đích đến đã đạt được.
      const xong = canThuHoi.filter((_, i) => {
        const r = ketQua[i]
        return r.status === 'fulfilled' || laLinkDaBienMat(r.reason)
      })
      if (xong.length > 0) {
        setPublicSlugs((m) => {
          const next = new Map(m)
          for (const { id } of xong) next.delete(id)
          return next
        })
        for (const { id } of xong) xoaTrangThaiLink(id)
      }
      if (xong.length < canThuHoi.length) {
        for (const r of ketQua) {
          if (r.status === 'rejected') console.error('[public] Link revoke failed.', r.reason)
        }
        if (canhBao !== 'im-lang') canhBaoThuHoiHong(canhBao === 'khoi-phuc-duoc')
      }
    })()
  }
  /**
   * Một link công khai của MỘT trang vừa được xác nhận là đã thu hồi (thu hồi
   * chủ động qua SharePopover/PanelForm, hoặc 404 tự phát hiện lúc PATCH/nạp).
   * Dùng chung cho `<Main onRevoked>` (SharePopover VÀ panel Form) —
   * tách thành `useCallback` để truyền thẳng làm prop ổn định cho cả hai.
   */
  const goLinkDaThuHoi = useCallback((pageId: string) => {
    // Huỷ PATCH debounce đang treo của chính trang này — link vừa bị thu hồi
    // thì PATCH trễ chỉ còn là một request 404 vô nghĩa.
    const cho = patchTimers.current.get(pageId)
    if (cho !== undefined) {
      clearTimeout(cho.timer)
      patchTimers.current.delete(pageId)
    }
    setPublicSlugs((m) => {
      const next = new Map(m)
      next.delete(pageId)
      return next
    })
    xoaTrangThaiLink(pageId)
  }, [xoaTrangThaiLink, setPublicSlugs])
  return { dongBoMetaLinkCongKhai, thuHoiLinkCuaNhanh, goLinkDaThuHoi }
}
