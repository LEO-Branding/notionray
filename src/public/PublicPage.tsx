import { Suspense, lazy, useEffect, useRef, useState, type CSSProperties } from 'react'
import * as Y from 'yjs'
import { ThemeProvider } from '../theme/ThemeProvider'
import { setPageLinkContext } from '../blocknote/pageLinkBridge'
import { EditorSkeleton } from '../components/Skeleton'
import LazyChunkBoundary from '../components/LazyChunkBoundary'
import { readPublicFullWidth, writePublicFullWidth } from './publicPrefs'
import { ACCENT_MAC_DINH, laMauHopLe } from './docAccent'
import { headerBearer } from './khoaDangNhap'
import { t } from '../i18n/dich'
import KhongTimThayTrang from './KhongTimThayTrang'
// Model thuần, KHÔNG import gì từ `collab/` — được phép ở tầng `public/`, xem
// docstring đầu file cotModel.ts.
import { parseCauHinhCot, type CauHinhCot } from '../blocknote/cot/cotModel'
import '../App.css'
import './publicPage.css'

// Lazy y như Main.tsx: giữ entry public nhỏ, và chunk BlockNote dùng CHUNG với
// entry chính thay vì bị nhân đôi.
const Editor = lazy(() => import('../components/Editor'))
// Mục lục cũng lazy, nhưng vì một lý do khác: `publicEntrySize.test.ts` khoá
// entry công khai ở 2300 B gzip (đo 2283 B). Nhập tĩnh PublicToc là cộng thẳng
// cả cây mục lục vào entry và ăn gần hết phần dư địa đó.
const PublicToc = lazy(() => import('./PublicToc'))
// chunk riêng — entry công khai bị khoá 2300 B; chỉ nạp khi `cheDo === 'form'`
const FormDien = lazy(() => import('./FormDien'))
// Hai màn 401/403 (câu chữ + nút đăng nhập) cũng lazy cùng lý do: khách
// đọc link công khai thường (không đích danh) không trả byte nào cho chúng.
const ManChiaSeRieng = lazy(() => import('./ManChiaSeRieng'))

/** Thông tin một `@trang` xuất hiện trong nội dung. Khai TẠI CHỖ, không import
 *  PageMeta từ src/collab/** — gate publicBundleIsolation cấm entry công khai
 *  chạm thư mục đó, kể cả qua import type viết thiếu chữ `type`. */
interface LinkInfo {
  title: string
  icon: string | null
  href: string | null
}
interface ChildInfo {
  id: string
  title: string
  icon: string | null
}
/**
 * Hình dạng thân `GET /api/public/doc/...`.
 *
 * Năm field cuối khai TUỲ CHỌN, và đó là sự thật chứ không phải phòng xa:
 * `body` chỉ được ÉP KIỂU từ JSON thô, không có xác nhận runtime nào, mà
 * lượt deploy tĩnh KHÔNG deploy `server/` — nó chỉ đẩy bundle tĩnh. Giữa lượt
 * merge một PR sửa backend và lượt triển khai server bằng tay,
 * frontend mới thật sự gọi một backend cũ không có năm field này.
 *
 * Khai chúng BẮT BUỘC là bảo TypeScript nói dối: mọi `?? ` bên dưới trông như
 * thừa, và lượt dọn dẹp tiếp theo sẽ gỡ đúng cái lưới đang đỡ.
 */
interface DocBody {
  title: string
  icon: string | null
  dataBase64: string
  pageId: string
  rootPageId: string
  rootTitle: string
  children?: ChildInfo[]
  links?: Record<string, LinkInfo>
  layout?: 'note' | 'doc'
  accent?: string | null
  /** Chuỗi JSON đã serialize, xem `serializeCauHinhCot` — KHÔNG phải object. */
  cauHinhCot?: string | null
  /** Ba field form — vắng mặt (backend cũ) nghĩa là trang thường, không phải form. */
  cheDo?: 'trang' | 'form'
  yeuCauDanhTinh?: boolean
  dongNhan?: boolean
  /** Ba field đích danh — vắng mặt (backend cũ) nghĩa là trang công khai bình thường.
   *  Server còn trả `phamVi` nhưng client chưa dùng — không khai để kiểu không nói dối. */
  laChu?: boolean
  daNop?: boolean
  nguoiNop?: { email: string } | null
}

