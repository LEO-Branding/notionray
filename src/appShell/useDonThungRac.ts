import { useEffect } from 'react'
import { waitProviderSynced, type CollabDoc } from '../collab/docManager'
import { purgeExpiredTrash } from '../collab/workspace'

export function useDonThungRac(
  workspace: CollabDoc | null,
  thuHoiLinkCuaNhanh: (ids: readonly string[], canhBao: 'im-lang') => void,
) {
  // Purge thùng rác quá hạn — CHỈ sau khi provider đã sync, vì purge trên bản
  // sao cũ có thể xoá meta mà client khác vừa khôi phục (restore gỡ
  // `deletedAt` chưa về tới đây). Sync xong thì `deletedAt` là bản hợp nhất
  // mới nhất, purge quá hạn là an toàn và idempotent giữa nhiều client.
  useEffect(() => {
    if (workspace === null) return
    let live = true
    void (async () => {
      // waitProviderSynced KHÔNG BAO GIỜ reject — hết timeout (offline/mất
      // kết nối) nó resolve(false), đây là NHÁNH BÌNH THƯỜNG (chưa sync thì
      // chưa purge), không phải lỗi nên không console.error.
      if (!(await waitProviderSynced(workspace, 8_000))) return
      if (!live) return
      const purged = purgeExpiredTrash(workspace.doc, Date.now())
      if (purged.length > 0) {
        console.info(`[App] Purged ${purged.length} pages older than 30 days from the trash.`)
        // Trang đã rời thùng rác vĩnh viễn nhưng link công khai của nó (nếu
        // lượt thu hồi lúc xoá mềm đã trượt vì offline) vẫn phục vụ nội dung
        // tới lượt orphan GC. Im lặng vì đây là dọn dẹp nền — người dùng không
        // bấm gì để gây ra nó nên cũng không có hành động nào để đáp lại.
        thuHoiLinkCuaNhanh(purged, 'im-lang')
      }
      // Không throw thì thôi; lỗi thật (vd giao dịch Y.Doc ném vì lý do không
      // lường trước) mà không bắt sẽ trôi vào unhandled rejection im lặng — thùng
      // rác không bao giờ được dọn và không ai biết. Chỉ console.error, KHÔNG
      // toast: purge là dọn dẹp nền, người dùng không có hành động nào để làm
      // với lỗi này (khác lỗi migrate — báo để người dùng tải lại thử lại).
    })().catch((error: unknown) => {
      console.error('[App] Trash purge failed.', error)
    })
    return () => {
      live = false
    }
  }, [workspace])
}
