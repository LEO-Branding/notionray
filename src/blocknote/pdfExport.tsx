import { PDFExporter, pdfDefaultSchemaMappings } from '@blocknote/xl-pdf-exporter';
import { pdf, Text, View } from '@react-pdf/renderer';
import { parseHero } from './blocks/doc/docHeroModel';
import { docNguonYoutube } from './blocks/youtube/youtubeModel';
import { docPrompt } from './blocks/prompt/promptModel';
import { docLuoi } from './blocks/prompt/luoiModel';
import { hienThiCauHoi } from './blocks/form/answerText';
import { chuCauTraLoiUi, chuTongHopFormUi } from './blocks/form/chuForm';
import { parseQuestion } from './blocks/form/formModel';
import { PLAIN_SUMMARY_SYMBOLS } from './blocks/form/formSummaryText';
import { resolveFormulasInBlocks } from './formulaResolveBlocks';
import { resolveSummariesInBlocks } from './formSummaryResolveBlocks';
import { getPageLinkContext } from './pageLinkBridge';
import { t } from '../i18n/dich';
import { urlTep } from '../lib/gocServer';
import { MONO_FONT_FAMILY, registerMonoFont, resetEmbeddedFontCache } from './pdfFonts';
import { schema } from './schema';
import type { Block } from './schema';

// Xuất PDF một trang — chiều thứ ba sau markdownExport (F018) và JSON.
//
// Import TĨNH xl-pdf-exporter + react-pdf ở đây là AN TOÀN VÀ CỐ Ý: module này
// chỉ với tới được qua `await import()` từ useXuatTrang (menu ⋯ topbar), nên toàn bộ
// react-pdf (~nửa MB gzip; ~1,4MB raw) nằm gọn trong chunk riêng, không đụng
// trần `bundleEntrySize.test.ts`.
//
// Font: exporter TỰ BUNDLE Inter 18pt (regular/italic/bold/bold-italic) và tự
// Font.register khi toReactPDFDocument chạy lần đầu — ĐÃ KIỂM bằng fontkit trên
// đúng TTF bundle: Inter có đủ glyph tiếng Việt (ệ ư ờ ắ ễ đ Ơ đều true), nên
// phần văn bản thường KHÔNG cần ta đăng ký gì. Riêng font code mặc định
// (GeistMono) thiếu glyph tiếng Việt nên bị thay bằng JetBrains Mono tự nhúng —
// toàn bộ lý do và cách đo nằm trong `pdfFonts.ts`.

/**
 * Tiêu đề hiển thị cho inline pageLink trong PDF. PDF là artifact rời không mở
 * lại được app (app cũng không có router/URL cho từng trang) nên xuất TEXT
 * tiêu đề, không phải link. Cùng nguồn dữ liệu với `PageLinkInline` đang render
 * trên màn hình (pageLinkBridge) — kể cả fallback: title rỗng → "Trang không
 * tên" (khớp Editor.tsx), id không còn → "Trang đã xoá".
 */
export function pageLinkTitle(pageId: string): string {
  const info = getPageLinkContext()
    ?.getPages()
    .find((p) => p.id === pageId);
  if (info === undefined) return t('editor.pageLink.daXoa');
  return info.title === '' ? t('editor.pageLink.khongTen') : info.title;
}

// Mỗi khoảng trắng đầu dòng đáng bao nhiêu điểm lề trái. Lấy nguyên công thức
// của mapping codeBlock mặc định (`9.5 * PIXELS_PER_POINT`, PIXELS_PER_POINT =
// 0.75) để thụt lề in ra khớp bản upstream. Phải quy ra `marginLeft` chứ không
// giữ nguyên khoảng trắng: react-pdf gộp/bỏ whitespace đầu dòng nên code thụt
// lề sẽ dồn hết về mép trái.
const LE_MOI_KHOANG_TRANG = 9.5 * 0.75;

