import { useEffect, useState, type Dispatch } from 'react'
import type { CollabDoc } from '../collab/docManager'
import type { AppAction } from '../store/appStore'
import { createId } from '../utils/id'
import { t, tSo } from '../i18n'

export const LEGACY_DISMISS_KEY = 'notion-test:legacy-banner-dismissed'

export function useMigrateLegacy(workspace: CollabDoc | null, dispatch: Dispatch<AppAction>) {
  // I4: banner cảnh báo dữ liệu cũ (workspace ĐÃ có trang nên bước migrate tự
  // động không chạy, xem hasUnmigratedLegacy trong effect migrate bên dưới).
  const [legacyBannerVisible, setLegacyBannerVisible] = useState(false)
  const [legacyMigrating, setLegacyMigrating] = useState(false)

  // Migration một lần từ dữ liệu cũ (server legacy hoặc localStorage) sang
  // Y.Doc — chỉ chạy khi workspace đã mở xong; tự canh "trống thật + chưa
  // từng migrate" bên trong migrateLegacyIfNeeded nên gọi vô điều kiện ở đây
  // là an toàn dù effect chạy lại (StrictMode/workspace đổi null→handle).
  //
  // DYNAMIC import — BẮT BUỘC, không phải tối ưu tùy hứng: `collab/migrateLegacy.ts`
  // import tĩnh `collab/conversion.ts`, vốn kéo theo @blocknote/core +
  // @blocknote/core/yjs (đo bằng `bundleEntrySize.test.ts`: import tĩnh ở đây
  // làm entry gzip vượt trần 280000B) — cùng kỷ luật với
  // `markdownExport`/`markdownImport`/`exportImport`. Effect này chạy MỖI LẦN
  // App mount (không đợi người dùng bấm gì), nên chi phí import động trả đúng
  // một lần đầu tiên workspace sẵn sàng.
  useEffect(() => {
    if (workspace === null) return
    void (async () => {
      const { migrateLegacyIfNeeded, hasUnmigratedLegacy } = await import('../collab/migrateLegacy')
      const n = await migrateLegacyIfNeeded(workspace)
      if (n !== null && n > 0) {
        dispatch({
          type: 'toastAdd',
          toast: {
            id: createId(),
            message: tSo('khung.duLieu.cu.daChuyenTuDong', n),
            durationMs: 9000,
            tone: 'success', // thao tác chuyển dữ liệu cũ đã thành công
          },
        })
      }
      // I4: nhánh tự động (n !== null) chỉ chạy khi workspace TRỐNG. Workspace
      // đã có trang (n === null) là ca lọt lưới — kiểm thêm còn dữ liệu cũ hay
      // không, trừ khi người dùng đã bấm "Bỏ qua" trước đó.
      if (n === null && localStorage.getItem(LEGACY_DISMISS_KEY) === null) {
        if (hasUnmigratedLegacy(workspace)) setLegacyBannerVisible(true)
      }
      // Không throw thì thôi; lỗi (import động thất bại, migrateLegacyIfNeeded
      // ném vì lý do không lường trước) mà không bắt sẽ trôi vào unhandled rejection
      // im lặng — người dùng không hề biết dữ liệu cũ chưa được chuyển.
    })().catch((error: unknown) => {
      console.error('[App] Legacy data migration step failed.', error)
      dispatch({
        type: 'toastAdd',
        toast: {
          id: createId(),
          message: t('khung.duLieu.cu.buocLoi'),
          durationMs: 9000,
          tone: 'error', // bước chuyển dữ liệu tự động thất bại
        },
      })
    })
  }, [workspace, dispatch])

  // I4: người dùng bấm "Chuyển ngay" trên banner — cùng dynamic import với
  // effect migrate ở trên, giữ kỷ luật bundle (xem ghi chú DYNAMIC import).
  async function handleLegacyMigrate() {
    if (workspace === null) return
    setLegacyMigrating(true)
    try {
      const { migrateLegacyAppend } = await import('../collab/migrateLegacy')
      const n = await migrateLegacyAppend(workspace)
      dispatch({
        type: 'toastAdd',
        toast: {
          id: createId(),
          message: tSo('khung.duLieu.cu.daChuyen', n),
          durationMs: 9000,
          tone: 'success', // chuyển dữ liệu cũ theo yêu cầu đã thành công
        },
      })
      setLegacyBannerVisible(false)
    } catch (error) {
      console.error('[App] On-demand legacy data migration failed.', error)
      dispatch({
        type: 'toastAdd',
        toast: {
          id: createId(),
          message: t('khung.duLieu.cu.chuyenLoi'),
          durationMs: 9000,
          tone: 'error', // chuyển dữ liệu cũ theo yêu cầu thất bại
        },
      })
    } finally {
      setLegacyMigrating(false)
    }
  }

  return { legacyBannerVisible, setLegacyBannerVisible, legacyMigrating, handleLegacyMigrate }
}
