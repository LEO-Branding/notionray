import { useEffect, useState, useSyncExternalStore } from 'react'
import type * as Y from 'yjs'
import { openDoc, type CollabDoc } from './docManager'
import { listPages, observePages, type PageMeta, listCategories, observeCategories, type CategoryMeta, setLienKet } from './workspace'
import { lienKetKhac, timLienKetTrongFragment } from './lienKet'
import { dangKyXaTruocKhiTaiLai } from './xaTruocKhiTaiLai'
import {
  getConnectionStatus,
  subscribeConnectionStatus,
  type ConnectionStatus,
} from './connection'

// Mở workspace doc CHỈ trong effect — KHÔNG mở ở render body.
// Lý do: đã verify bằng trace — ở lần mount đầu,
// React 18 StrictMode double-invoke render trên hai fiber (hook-storage) ĐỘC LẬP
// nhau, không phải cùng fiber. Side-effect (openDoc) chạy ở lượt render bị fiber
// vứt bỏ sẽ mồ côi vĩnh viễn vì lượt đó không bao giờ có effect/cleanup chạy —
// không guard nào bằng useRef chặn được vì guard state của lượt bị vứt nằm trên
// chính fiber bị vứt. effect mount→cleanup→remount của StrictMode thì chạy đúng
// trên cùng fiber (đã verify refs cân bằng) nên mở doc ở đây là an toàn.
// Trả về null cho tới khi effect chạy xong (khoảng 1 tick, thường không nhận thấy).
export function useWorkspace(): CollabDoc | null {
  const [handle, setHandle] = useState<CollabDoc | null>(null)
  useEffect(() => {
    const h = openDoc('workspace')
    setHandle(h)
    return () => h.release()
  }, [])
  return handle
}

export function usePageDoc(pageId: string | null): CollabDoc | null {
  const [handle, setHandle] = useState<CollabDoc | null>(null)
  useEffect(() => {
    if (pageId === null) {
      setHandle(null)
      return
    }
    const h = openDoc(`page:${pageId}`)
    setHandle(h)
    return () => {
      setHandle(null)
      h.release()
    }
  }, [pageId])
  return handle
}

export function useWorkspacePages(doc: Y.Doc | null): PageMeta[] {
  const [pages, setPages] = useState<PageMeta[]>(() => (doc !== null ? listPages(doc) : []))
  useEffect(() => {
    if (doc === null) {
      setPages([])
      return
    }
    setPages(listPages(doc))
    return observePages(doc, () => setPages(listPages(doc)))
  }, [doc])
  return pages
}

export function useWorkspaceCategories(doc: Y.Doc | null): CategoryMeta[] {
  const [categories, setCategories] = useState<CategoryMeta[]>(() =>
    doc !== null ? listCategories(doc) : [],
  )
  useEffect(() => {
    if (doc === null) {
      setCategories([])
      return
    }
    setCategories(listCategories(doc))
    return observeCategories(doc, () => setCategories(listCategories(doc)))
  }, [doc])
  return categories
}

export function useConnectionStatus(): ConnectionStatus {
  return useSyncExternalStore(subscribeConnectionStatus, getConnectionStatus)
}

/** Debounce ghi chỉ mục liên kết — đủ chậm để gõ một câu không tạo update
 *  CRDT nào, đủ nhanh để panel backlink ở máy kia không "trễ" thấy được. */
export const DEBOUNCE_LIEN_KET_MS = 1000

/**
 * Giữ `lienKet` của trang đang mở khớp với nội dung.
 *
 * - Mount (mở trang): quét ngay, ghi nếu lệch — đây là đường TỰ CHỮA khi một
 *   client cũ/agent lỗi giữa chừng để chỉ mục trôi.
 * - `observeDeep` fragment → debounce → quét → ghi nếu lệch.
 * - Chỉ ghi khi `lienKetKhac`: đổi chữ mà không đổi link thì KHÔNG có update.
 *
 * Nhận `Y.Doc` thuần thay vì `CollabDoc` để test không cần docManager. Caller
 * (App) phải truyền `pageDoc` ĐÃ KHỚP `pageId` — `usePageDoc` trả handle trang
 * cũ trong một render sau khi đổi trang (xem `docKhopTrang` ở App.tsx, ngay
 * trên lời gọi hook này — Main.tsx có một biến cùng tên nhưng đó là cổng gác
 * cho Editor, không phải chỗ gọi hook).
 */
export function useCapNhatLienKet(
  pageDoc: Y.Doc | null,
  pageId: string | null,
  workspaceDoc: Y.Doc | null,
): void {
  useEffect(() => {
    if (pageDoc === null || pageId === null || workspaceDoc === null) return
    const fragment = pageDoc.getXmlFragment('document-store')
    const ghiNeuKhac = (): void => {
      // Fragment RỖNG (0 phần tử) — doc mới mở
      // qua `openDoc` là Y.Doc TRỐNG cho tới khi IndexedDB/provider đổ dữ liệu
      // vào (bất đồng bộ). BlockNote thật luôn giữ ÍT NHẤT một block (kể cả
      // trang trống có đúng một paragraph rỗng), nên fragment rỗng KHÔNG BAO
      // GIỜ là nội dung THẬT của một trang đã tồn tại — chỉ có thể là "chưa
      // nạp xong". Quét lúc này sẽ ra `[]`, và nếu trang có `lienKet` đã lưu
      // thì `lienKetKhac` thấy lệch rồi XOÁ SẠCH field đó — máy thứ hai mở
      // trang này rồi đóng ngay trong lúc mạng chậm (trong lúc đang nạp) là
      // mất chỉ mục vĩnh viễn, không ai biết. Bỏ qua lượt quét này; khi nạp
      // xong, `observeDeep` bên dưới tự bắn lại và quét đúng nội dung thật.
      if (fragment.length === 0) return
      const moi = timLienKetTrongFragment(fragment)
      const hienTai = listPages(workspaceDoc).find((p) => p.id === pageId)?.lienKet
      if (lienKetKhac(hienTai, moi)) setLienKet(workspaceDoc, pageId, moi)
    }
    ghiNeuKhac()
    let timer: ReturnType<typeof setTimeout> | null = null
    const handler = (): void => {
      if (timer !== null) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        ghiNeuKhac()
      }, DEBOUNCE_LIEN_KET_MS)
    }
    fragment.observeDeep(handler)
    const huyXa = dangKyXaTruocKhiTaiLai(() => {
      if (timer === null) return
      clearTimeout(timer)
      timer = null
      ghiNeuKhac()
    })
    return () => {
      huyXa()
      fragment.unobserveDeep(handler)
      if (timer !== null) clearTimeout(timer)
    }
  }, [pageDoc, pageId, workspaceDoc])
}
