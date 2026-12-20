import { urlServer } from '../lib/gocServer'
import { useEffect, useRef } from 'react'
import * as Y from 'yjs'
import { openDoc } from '../collab/docManager'
import { listPages, upsertPageMeta } from '../collab/workspace'
import { timLienKetTrongFragment } from '../collab/lienKet'
import { docYeuCauSaoChep, goThamSoSaoChep } from '../share/deepLinkSaoChep'
import { t } from '../i18n/dich'
import { layDangNhap } from '../plugins/dangKy'
import { fetchCoKey } from '../sync/fetchCoKey'
import { readSyncSettings } from '../sync/syncStore'
import { createId } from '../utils/id'

interface Props {
  /** Workspace doc từ `useWorkspace()` — null tới khi `openDoc` trả về (khoảng 1 tick sau mount). */
  workspace: Y.Doc | null
  onXong: (pageId: string, title: string) => void
  onLoi: (message: string) => void
}

/** Giữ handle mở thêm một lúc sau khi ghi để provider/IndexedDB kịp đẩy update đi (cùng hằng với exportImport.ts). */
const RELEASE_DELAY_MS = 5_000

// Hàm chứ không phải hằng: chữ phải tra theo ngôn ngữ lúc lỗi xảy ra, không phải lúc nạp module.
function thongDiepTheoMa(ma: number): string | undefined {
  if (ma === 401) return t('khung.trang.saoChep.phien401')
  if (ma === 403) return t('khung.trang.saoChep.khongDuocMoi403')
  if (ma === 404) return t('khung.trang.saoChep.khongTonTai404')
  return undefined
}

/**
 * Sao chép MỘT trang (không cây con, không remap `@trang`)
 * vào gốc workspace. Thứ tự là load-bearing (Y.Doc từ `openDoc`
 * RỖNG tới khi nạp): tải bytes và kiểm xong TRƯỚC, `openDoc` + `applyUpdate`
 * rồi mới `upsertPageMeta` — lỗi ở bất kỳ bước nào cũng không để lại trang rỗng.
 * Ảnh giữ nguyên URL `/api/files/<id>` (route không auth — cũng là lý do ảnh trang
 * riêng vẫn đọc được công khai, giới hạn đã biết) nên không cần copy.
 */