type PageState =
  | { kind: 'loading' }
  | { kind: 'not-found' }
  /** Trang đọc được, nhưng server chưa có bản sao nội dung — xem chỗ set. */
  | { kind: 'chua-dong-bo' }
  | { kind: 'error' }
  /** 401: chưa đăng nhập (kể cả key hỏng/thu hồi). */
  | { kind: 'can-dang-nhap' }
  | { kind: 'khoa-hong' }
  /** 403: đã đăng nhập nhưng không có trong danh sách được mời. */
  | { kind: 'khong-duoc-moi'; email: string | null }
  | {
      kind: 'ready'
      title: string
      icon: string | null
      doc: Y.Doc
      pageId: string
      rootPageId: string
      rootTitle: string
      children: ChildInfo[]
      layout: 'note' | 'doc'
      accent: string
      cauHinhCot: CauHinhCot
      /** Người xem hiện tại có phải chủ trang không (server phán, không suy ở client). */
      laChu: boolean
      /** Request có mang Bearer không (có key trong localStorage), dùng để ẩn nút Sao chép của khách. */
      coKhoa: boolean
      /** `null` = trang thường; có giá trị = bọc Editor trong FormDien. */
      form: { yeuCauDanhTinh: boolean; dongNhan: boolean; daNop: boolean; nguoiNop: { email: string } | null } | null
    }

/**
 * Trang công khai chỉ đọc.
 *
 * KHÔNG dùng IndexedDB, KHÔNG mở WebSocket. Ngoại lệ CÓ CHỦ ĐÍCH: đọc ĐÚNG MỘT key từ localStorage['notion-test:sync'] qua
 * `khoaDangNhap.ts` để gửi Bearer — kể cả với link công khai (vô hại; cần cho
 * `daNop`, nút Sao chép, "(xác minh)"). Vẫn KHÔNG IndexedDB, KHÔNG WebSocket,
 * KHÔNG import sync/ (gate publicBundleIsolation). Nội dung tới từ MỘT lần
 * `GET /api/public/doc/<slug>` (hoặc `/api/public/doc/<slug>/<pageId>` khi
 * đang xem một trang con) rồi nạp vào một Y.Doc cục bộ — muốn thấy bản mới
 * thì tải lại trang.
 */
