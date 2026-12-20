import { useCallback, useEffect, useRef, useState } from 'react'
import { layChuaXem } from '../share/formPhanHoiApi'
import { PublicLinkError } from '../share/publicLinksApi'

/**
 * Poll số phản hồi chưa xem theo form. Chỉ gọi khi tab đang
 * hiện; hiện lại thì gọi ngay. Khuôn `theoDoiTaskAi`: lỗi tạm thời đếm, đủ
 * `TRAN_LOI_LIEN_TIEP` thì ngừng tới lần tab hiện kế; 401/chưa có khoá là lỗi
 * vĩnh viễn — ngừng hẳn tới khi `apiKey` đổi. Dep là CHUỖI khoá chứ không
 * phải boolean "có khoá": tạo khoá mới sau 401 phải poll lại.
 */
export const CHU_KY_CHUA_XEM_MS = 60_000
export const TRAN_LOI_LIEN_TIEP = 3

/** Tổng badge Sidebar — bỏ trang đang trong Thùng rác: modal khoá "Xem phản
 * hồi" với trang đó nên không có đường đánh dấu đã xem, giữ lại thì badge kẹt
 * vĩnh viễn. */
/** So sánh NỘI DUNG hai map — cùng dùng để tránh dựng tham chiếu mới vô ích mỗi lượt poll (xem `useChuaXem`). */
function bangNhau(a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>): boolean {
  if (a.size !== b.size) return false
  for (const [k, v] of a) {
    if (b.get(k) !== v) return false
  }
  return true
}

export function tinhTongChuaXem(chuaXem: ReadonlyMap<string, number>, loaiTru: ReadonlySet<string>): number {
  let tong = 0
  for (const [pageId, n] of chuaXem) {
    if (!loaiTru.has(pageId)) tong += n
  }
  return tong
}

export function useChuaXem(apiKey: string | null): {
  chuaXem: ReadonlyMap<string, number>
  datVeKhong: (pageId: string) => void
} {
  const [chuaXem, setChuaXem] = useState<ReadonlyMap<string, number>>(() => new Map())
  // PageId đã `datVeKhong` KỂ TỪ lúc lượt poll hiện tại xuất phát. Lượt đó có
  // thể mang số đếm cũ (server đọc trước khi PATCH da-xem tới) — về muộn mà áp
  // nguyên là badge vừa về 0 sống dậy tới lượt kế. Không vứt cả lượt:
  // chỉ bỏ đúng những pageId trong tập này; xoá tập ở đầu mỗi lượt vì reset
  // xảy ra TRƯỚC khi lượt xuất phát thì server đã biết mốc.
  const daDatVeKhongRef = useRef(new Set<string>())
  const datVeKhong = useCallback((pageId: string) => {
    daDatVeKhongRef.current.add(pageId)
    setChuaXem((m) => {
      if (!m.has(pageId)) return m
      const n = new Map(m)
      n.delete(pageId)
      return n
    })
  }, [])

  useEffect(() => {
    if (apiKey === null) {
      setChuaXem((m) => (m.size === 0 ? m : new Map()))
      return
    }
    let huy = false
    let loiLienTiep = 0
    let dungHan = false
    let dangGoi = false
    const goi = async () => {
      if (huy || dungHan || dangGoi || document.visibilityState !== 'visible') return
      dangGoi = true
      daDatVeKhongRef.current.clear()
      try {
        const kq = await layChuaXem()
        if (huy) return
        loiLienTiep = 0
        const moi = new Map(Object.entries(kq))
        for (const pageId of daDatVeKhongRef.current) moi.delete(pageId)
        // Giữ tham chiếu CŨ khi nội dung không đổi — badge Sidebar và mọi hook
        // dùng `chuaXem` làm dep khỏi tái tính mỗi 60 s vô ích.
        setChuaXem((cu) => (bangNhau(cu, moi) ? cu : moi))
      } catch (error) {
        if (huy) return
        // Dừng poll là im lặng với người dùng (badge chỉ đứng yên) — một dòng
        // warn để ai soi console biết vì sao số không nhích.
        if (error instanceof PublicLinkError && (error.status === 401 || error.status === null)) {
          dungHan = true
          console.warn('[chua-xem] Polling stopped: invalid API key.', { status: error.status })
        } else {
          loiLienTiep += 1
          if (loiLienTiep === TRAN_LOI_LIEN_TIEP) {
            console.warn('[chua-xem] Polling paused after consecutive errors.', { loiLienTiep })
          }
        }
      } finally {
        dangGoi = false
      }
    }
    void goi()
    const timer = setInterval(() => {
      if (loiLienTiep < TRAN_LOI_LIEN_TIEP) void goi()
    }, CHU_KY_CHUA_XEM_MS)
    const khiDoiHien = () => {
      if (document.visibilityState !== 'visible') return
      loiLienTiep = 0
      void goi()
    }
    document.addEventListener('visibilitychange', khiDoiHien)
    return () => {
      huy = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', khiDoiHien)
    }
  }, [apiKey])

  return { chuaXem, datVeKhong }
}
