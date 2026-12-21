import { useCallback, useEffect, useMemo, useState } from 'react'
import type { PageMeta } from '../collab/workspace'
import { gocCongKhaiTheoCay, hrefCongKhaiTheoCay } from '../utils/pageTree'
import { listPublicLinks } from '../share/publicLinksApi'
import type { PhamVi } from '../share/phamVi'
import { duongDanCongKhai } from '../public/publicSlug'
import { hrefCongKhai } from '../lib/gocServer'
import { readSyncSettings } from '../sync/syncStore'

// Href ra `<a>` ở sidebar: server khác origin thì cần đủ gốc server.
function mapHref(m: Map<string, string>): Map<string, string> {
  return new Map([...m].map(([id, h]) => [id, hrefCongKhai(h)]))
}

export function useLinkCongKhai(pages: PageMeta[]) {
  // pageId → slug của link công khai. Nạp MỘT lần lúc mount: SharePopover cần
  // biết trang nào đang công khai, và hai móc đồng bộ ở `useDongBoLinkCongKhai` cần slug.
  const [publicSlugs, setPublicSlugs] = useState<Map<string, string>>(new Map())
  // `publicSlugs` rỗng có BA nghĩa, không phải hai:
  //   'xong'     — đã hỏi xong, chắc chắn không trang nào đang công khai
  //   'dang-nap' — đang hỏi, CHƯA biết
  //   'loi'      — đã hỏi, hỏng, KHÔNG biết
  // Chỉ hai nghĩa cuối mới là "không biết", và chúng phải được xử lý GIỐNG
  // nhau. Nếu chỉ tách ca 'loi' thì vẫn còn cửa sổ từ lúc mount
  // (UI render tức thì từ IndexedDB) tới lúc `listPublicLinks()` trả về: trong
  // cửa sổ đó tập rỗng trùng khít hình dạng "chắc chắn không có gì", nên một cú
  // kéo vào cây đang công khai đi thẳng, không dialog, không dấu 🌐 — âm thầm
  // cấp quyền đúng cái việc dialog này sinh ra để chặn. Cửa sổ thường vài trăm
  // mili-giây, nhưng kéo dài cả phiên nếu kết nối treo (`goi()` trong
  // publicLinksApi.ts không đặt AbortSignal.timeout).
  const [trangThaiLink, setTrangThaiLink] = useState<'dang-nap' | 'xong' | 'loi'>('dang-nap')
  // "Không biết trang nào đang công khai" — gộp hai nghĩa 'dang-nap' và 'loi'.
  const khongBietLink = trangThaiLink !== 'xong'
  // Tập link đang ở chế độ FORM — pageId, suy từ CHÍNH danh sách link vừa
  // nạp. Một form không phủ cây con (nộp câu trả lời không phải "xuất bản một
  // trang con"), nên `gocCongKhai`/`publicHrefs` bên dưới phải LOẠI form khỏi
  // tập truyền cho `gocCongKhaiTheoCay`/`hrefCongKhaiTheoCay` rồi cộng lại href
  // cho riêng CHÍNH trang form.
  const [formIds, setFormIds] = useState<Set<string>>(new Set())
  // Tập link ĐÍCH DANH (pageId). Một link
  // riêng KHÔNG làm cây dưới nó công khai, và CẮT nhánh cây công khai của tổ
  // tiên (cùng luật `trongCayCongKhai` ở server): badge 🌐 dừng ở nó, badge
  // riêng phủ nó và cây dưới, dialog kéo-thả hỏi bằng câu "người được mời".
  const [riengIds, setRiengIds] = useState<Set<string>>(new Set())
  const datPhamVi = useCallback((pageId: string, phamVi: PhamVi) => {
    setRiengIds((s) => {
      if ((phamVi === 'dich_danh') === s.has(pageId)) return s
      const next = new Set(s)
      if (phamVi === 'dich_danh') next.add(pageId)
      else next.delete(pageId)
      return next
    })
  }, [])
  // Gỡ `pageId` khỏi `formIds` VÀ `riengIds` — dùng ở MỌI nơi một link ngừng
  // tồn tại: thu hồi (bấm nút, hoặc 404 SharePopover tự phát hiện lúc nạp/PATCH
  // cấu hình) và 404 phát hiện lúc đồng bộ meta nền. Hai tập là thuộc tính CỦA
  // LINK, không phải của trang: link tạo lại luôn là trang + cong_khai.
  // Đã gặp trên production: chỉ dọn `formIds` thì trang từng "Chỉ người
  // được mời" chia sẻ lại vẫn mang badge 🔒.
  const xoaTrangThaiLink = useCallback((pageId: string) => {
    const bo = (s: Set<string>) => {
      if (!s.has(pageId)) return s
      const next = new Set(s)
      next.delete(pageId)
      return next
    }
    setFormIds(bo)
    setRiengIds(bo)
  }, [])
  useEffect(() => {
    let huy = false
    void (async () => {
      // Chưa có khoá API là trạng thái BÌNH THƯỜNG (chưa bật đồng bộ): không
      // trang nào công khai được, nên danh sách rỗng là ĐÚNG chứ không phải
      // thiếu thông tin. Nút Chia sẻ vẫn hiện và sẽ báo lỗi tử tế khi bấm.
      // Phải đặt 'xong' TƯỜNG MINH ở đây: bỏ qua thì người dùng chưa bật đồng
      // bộ kẹt vĩnh viễn ở 'dang-nap' và mọi cú kéo mọc ra một dialog vô nghĩa.
      if (readSyncSettings().apiKey === null) {
        if (!huy) setTrangThaiLink('xong')
        return
      }
      try {
        const links = await listPublicLinks()
        if (!huy) {
          setPublicSlugs(new Map(links.map((l) => [l.pageId, l.slug])))
          setFormIds(new Set(links.filter((l) => l.cheDo === 'form').map((l) => l.pageId)))
          setRiengIds(new Set(links.filter((l) => l.phamVi === 'dich_danh').map((l) => l.pageId)))
          setTrangThaiLink('xong')
        }
      } catch (error) {
        // Tới đây là có khoá API mà vẫn hỏng (mất mạng, 5xx, khoá bị thu hồi):
        // client KHÔNG biết trang nào đang công khai.
        console.error('[public] Could not load the public link list.', error)
        if (!huy) setTrangThaiLink('loi')
      }
    })()
    return () => {
      huy = true
    }
  }, [])
  // Id các trang có link riêng (KHÔNG phải form) — đầu vào của
  // `gocCongKhaiTheoCay`. Lọc form ở ĐÂY, không đổi hai hàm nguồn: chúng còn
  // được dùng nguyên bản ở nơi khác (test, `idTrongCayCongKhai`…).
  const idTrangKhongForm = useMemo(
    () => [...publicSlugs.keys()].filter((id) => !formIds.has(id) && !riengIds.has(id)),
    [publicSlugs, formIds, riengIds],
  )
  // Mọi trang đọc được công khai theo cây → gốc đang phủ nó. Suy từ publicSlugs
  // + cây hiện tại, không lưu riêng. Đây là NGUỒN của cả ba thứ bên dưới.
  // Trang riêng cắt nhánh (`riengIds`) — xem `getDescendantIds`.
  const gocCongKhai = useMemo(
    () => gocCongKhaiTheoCay(pages, idTrangKhongForm, riengIds),
    [pages, idTrangKhongForm, riengIds],
  )
  // Cây chia sẻ đích danh: gốc riêng + hậu duệ, cắt ở gốc CÔNG KHAI (một trang
  // công khai nằm dưới cây riêng vẫn công khai — server không cắt gốc cong_khai).
  const idCongKhaiThat = useMemo(() => new Set(idTrangKhongForm), [idTrangKhongForm])
  const gocRieng = useMemo(
    () => gocCongKhaiTheoCay(pages, riengIds, idCongKhaiThat),
    [pages, riengIds, idCongKhaiThat],
  )
  // Tập trang đang lộ — dùng cho cảnh báo lúc kéo. Lấy thẳng từ bản đồ gốc chứ
  // KHÔNG từ tập khoá của publicHrefs: mọi bộ lọc thêm vào khâu dựng URL sau
  // này sẽ âm thầm thu hẹp tập này, tức là im lặng bỏ qua cảnh báo quyền.
  //
  // Form KHÔNG nằm trong tập này (trừ hậu duệ — vốn chẳng bao giờ có): kéo một
  // trang vào dưới form không "làm nó công khai theo cây" như một trang
  // thường, nên không cần hỏi. Bấm nút 🌐 trực tiếp trên form vẫn thấy badge —
  // đó là `publicHrefs` riêng, không phải tập cảnh báo kéo-thả này.
  const publicTreeIds = useMemo(() => new Set(gocCongKhai.keys()), [gocCongKhai])
  // Đường dẫn `/p/...` cho dấu 🌐 ở sidebar (vừa báo trạng thái vừa là link).
  // Form chỉ phủ CHÍNH nó — cộng thêm sau khi đã dựng href theo cây (không
  // form) để không lặp lại logic hậu duệ của `hrefCongKhaiTheoCay`.
  const publicHrefs = useMemo(() => {
    const slugTrang = new Map([...publicSlugs].filter(([id]) => !formIds.has(id) && !riengIds.has(id)))
    const out = hrefCongKhaiTheoCay(pages, slugTrang, riengIds)
    for (const id of formIds) {
      // Form riêng đi badge riêng (bên dưới), không phải 🌐.
      if (riengIds.has(id)) continue
      const slug = publicSlugs.get(id)
      if (slug !== undefined) out.set(id, duongDanCongKhai(slug))
    }
    return mapHref(out)
  }, [pages, publicSlugs, formIds, riengIds])
  // Đường dẫn cho badge riêng — cùng công thức, đổi vai hai tập; form riêng chỉ
  // phủ chính nó như form công khai.
  const riengHrefs = useMemo(() => {
    const slugRieng = new Map([...publicSlugs].filter(([id]) => riengIds.has(id) && !formIds.has(id)))
    const out = hrefCongKhaiTheoCay(pages, slugRieng, idCongKhaiThat)
    for (const id of formIds) {
      if (!riengIds.has(id)) continue
      const slug = publicSlugs.get(id)
      if (slug !== undefined) out.set(id, duongDanCongKhai(slug))
    }
    return mapHref(out)
  }, [pages, publicSlugs, formIds, riengIds, idCongKhaiThat])
  return {
    publicSlugs,
    setPublicSlugs,
    khongBietLink,
    formIds,
    setFormIds,
    datPhamVi,
    xoaTrangThaiLink,
    gocCongKhai,
    gocRieng,
    publicTreeIds,
    publicHrefs,
    riengHrefs,
  }
}