export default function PublicPage({ slug, pageId }: { slug: string; pageId: string | null }) {
  const [state, setState] = useState<PageState>({ kind: 'loading' })
  const [fullWidth, setFullWidth] = useState(() => readPublicFullWidth())
  // Vùng chứa nội dung editor — mục lục quét heading bên trong đúng vùng này,
  // không quét cả document (tránh nhặt phải chính chữ trong mục lục).
  const contentRef = useRef<HTMLDivElement>(null)
  // Thông tin @trang do server cấp: chỉ gồm những trang THẬT SỰ được nhắc trong
  // nội dung trang này. Trang chưa chia sẻ có tên nhưng `href` null.
  const [links, setLinks] = useState<Record<string, LinkInfo>>({})

  useEffect(() => {
    // Trang công khai không có workspace doc — danh sách trang tới từ `links`
    // của API. Cờ `mode: 'public'` để PageLinkSpec biết nó đang ở trang công
    // khai (nhánh không tra được hiện "Trang riêng tư", xem pageLinkBridge.ts).
    setPageLinkContext({
      getPages: () =>
        Object.entries(links).map(([id, info]) => ({
          id,
          title: info.title,
          ...(info.icon === null ? {} : { icon: info.icon }),
          href: info.href,
        })),
      subscribe: () => () => {},
      navigate: (id: string) => {
        const href = links[id]?.href
        if (href != null) location.href = href
      },
      mode: 'public',
    })
  }, [links])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const duong =
          pageId === null
            ? `/api/public/doc/${encodeURIComponent(slug)}`
            : `/api/public/doc/${encodeURIComponent(slug)}/${encodeURIComponent(pageId)}`
        // Giữ `header` lại để đặt `coKhoa` bên dưới mà không đọc localStorage
        // lần hai — `headerBearer()` gọi `docKhoaDangNhap()` mỗi lần.
        const header = headerBearer()
        const res = await fetch(duong, { headers: header })
        if (cancelled) return
        // CHỈ 404 mới là "không có". Giữ nguyên lý lẽ cũ: gộp mọi mã lỗi vào
        // đây là nói dối người xem rằng link đã bị thu hồi.
        if (res.status === 404) {
          // Trong 404 còn hai nghĩa nữa. `chua-dong-bo` = trang NẰM TRONG cây
          // công khai (server đã chứng minh quyền) nhưng chưa có bản sao nội
          // dung trên server — trang chưa từng được mở kể từ khi bật đồng bộ.
          // Nói "đã được thu hồi" ở đây là đổ cho chủ trang cắt quyền đúng lúc
          // quyền vẫn còn nguyên.
          //
          // `.json()` bọc try riêng: backend CHƯA restart sau deploy trả 404
          // text trần, và một proxy chen ngang cũng vậy — không đọc được thân
          // thì rơi về nhánh "không tìm thấy" cũ, không được vỡ thành màn lỗi.
          let ma: string | null = null
          try {
            ma = ((await res.json()) as { error?: string }).error ?? null
          } catch {
            ma = null
          }
          if (cancelled) return
          setState({ kind: ma === 'chua-dong-bo' ? 'chua-dong-bo' : 'not-found' })
          return
        }
        // Hai mã KHÁC 404 có chủ đích (server phân biệt "phải đăng nhập"
        // với "không tồn tại"). Thân JSON đọc khoan dung (cùng lý do nhánh
        // 404): `error` và `email` là chuỗi thì dùng, còn lại coi như không có.
        if (res.status === 401 || res.status === 403) {
          let than: { error?: unknown; email?: unknown } = {}
          try {
            than = (await res.json()) as typeof than
          } catch { /* thân không phải JSON — coi như rỗng */ }
          if (cancelled) return
          // 401 `unauthorized` = key trên máy bị thu hồi/hỏng (keyAuthTuyChon
          // fail-closed, link công khai cũng 401) → màn riêng, không nói "chia
          // sẻ riêng"; đăng nhập lại để SsoExchange làm mới key rồi quay về.
          if (res.status === 401) {
            setState({ kind: than.error === 'unauthorized' ? 'khoa-hong' : 'can-dang-nhap' })
            return
          }
          setState({ kind: 'khong-duoc-moi', email: typeof than.email === 'string' ? than.email : null })
          return
        }
        if (!res.ok) {
          console.error(`[public] GET ${duong} → HTTP ${res.status}`)
          setState({ kind: 'error' })
          return
        }
        const body = (await res.json()) as DocBody
        const doc = new Y.Doc()
        // applyUpdate ném khi bytes không phải update Yjs hợp lệ — bắt tại đây
        // để ra màn lỗi thay vì trắng trang.
        Y.applyUpdate(doc, Uint8Array.from(atob(body.dataBase64), (ch) => ch.charCodeAt(0)))
        if (cancelled) {
          doc.destroy()
          return
        }
        document.title = body.title === '' ? t('congKhai.trangKhongTen') : body.title
        // KHÔNG bỏ `?? {}` và `?? []` (dòng dưới): backend chưa restart sau
        // deploy trả response cũ không có hai field đó — lý do đầy đủ ở
        // docstring `DocBody`.
        //
        // Bỏ fallback thì lỗi KHÔNG nổ ở đây, và đó mới là phần nguy hiểm:
        // `Object.entries(links)` nằm trong thân `getPages`, một callback LƯỜI mà
        // `setPageLinkContext` chỉ cất đi. Nó chỉ chạy khi `PageLinkSpec` render
        // một `@trang` thật — tức trang không có mention nào vẫn hiện ra bình
        // thường, còn trang có mention thì ném `TypeError` từ trong lượt render
        // của editor và hạ cả cây React. Một lỗi chỉ bung trên MỘT SỐ trang là
        // thứ khó lần ra nhất, nên hai ca khoá nó phải gọi thẳng `getPages()`.
        setLinks(body.links ?? {})
        setState({
          kind: 'ready',
          title: body.title,
          icon: body.icon,
          doc,
          pageId: body.pageId,
          rootPageId: body.rootPageId,
          rootTitle: body.rootTitle,
          children: body.children ?? [],
          // So SÁNH chứ không `??`: `layout` khai tuỳ chọn nên `undefined`
          // (backend cũ) rơi đúng vào nhánh `'note'`, và mọi giá trị lạ khác
          // cũng vậy — không dựa vào đúng một lớp kiểm ở server.
          layout: body.layout === 'doc' ? 'doc' : 'note',
          // Kiểm lần hai ở client: server đã lọc, nhưng giá trị này đi thẳng
          // vào thuộc tính style nên không dựa vào đúng một lớp kiểm.
          accent:
            typeof body.accent === 'string' && laMauHopLe(body.accent) ? body.accent : ACCENT_MAC_DINH,
          // Parse NGAY Ở ĐÂY, không parse trong thân render: render chạy lại
          // mỗi lần cuộn, và `parseCauHinhCot` trả object MỚI mỗi lượt — effect
          // của Editor có deps `[cauHinhCot, editor]` so bằng identity, nên sẽ
          // dispatch một transaction làm mới vô ích ở mỗi khung hình. `body`
          // thiếu field (backend cũ) rơi vào `typeof !== 'string'` bên trong
          // `parseCauHinhCot`, trả cấu hình rỗng — không ném.
          cauHinhCot: parseCauHinhCot(body.cauHinhCot),
          // Server phán, client không tự suy: field vắng mặt (backend cũ)
          // rơi về `false`, cùng nhánh an toàn như mọi field tuỳ chọn khác.
          laChu: body.laChu === true,
          // 'Authorization' in header — không đọc localStorage lần hai, xem
          // chỗ khai `header` ở trên.
          coKhoa: 'Authorization' in header,
          // Vắng mặt hoặc khác 'form' (backend cũ, hoặc chủ trang chọn 'trang')
          // đều rơi về `null` — cùng một nhánh an toàn như các field tuỳ chọn
          // khác ở trên.
          form: body.cheDo === 'form'
            ? {
                yeuCauDanhTinh: body.yeuCauDanhTinh === true,
                dongNhan: body.dongNhan === true,
                daNop: body.daNop === true,
                nguoiNop: body.nguoiNop != null && typeof body.nguoiNop.email === 'string' ? { email: body.nguoiNop.email } : null,
              }
            : null,
        })
      } catch (error) {
        console.error('[public] Could not load the public page.', error)
        if (!cancelled) setState({ kind: 'error' })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [slug, pageId])

  if (state.kind === 'loading') {
    // Bọc trong .public-layout với đúng data-width: người xem đã chọn full
    // width từ lần trước (đọc lại qua readPublicFullWidth ở trên) mà skeleton
    // vẫn kẹt ở cột 900px thì khi nội dung tới sẽ nhảy giật sang full width —
    // một nhịp nhấp nháy không đáng có. .public-page bên trong vẫn giữ vì đó
    // mới là chỗ cấp max-width + căn giữa + padding; trả skeleton trần ra thì
    // các thanh 96% viewport dán sát mép màn hình.
    return (
      <div className="public-layout" data-width={fullWidth ? 'full' : 'normal'}>
        <div className="public-page">
          <EditorSkeleton />
        </div>
      </div>
    )
  }
  if (state.kind === 'not-found') {
    return <KhongTimThayTrang />
  }
  if (state.kind === 'chua-dong-bo') {
    return (
      <div data-testid="public-chua-dong-bo" className="public-message">
        <h1>{t('congKhai.chuaDongBo.tieuDe')}</h1>
        {/* KHÔNG dùng chữ "thu hồi" ở đây: quyền vẫn còn, chỉ là máy chủ chưa
            có nội dung. Câu thứ hai nói rõ ai làm được gì — người xem không
            làm gì được, chủ trang thì chỉ cần mở trang đó lên một lần. */}
        <p>{t('congKhai.chuaDongBo.chuTrang')}</p>
        <p>{t('congKhai.chuaDongBo.thuLai')}</p>
      </div>
    )
  }
  if (state.kind === 'error') {
    return (
      <div data-testid="public-error" className="public-message">
        <h1>{t('congKhai.loi.tieuDe')}</h1>
        {/* Trung tính: nhánh này gom cả lỗi máy chủ, mất mạng lẫn nội dung
            hỏng — khẳng định "nội dung bị lỗi" là đoán sai trong hai ca đầu. */}
        <p>{t('congKhai.loi.moTa')}</p>
      </div>
    )
  }
  if (state.kind === 'can-dang-nhap' || state.kind === 'khoa-hong' || state.kind === 'khong-duoc-moi') {
    return (
      <LazyChunkBoundary label={t('congKhai.nhanKhoi.manDangNhap')} testid="public-dang-nhap-failed">
        <Suspense fallback={<div className="public-message"><EditorSkeleton /></div>}>
          <ManChiaSeRieng kind={state.kind} email={state.kind === 'khong-duoc-moi' ? state.email : null} />
        </Suspense>
      </LazyChunkBoundary>
    )
  }

  // Tách riêng để dùng được ở CẢ hai nhánh bên dưới: trang thường render thẳng
  // biến này, còn trang form dùng nó vừa làm con của FormDien vừa làm fallback
  // của Suspense bọc FormDien — chunk FormDien tải xong bao lâu thì khách vẫn
  // đọc được nội dung trong lúc chờ. Hệ quả chấp nhận: chunk Editor
  // về TRƯỚC FormDien thì Editor mount ở fallback rồi mount lại bên trong
  // FormDien — hai lượt LIÊN TIẾP, không bao giờ song song. Đừng "tối ưu" thành
  // hai Editor cùng sống: ba cầu nối cấp module của editor (`laBanXem`)
  // giả định mỗi lúc chỉ một `<Editor>`.
  const editorEl = (
    <LazyChunkBoundary label={t('congKhai.nhanKhoi.noiDungTrang')} testid="public-editor-failed">
      <Suspense fallback={<EditorSkeleton />}>
        <Editor
          fragment={state.doc.getXmlFragment('document-store')}
          provider={null}
          editable={false}
          userName=""
          userColor=""
          cauHinhCot={state.cauHinhCot}
        />
      </Suspense>
    </LazyChunkBoundary>
  )

  return (
    <ThemeProvider>
      <div
        className="public-layout"
        data-testid="public-layout"
        data-width={fullWidth ? 'full' : 'normal'}
        data-layout={state.layout}
        // Chỉ đặt biến khi ở kiểu tài liệu: trang ghi chú không được mang theo
        // một biến CSS thừa mà không rule nào đọc.
        style={state.layout === 'doc' ? ({ '--doc-accent': state.accent } as CSSProperties) : undefined}
      >
        <main className="public-page">
          {state.pageId !== state.rootPageId && (
            // Người xem tới thẳng trang con qua một mention thì đây là đường
            // duy nhất để họ biết trang này thuộc về đâu và đi tiếp.
            <nav className="public-breadcrumb" aria-label={t('congKhai.duongDan')}>
              <a
                className="public-breadcrumb-link"
                data-testid="public-breadcrumb-root"
                href={`/p/${encodeURIComponent(slug)}`}
              >
                {state.rootTitle === '' ? t('congKhai.trangKhongTen') : state.rootTitle}
              </a>
              <span className="public-breadcrumb-sep" aria-hidden="true">/</span>
            </nav>
          )}
          <div className="page-header">
            {state.icon !== null && <span className="page-icon">{state.icon}</span>}
            <h1 data-testid="public-title" className="public-title">
              {state.title === '' ? t('congKhai.trangKhongTen') : state.title}
            </h1>
            <button
              type="button"
              className="public-width-toggle"
              data-testid="public-width-toggle"
              aria-pressed={fullWidth}
              // title + aria-label thay cho components/Tip.tsx: Tip import
              // @radix-ui/react-tooltip, kéo cả Radix vào bundle trang công khai.
              aria-label={fullWidth ? t('congKhai.rongCot.thuHep') : t('congKhai.rongCot.moRong')}
              title={fullWidth ? t('congKhai.rongCot.thuHep') : t('congKhai.rongCot.moRong')}
              onClick={() => {
                setFullWidth((prev) => {
                  writePublicFullWidth(!prev)
                  return !prev
                })
              }}
            >
              {/* Icon vẽ hoàn toàn bằng CSS mask trên `::before`, chọn hình
                  theo `aria-pressed` ngay bên trên — xem `.public-width-toggle`
                  trong App.css. Nút cố ý KHÔNG có con nào: entry công khai bị
                  khoá ở 2300 B gzip, và cùng một icon viết bằng JSX (kể cả bản
                  đã rút còn một `path`) vẫn đội entry lên 2333 B. CSS không
                  tính vào trần đó, nên đây là chỗ duy nhất đặt nó mà không
                  phải nới trần hay bỏ việc đổi hình theo trạng thái. */}
            </button>
            {state.coKhoa && !state.laChu && (
              // <a> thật (không handler): điều hướng sang app, app tự sao chép
              // (SaoChepTrang.tsx) — bundle này không được ghi IndexedDB. `trang`
              // chỉ kèm khi xem trang con: route 2 segment 404 với form.
              <a
                className="public-sao-chep"
                data-testid="public-sao-chep"
                title={t('congKhai.saoChep.tieuDe')}
                href={`/?saoChep=${encodeURIComponent(slug)}${state.pageId === state.rootPageId ? '' : `&trang=${encodeURIComponent(state.pageId)}`}`}
              >
                {t('congKhai.saoChep.nut')}
              </a>
            )}
          </div>
          {/* Div này phải nằm NGOÀI <Suspense> và render ngay ở lượt đầu:
              `useHeadings` gắn MutationObserver trong effect chạy một lần theo
              identity của ref, nên `contentRef.current` phải tồn tại lúc ấy.
              Đẩy nó vào trong Suspense (hoặc render có điều kiện muộn hơn) là
              mục lục rỗng vĩnh viễn mà không lỗi nào báo. */}
          <div ref={contentRef}>
            {/* Cùng lý do với boundary của mục lục bên dưới, nhưng nặng hơn:
                Editor LÀ nội dung bài. Chunk này hỏng mà không ai bắt thì khách
                vãng lai mất trắng cả trang thay vì đọc được tiêu đề và biết
                đường bấm tải lại. */}
            {state.form === null ? editorEl : (
              // FormDien là chunk riêng (xem khai `lazy` ở đầu file) — chỉ tải
              // khi chủ trang thật sự bật chế độ form, khách đọc trang thường
              // không trả thêm byte nào cho nó.
              <LazyChunkBoundary label={t('congKhai.nhanKhoi.bieuMau')} testid="public-form-failed">
                <Suspense fallback={editorEl}>
                  <FormDien slug={slug} {...state.form}>
                    {editorEl}
                  </FormDien>
                </Suspense>
              </LazyChunkBoundary>
            )}
          </div>
          {state.children.length > 0 && !state.children.every((con) => con.id in links) && (
            // Không có khối này thì trang con chỉ tới được qua mention — một cây
            // không mention nhau sẽ "công khai" trên giấy tờ mà không ai duyệt được.
            //
            // Ẩn khi chủ trang đã tự tay `@`-nhắc ĐỦ mọi trang con ngay trong nội
            // dung: lúc đó khối chỉ là bản sao thứ hai của cùng danh sách, đặt
            // ngay dưới bản đầu. Điều kiện là "đủ", không phải "có": thiếu một
            // con là khối phải còn, và còn ĐẦY ĐỦ — tỉa bớt những con đã nhắc sẽ
            // biến danh sách điều hướng thành một tập con khó hiểu, phụ thuộc
            // vào chỗ chủ trang tình cờ gõ mention.
            //
            // `links` là mention của CHÍNH trang đang xem (server tính từ nội
            // dung của nó), nên mention trỏ trang ngoài cây con không tính nhầm.
            <nav className="public-children" data-testid="public-children" aria-label={t('congKhai.trangCon')}>
              <h2 className="public-children-title">{t('congKhai.trangCon')}</h2>
              <ul className="public-children-list">
                {state.children.map((con) => (
                  <li key={con.id}>
                    <a
                      className="public-child-link"
                      data-testid={`public-child-${con.id}`}
                      href={`/p/${encodeURIComponent(slug)}/${encodeURIComponent(con.id)}`}
                    >
                      {con.icon !== null && <span className="page-icon">{con.icon}</span>}
                      {con.title === '' ? t('congKhai.trangKhongTen') : con.title}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </main>
        {/* `Suspense` chỉ CHỜ chunk, nó KHÔNG bắt lỗi: `import()` reject —
            chủ trang deploy bản mới trong lúc khách đang mở tab, hoặc mạng di
            động chập chờn — thì lỗi trôi lên tận gốc và React hạ toàn bộ cây.
            Entry công khai không có ErrorBoundary gốc nào (xem main-public.tsx),
            nên khách vãng lai sẽ thấy trang TRẮNG, mất cả bài đọc chỉ vì mục
            lục không tải được. Boundary giữ hỏng hóc lại trong phạm vi mục lục.
            fallback null: mục lục vắng mặt trong nháy mắt đầu không đáng để
            chiếm chỗ bằng một khối skeleton nhấp nháy ở lề.

            KHÔNG dựng trên trang form: FAB nổi của mục lục đè
            lên thẻ lựa chọn đầu tiên ở mobile, và form vốn ngắn nên rail lẫn
            FAB không đóng góp gì — bỏ hẳn thay vì chỉ ẩn bằng CSS để khách
            đọc form không trả thêm byte nào cho chunk này. */}
        {state.form === null && (
          <LazyChunkBoundary label={t('congKhai.nhanKhoi.mucLuc')} testid="public-toc-failed">
            <Suspense fallback={null}>
              <PublicToc contentRef={contentRef} />
            </Suspense>
          </LazyChunkBoundary>
        )}
      </div>
    </ThemeProvider>
  )
}
