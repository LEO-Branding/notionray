import { usePageLinkInfo, getPageLinkContext, isPublicMode } from './pageLinkBridge'
import { hrefTrang } from './pageLinkMarkdown'
import { TRANG_KHONG_TEN_XUAT } from './chuXuat'
import { t } from '../i18n/dich'

interface PageLinkInlineProps {
  inlineContent: { type: 'pageLink'; props: { pageId: string } }
}

/**
 * `toExternalHTML` của `@trang` — thứ quyết định markdown/HTML khi export, copy
 * và khi API agent đọc trang. Ra `<a href="?page=<id>">Tên</a>` để
 * `htmlToMarkdown` của BlockNote dịch thành `[Tên](?page=<id>)`.
 *
 * KHÔNG dùng `PageLinkInline` cho việc này: component đó render headless không
 * có bridge (server) sẽ rơi vào nhánh "Trang đã xoá" và chữ đó đi thẳng vào
 * markdown — đã xảy ra thật: agent GET thấy "Trang đã xoá",
 * bài lên blog dính theo, vòng GET→PUT xoá link im lặng.
 *
 * Tra tên đồng bộ qua `getPageLinkContext()` chứ không qua hook: export chạy
 * một lượt, không có vòng đời để subscribe. Không tra được (không bridge, hoặc
 * trang đã xoá hẳn) thì dùng chính `pageId` làm nhãn — link vẫn round-trip
 * được, và không bao giờ bịa trạng thái của trang vào nội dung.
 */
export function PageLinkExternalHTML({ inlineContent }: PageLinkInlineProps) {
  const pageId = inlineContent.props.pageId
  const info = getPageLinkContext()?.getPages().find((p) => p.id === pageId)
  const ten = info === undefined ? pageId : info.title === '' ? TRANG_KHONG_TEN_XUAT : info.title
  return <a href={hrefTrang(pageId)}>{ten}</a>
}

/** Nội dung inline @trang: lưu CHỈ pageId, title/icon đọc động qua bridge —
 * đổi tên trang thì mọi link tự cập nhật, xoá trang thì link mờ đi. */
export function PageLinkInline({ inlineContent }: PageLinkInlineProps) {
  const info = usePageLinkInfo(inlineContent.props.pageId)
  const congKhai = isPublicMode()
  if (info === null) {
    // Ở trang công khai, tra không ra nghĩa là trang đã xoá HOẶC không được
    // server liệt kê — cả hai đều không nên nói gì thêm về nó.
    return (
      <span className="page-link deleted">{congKhai ? t('editor.pageLink.riengTu') : t('editor.pageLink.daXoa')}</span>
    )
  }
  const ten = info.title === '' ? t('editor.pageLink.khongTen') : info.title
  const icon = info.icon === undefined ? null : <span className="page-icon">{info.icon}</span>

  if (congKhai) {
    // Đọc không được: vẫn hiện tên để câu văn mạch lạc, nhưng không dẫn đi đâu
    // và nói rõ vì sao — bấm vào một link chết khó hiểu hơn nhiều.
    if (info.href === undefined || info.href === null) {
      return (
        <span className="page-link unavailable" title={t('editor.pageLink.chuaChiaSe')}>
          {icon}
          {ten}
        </span>
      )
    }
    // <a> thật, không phải button + location.href: khách vãng lai phải mở được
    // trong tab mới, chép được địa chỉ, và trình đọc màn hình phải gọi nó là link.
    return (
      <a className="page-link" href={info.href}>
        {icon}
        {ten}
      </a>
    )
  }

  return (
    <button
      type="button"
      className="page-link"
      onClick={() => getPageLinkContext()?.navigate(info.id)}
    >
      {icon}
      {ten}
    </button>
  )
}