/**
 * Đệm trên của khung code, đặt thành một View con CAO 18 thay vì `paddingTop`
 * của chính khung. Nghe vô lý nhưng đây là chỗ sửa một lỗi mất chữ thật.
 *
 * `splitNodes` trong `@react-pdf/layout` khi cắt một node qua ranh giới trang:
 * con nào có `top >= chiều cao còn lại` thì bị đẩy sang trang sau. Với
 * `paddingTop: 18`, dòng đầu tiên bắt đầu ở top 18 — nên khi trang chỉ còn dưới
 * 18 điểm, TOÀN BỘ dòng đều bị đẩy đi, khung code thành rỗng, và react-pdf rơi
 * vào nhánh:
 *
 *     if (child.children.length > 0 && currentChild.children.length === 0) {
 *       if (currentChildren.length === 0) { currentChildren.push(child, ...) }
 *
 * Comment của thư viện nói "nếu trang hiện tại rỗng thì cứ để parent ở lại",
 * nhưng `currentChildren` là danh sách ANH EM cùng cấp, không phải trang. Mà
 * exporter BlockNote bọc MỖI block trong một View riêng (`transformBlocks`), nên
 * khung code luôn là con duy nhất → điều kiện luôn đúng → cả khối bị ép ở lại
 * trang hiện tại, bên trong một parent vừa bị gán `style.height` = phần trống
 * còn lại (~15 điểm). Yoga nén khung xuống: mọi dòng dồn về cùng một toạ độ,
 * vẽ đè lên nhau và tràn xuống dưới lề, không dòng nào sang trang sau.
 *
 * Cho đệm thành con ĐẦU TIÊN thì con đó có `top: 0` nên luôn "vừa" → khung code
 * không bao giờ rỗng → react-pdf đi đúng đường cắt bình thường. Hình thức in ra
 * không đổi. ĐÃ ĐO trên 8 vị trí ngắt trang khác nhau: cách đặt khác hỏng 4/8, cách
 * này sạch 8/8 (test hồi quy đo thẳng toạ độ text trong file PDF).
 */
const DEM_TREN = { height: 18 } as const;

/**
 * Khối code dùng chung cho CẢ codeBlock thật lẫn mermaid/chart: khung viền,
 * font mono đủ dấu tiếng Việt, mỗi dòng một `<Text>`.
 *
 * PHỎNG THEO mapping codeBlock mặc định của exporter nhưng CỐ Ý không delegate
 * sang nó — nó hỏng ở hai điểm mà không option nào chỉnh được:
 *
 * 1. `fontFamily: "GeistMono"` hardcode, mà font đó thiếu glyph tiếng Việt (đo
 *    đạc đầy đủ trong `pdfFonts.ts` và `pdfFonts.test.ts`). Ở đây trỏ
 *    `MONO_FONT_FAMILY` — JetBrains Mono tự nhúng, đủ dấu VÀ vẫn monospace.
 *    Trước bản vá này mermaid/chart phải né sang Inter để giữ dấu, chấp nhận
 *    mất monospace; không phải đánh đổi nên cả ba loại khối dùng chung
 *    đúng một hàm.
 *
 * 2. `wrap={false}` đặt trên View bao CẢ khối: khối cao hơn một trang bị vẽ
 *    TRÀN RA NGOÀI mép giấy thay vì sang trang. ĐÃ ĐO cả hai phía — mermaid 300
 *    dòng và codeBlock 300 dòng đều đứng yên ở đúng 2 trang, mất sạch phần
 *    đuôi, không báo gì. Ở đây `wrap={false}` đặt trên TỪNG dòng Text: giữ mỗi
 *    dòng nguyên vẹn, còn khối thì được phép ngắt trang.
 *
 * Đệm trên nằm ở một View con chứ không phải `paddingTop` của khung — lý do đầy
 * đủ ở `DEM_TREN`.
 */
export function codeFenceElement(source: string): React.ReactElement {
  const lines = source.split('\n');
  return (
    <View
      style={{
        // KHÔNG gộp thành `padding: 18`: `paddingTop` chính là thứ kích hoạt lỗi
        // nén chồng chữ — xem `DEM_TREN`.
        paddingHorizontal: 18,
        paddingBottom: 18,
        border: '1px solid #000000',
        lineHeight: 1.25,
        fontSize: 12,
        fontFamily: MONO_FONT_FAMILY,
      }}
    >
      <View style={DEM_TREN} />
      {lines.map((line, i) => {
        const indent = line.match(/^\s*/)?.[0].length ?? 0;
        return (
          // Dòng rỗng phải thành NBSP (\u00A0) — <Text></Text> rỗng bị
          // react-pdf ép cao 0, cùng mẹo với mapping codeBlock mặc định.
          <Text key={i} wrap={false} style={{ marginLeft: indent * LE_MOI_KHOANG_TRANG }}>
            {line.trimStart() || '\u00A0'}
          </Text>
        );
      })}
    </View>
  );
}