export async function saoChepTrang(workspace: Y.Doc, slug: string, pageId: string | null): Promise<{ id: string; title: string }> {
  const duong = urlServer(
    pageId === null
      ? `/api/public/doc/${encodeURIComponent(slug)}`
      : `/api/public/doc/${encodeURIComponent(slug)}/${encodeURIComponent(pageId)}`,
  )
  const res = await fetchCoKey(duong)
  if (!res.ok) throw new Error(thongDiepTheoMa(res.status) ?? t('khung.trang.saoChep.http', { ma: res.status }))
  const body = (await res.json()) as { title?: unknown; icon?: unknown; dataBase64?: unknown; cauHinhCot?: unknown }
  if (typeof body.dataBase64 !== 'string') throw new Error(t('khung.trang.saoChep.sai'))
  let giaiMa: string
  try {
    giaiMa = atob(body.dataBase64)
  } catch {
    // `atob` ném DOMException tiếng Anh (ví dụ InvalidCharacterError) với base64
    // hỏng — không cho message đó rò tới toast người dùng, quy về câu chung
    // với ca `dataBase64` sai kiểu ở trên.
    throw new Error(t('khung.trang.saoChep.sai'))
  }
  const bytes = Uint8Array.from(giaiMa, (ch) => ch.charCodeAt(0))
  // Kiểm bytes là update Yjs hợp lệ TRÊN DOC TẠM, trước khi `openDoc`: apply
  // thẳng vào doc thật mà ném ("Unexpected end of array"…) thì lỗi tiếng Anh rò
  // ra toast và handle vừa mở để lại doc rỗng mồ côi trong IndexedDB.
  const thu = new Y.Doc()
  try {
    Y.applyUpdate(thu, bytes)
  } catch {
    throw new Error(t('khung.trang.saoChep.sai'))
  } finally {
    thu.destroy()
  }
  const title = typeof body.title === 'string' ? body.title : ''
  const icon = typeof body.icon === 'string' && body.icon !== '' ? body.icon : null
  // Luật tô màu bảng là thuộc tính CỦA TRANG — chép theo. `layout`/
  // `accent` KHÔNG chép: server trả chúng từ node GỐC của link (thuộc tính của
  // cái link), sao chép một trang con mà gán kiểu của gốc là sai.
  const cauHinhCot = typeof body.cauHinhCot === 'string' && body.cauHinhCot !== '' ? body.cauHinhCot : null
  const id = createId()
  const h = openDoc(`page:${id}`)
  try {
    await h.whenLoaded
    // Cùng fragment `document-store`, KHÔNG remap id: link `@trang` nội bộ trong
    // bản sao trỏ id trang của chủ → hiện tên nhưng không mở được (đúng hành vi
    // mention tới trang không có trong workspace).
    Y.applyUpdate(h.doc, bytes)
    // `lienKet` là trường DẪN XUẤT từ nội dung: tính ngay từ fragment vừa
    // nạp để backlink đúng từ lúc tạo, không đợi ai mở bản sao cho hook
    // `useCapNhatLienKet` tự chữa. Id trong đó là trang của CHỦ (không
    // remap) — với workspace này chúng là trang không tồn tại, backlink tự bỏ qua.
    const lienKet = timLienKetTrongFragment(h.doc.getXmlFragment('document-store'))
    const soGoc = listPages(workspace).filter((p) => p.parentId === undefined && p.deletedAt === undefined).length
    upsertPageMeta(workspace, {
      id,
      title: t('khung.trang.saoChep.tieuDeBanSao', { ten: title === '' ? t('khung.trang.khongTen') : title }),
      order: soGoc,
      createdAt: new Date().toISOString(),
      ...(icon !== null ? { icon } : {}),
      ...(cauHinhCot !== null ? { cauHinhCot } : {}),
      ...(lienKet.length > 0 ? { lienKet } : {}),
    })
  } finally {
    setTimeout(() => h.release(), RELEASE_DELAY_MS)
  }
  return { id, title }
}

/**
 * Component HEADLESS mount VÔ ĐIỀU KIỆN ở App cạnh `SsoExchange` (cùng lý do
 * với SsoExchange: effect "quay về từ redirect" không được phụ thuộc UI nào đang mở).
 * Đọc + gỡ param NGAY ở effect đầu (StrictMode/tải lại không chạy đôi — ref
 * `daChay` chặn lượt hai), rồi chờ `workspace` non-null mới sao chép.
 */
export default function SaoChepTrang({ workspace, onXong, onLoi }: Props) {
  const yeuCauRef = useRef<ReturnType<typeof docYeuCauSaoChep> | undefined>(undefined)
  const daChayRef = useRef(false)
  const onXongRef = useRef(onXong)
  onXongRef.current = onXong
  const onLoiRef = useRef(onLoi)
  onLoiRef.current = onLoi

  useEffect(() => {
    if (yeuCauRef.current === undefined) {
      yeuCauRef.current = docYeuCauSaoChep(window.location.search)
      goThamSoSaoChep()
    }
    const yc = yeuCauRef.current
    if (yc === null || workspace === null || daChayRef.current) return
    daChayRef.current = true
    if (readSyncSettings().apiKey === null) {
      const ten = layDangNhap()?.ten
      onLoiRef.current(ten !== undefined ? t('khung.trang.saoChep.canDangNhap', { ten }) : t('khung.trang.saoChep.canDangNhapKhongTen'))
      return
    }
    saoChepTrang(workspace, yc.slug, yc.pageId)
      .then(({ id, title }) => onXongRef.current(id, title))
      .catch((error: unknown) => {
        console.error('[sao-chep] Could not copy the page.', error)
        onLoiRef.current(error instanceof Error && !(error instanceof TypeError) ? error.message : t('khung.trang.saoChep.loiMang'))
      })
  }, [workspace])

  return null
}
