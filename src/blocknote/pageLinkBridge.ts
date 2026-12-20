import { useSyncExternalStore } from 'react'

export interface PageLinkPageInfo {
  id: string
  title: string
  icon?: string
  /**
   * CHỈ có nghĩa khi `mode === 'public'`: đường đi tới trang được nhắc.
   * `null`/vắng mặt = người xem không đọc được trang đó (chưa chia sẻ).
   */
  href?: string | null
}

export interface PageLinkContext {
  getPages(): readonly PageLinkPageInfo[]
  subscribe(cb: () => void): () => void
  navigate(pageId: string): void
  /**
   * `'public'` = đang render trang công khai: KHÔNG có workspace doc nên mọi
   * pageId đều tra không ra. Không có cờ này thì `@trang` nào cũng hiện
   * "Trang đã xoá" và người đọc tưởng chủ trang đã xoá sạch.
   */
  mode?: 'public'
}

// Cầu một chiều App → editor: component inline pageLink render SÂU trong cây
// BlockNote (qua ReactRenderer riêng), không nhận được props/context của App —
// module singleton là đường dữ liệu gọn nhất không kéo tầng collab vào schema.
let current: PageLinkContext | null = null
let bridgeListeners: (() => void)[] = []

export function setPageLinkContext(ctx: PageLinkContext): void {
  current = ctx
  bridgeListeners.forEach((l) => l())
}

export function clearPageLinkContext(): void {
  current = null
  bridgeListeners.forEach((l) => l())
}

export function getPageLinkContext(): PageLinkContext | null {
  return current
}

// Cache theo pageId (không phải một biến module dùng chung): nhiều node
// pageLink với pageId khác nhau có thể render đồng thời trong cùng editor,
// một cache đơn sẽ bị các getSnapshot xen kẽ ghi đè lẫn nhau (thrash) và làm
// useSyncExternalStore luôn thấy tham chiếu mới → cảnh báo "getSnapshot should
// be cached" / render lại vô hạn.
// Khoá PHẢI gồm mọi field render ra (kể cả href): thiếu một field thì thay
// đổi chỉ ở field đó bị nuốt và node kẹt ở trạng thái cũ, không lỗi nào báo.
const snapshotCache = new Map<string, { key: string; info: PageLinkPageInfo | null }>()

export function usePageLinkInfo(pageId: string): PageLinkPageInfo | null {
  return useSyncExternalStore(
    (cb) => {
      bridgeListeners.push(cb)
      const unsubCtx = current?.subscribe(cb) ?? (() => {})
      return () => {
        bridgeListeners = bridgeListeners.filter((l) => l !== cb)
        unsubCtx()
      }
    },
    () => {
      const info = current?.getPages().find((p) => p.id === pageId) ?? null
      const key =
        info === null ? 'null' : `${info.id} ${info.title} ${info.icon ?? ''} ${info.href ?? ''}`
      const cached = snapshotCache.get(pageId)
      if (cached === undefined || cached.key !== key) {
        snapshotCache.set(pageId, { key, info })
        return info
      }
      return cached.info
    },
  )
}

export function isPublicMode(): boolean {
  return current?.mode === 'public'
}