/**
 * Khối codeBlock. Tách khỏi `codeFenceElement` đúng một việc: rút text thô ra
 * khỏi inline content.
 *
 * KHÁC upstream một điểm có chủ đích: mapping mặc định THROW ("expected plain
 * block content to be a single text item") khi content có nhiều hơn một mảnh
 * text. Trong app này nội dung sống trong CRDT — hai peer gõ xen kẽ vào cùng
 * một code block là đủ để tài liệu giữ nhiều text node liền nhau, và một throw
 * ở đây giết CẢ lần xuất PDF chứ không riêng khối đó. Nối lại là hành vi duy
 * nhất không mất dữ liệu.
 */
export function codeBlockElement(block: { content?: unknown }): React.ReactElement {
  const parts = Array.isArray(block.content) ? block.content : [];
  const text = parts
    .map((part: unknown) =>
      typeof part === 'object' && part !== null && 'text' in part ? String(part.text) : '',
    )
    .join('');
  return codeFenceElement(text);
}

/**
 * Style cho đoạn inline được đánh dấu `code`. Ghi đè mapping mặc định vì nó trả
 * `fontFamily: "GeistMono"` — cùng font thiếu dấu, và cũng là chỗ từng làm sập
 * cả lần xuất PDF khi đi kèm chữ nghiêng (xem `registerMonoFont`).
 */
export function monoCodeStyle(val: boolean | undefined): { fontFamily?: string } {
  return val ? { fontFamily: MONO_FONT_FAMILY } : {};
}

/**
 * Resolve URL tài sản (ảnh) cho exporter. GHI ĐÈ mặc định của thư viện (vốn
 * đẩy MỌI url qua corsproxy.api.blocknotejs.org):
 * - URL nội bộ `/api/files/<id>` là capability URL — gửi cho proxy bên thứ ba
 *   là tự rò link file riêng tư, và ở dev (localhost) proxy còn không với tới
 *   được. Same-origin thì fetch thẳng.
 * - `//host/...` (protocol-relative) KHÔNG phải nội bộ dù startsWith('/') —
 *   fetch thẳng sẽ chết vì CORS và kéo sập cả lần xuất PDF, nên đi proxy như
 *   URL ngoài.
 * Export để test được — exporter singleton không lộ options ra ngoài.
 */
export async function resolvePdfAssetUrl(url: string): Promise<string> {
  if (url.startsWith('/') && !url.startsWith('//')) {
    return new URL(urlTep(url), window.location.origin).href;
  }
  return 'https://corsproxy.api.blocknotejs.org/corsproxy/?url=' + encodeURIComponent(url);
}

/**
 * Chỗ giữ chỗ cho block chưa có cách vẽ riêng trong PDF.
 *
 * Nói rõ tên khối và chỉ chỗ xem bản đầy đủ, thay vì để trang PDF có một khoảng
 * trắng không giải thích được — người nhận báo giá cần biết mình đang thiếu gì.
 */
function unsupportedBlockElement(ten: string) {
  return <Text>{t('editor.pdf.chuaVe', { ten })}</Text>;
}

/**
 * Màu viền trái của callout trong PDF, theo sắc thái.
 *
 * Giá trị CỐ ĐỊNH bản sáng, không đọc token CSS: PDF là artifact rời, nó không
 * có `:root` nào để thừa kế và không có khái niệm theme của người xem. Ba màu
 * chép từ `:root` sáng của `src/index.css` (`--accent`, `--status-ok`,
 * `--status-warn`). Trôi lệch ở đây chỉ là lệch tông giữa bản web và bản PDF,
 * không phải lỗi chức năng, nên cố ý KHÔNG dựng gate riêng cho nó.
 */
const MAU_CALLOUT_PDF: Record<string, string> = {
  info: '#8a6d00',
  ok: '#1a7f37',
  warn: '#b54708',
};

let exporterSingleton: PDFExporter<
  (typeof schema)['blockSchema'],
  (typeof schema)['styleSchema'],
  (typeof schema)['inlineContentSchema']
> | null = null;

function getExporter() {
  if (exporterSingleton === null) {
    exporterSingleton = new PDFExporter(
      schema,
      {
        blockMapping: {
          ...pdfDefaultSchemaMappings.blockMapping,
          // Ghi đè codeBlock: mapping mặc định dùng font thiếu dấu tiếng Việt VÀ
          // cắt im lặng khối dài hơn một trang — xem `codeFenceElement`.
          codeBlock: codeBlockElement,
          // Đã chốt với user: mermaid/chart xuất dạng code text, không render hình.
          mermaid: (block) => codeFenceElement(block.props.source),
          chart: (block) => codeFenceElement(block.props.source),
          // `youtube` prints the source URL (not the raw JSON `source` prop) — a
          // report reader cares about the link, not the `{url, videoId}` shape.
          youtube: (block) => codeFenceElement(docNguonYoutube(block.props.source)?.url ?? block.props.source),
          // `dubtrack` has no readable PDF representation (audio manifest) — same
          // placeholder pattern as quoteTable/progressTable above.
          dubtrack: () => unsupportedBlockElement(t('editor.pdf.longTieng')),
          // `prompt` prints title + prompt text; the buttons have no PDF meaning and the
          // thumbnail is a same-origin capability URL the PDF renderer cannot fetch.
          prompt: (block) => {
            const m = docPrompt(block.props.source);
            return (
              <View style={{ marginBottom: 8 }}>
                {m.tieuDe ? <Text style={{ fontWeight: 700 }}>{m.tieuDe}</Text> : null}
                <Text>{m.prompt}</Text>
              </View>
            );
          },
          // `promptluoi` chỉ là bố cục cho các thẻ đứng cạnh nó: mỗi thẻ đã tự in
          // qua mapping `prompt` ở trên, nên khối lưới chỉ in TIÊU ĐỀ kho — in lại
          // nội dung thẻ ở đây là nhân đôi cả kho trong PDF.
          promptluoi: (block) => (
            <Text style={{ fontWeight: 700 }}>{docLuoi(block.props.source).model.tieuDe || t('editor.prompt.luoi.tieuDeMacDinh')}</Text>
          ),
          // Bốn block template tài liệu: `blockMapping` được tra bằng bracket,
          // không có wildcard — thiếu một key là TypeError và MẤT CẢ lượt xuất
          // PDF, kể cả phần nội dung hợp lệ khác trong trang.
          //
          // Hai block form: dữ liệu đã phẳng sau đợt "trường nhập đa dụng" nên
          // in ra chữ thật được. Hai bảng bên dưới thì không — dữ liệu của
          // chúng là JSON hình cây.
          formQuestion: (block) => {
            const { cauHoi, dapAn } = hienThiCauHoi(parseQuestion(block.props.data), chuCauTraLoiUi());
            return (
              <View>
                <Text style={{ fontWeight: 700 }}>{cauHoi}</Text>
                <Text>{dapAn}</Text>
              </View>
            );
          },
          formSummary: (block) => {
            const frozen = (block.props as Record<string, unknown>).frozen;
            if (typeof frozen !== 'string' || frozen === '') {
              return unsupportedBlockElement(t('editor.pdf.tongHop'));
            }
            return (
              <View>
                {frozen.split('\n').map((dong, i) => (
                  <Text key={i}>{dong}</Text>
                ))}
              </View>
            );
          },
          quoteTable: () => unsupportedBlockElement(t('editor.pdf.baoGia')),
          progressTable: () => unsupportedBlockElement(t('editor.pdf.tienDo')),
          // Block trình bày tài liệu. KHÁC bốn block ngay trên: chúng CÓ nội
          // dung chữ thật để in ra, nên không dùng chỗ giữ chỗ.
          //
          // `callout` theo đúng khuôn mapping `quote` mặc định của exporter
          // (viền trái + thụt lề `9.5 * PIXELS_PER_POINT`), chỉ đổi màu theo sắc
          // thái. Viền viết LONGHAND: upstream dùng `borderLeft: '#7D797A'`
          // (shorthand không có width) và react-pdf vẽ ra một viền không thấy —
          // ở đây khai đủ width/style/color để nó thật sự hiện.
          callout: (block, exporter) => (
            <Text
              style={{
                borderLeftWidth: 3,
                borderLeftStyle: 'solid',
                borderLeftColor: MAU_CALLOUT_PDF[block.props.tone] ?? MAU_CALLOUT_PDF.info,
                paddingLeft: 9.5 * 0.75,
              }}
            >
              {exporter.transformInlineContent(block.content)}
            </Text>
          ),
          docHero: (block) => {
            const model = parseHero(block.props.data);
            const dong = [model.description, model.badges.join(' · ')].filter((s) => s !== '');
            // Hero rỗng vẫn phải trả MỘT phần tử: `blockMapping` không có nhánh
            // "bỏ qua block này", nên trả `null` là để react-pdf tự xoay xở với
            // một thứ nó không hứa sẽ chịu được.
            return (
              <View>
                {dong.map((s, i) => (
                  <Text key={i}>{s}</Text>
                ))}
              </View>
            );
          },
          docTag: (block) => (
            <Text style={{ fontWeight: 700 }}>
              {typeof block.props.text === 'string' ? block.props.text : ''}
            </Text>
          ),
        },
        inlineContentMapping: {
          ...pdfDefaultSchemaMappings.inlineContentMapping,
          pageLink: (inline) => <Text>{pageLinkTitle(inline.props.pageId)}</Text>,
        },
        styleMapping: {
          ...pdfDefaultSchemaMappings.styleMapping,
          // Cùng lý do font với codeBlock, cộng thêm: đây là chỗ `code` gặp
          // `italic` và làm sập cả lần xuất PDF (xem `registerMonoFont`).
          code: monoCodeStyle,
        },
      },
      {
        // WHY ghi đè: xem docstring resolvePdfAssetUrl.
        resolveFileUrl: resolvePdfAssetUrl,
      },
    );
  }
  return exporterSingleton;
}

/**
 * Serialize danh sách block thành PDF Blob. Nhận `blocks` chứ không nhận
 * editor — cùng lý do với `exportBlocksToMarkdown`: nguồn dữ liệu thật là
 * CRDT fragment (`fragmentToBlocks`), không phải editor đang mount.
 *
 * Lưu ý môi trường: cần fetch/Blob (trình duyệt hoặc jsdom+node). Emoji trong
 * văn bản render qua ảnh Twemoji từ CDN jsDelivr (mặc định của exporter) —
 * export lúc offline thì emoji có thể thiếu, phần chữ không ảnh hưởng.
 */
export async function exportBlocksToPdfBlob(blocks: Block[]): Promise<Blob> {
  // PHẢI đứng trước `pdf(doc)`: react-pdf tra font trong store toàn cục lúc
  // layout, và font mono của ta không do exporter đăng ký hộ như Inter/GeistMono.
  registerMonoFont();
  // Loses copy/search text of a glyph otherwise — see `resetEmbeddedFontCache`.
  resetEmbeddedFontCache();
  const exporter = getExporter();
  // Cùng lý do với markdown: PDF gửi cho khách phải là con số. Khối Tổng hợp
  // (formSummary) cũng phải đóng băng nội dung TRƯỚC khi vào exporter — cùng
  // khuôn với công thức, xem `resolveSummariesInBlocks`. Truyền
  // `PLAIN_SUMMARY_SYMBOLS`: PDF không có bộ diễn dịch Markdown, để mặc định
  // (markdown) là lộ nguyên ký hiệu `## `/`**`/`- `/`> ` ra file người dùng
  // nhận.
  const doc = await exporter.toReactPDFDocument(
    resolveSummariesInBlocks(
      resolveFormulasInBlocks(blocks),
      PLAIN_SUMMARY_SYMBOLS,
      chuTongHopFormUi(),
    ),
  );
  return await pdf(doc).toBlob();
}

