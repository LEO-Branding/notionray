import type { ReactCustomBlockRenderProps } from '@blocknote/react';
import { parseHero } from './blocks/doc/docHeroModel';
import type { CalloutConfig, DocHeroConfig, DocTagConfig } from './schema';

// ---------------------------------------------------------------------------
// `toExternalHTML` cho các block của kiểu trình bày tài liệu.
//
// Không khai hook này, `createReactBlockSpec` rơi về DÙNG LẠI `render` cho
// đường export (`blockImplementation.toExternalHTML || blockImplementation.render`
// — @blocknote/react/src/schema/ReactBlockSpec.tsx) — tức component TƯƠNG TÁC
// bị đem convert thẳng sang markdown. Với callout, thứ lọt vào file .md sẽ là ba
// nhãn nút "Thông tin Kết quả Lưu ý" dán ngay sau nội dung thật. Bài học này đã
// trả giá một lần ở bốn block template — xem `templateBlocksExternalHTML.tsx`.
//
// KHÁC bốn block đó ở một điểm quan trọng, và đây là chỗ cố ý KHÔNG dùng
// chỗ giữ chỗ như ba block kia: các block ở file này CÓ
// dạng biểu diễn markdown giữ được nội dung. Dữ liệu của bốn block template là
// JSON hình cây (milestone chứa hạng mục, câu hỏi chứa lựa chọn) nên không chữ
// nào biểu diễn nổi — còn ở đây callout là một blockquote, mô tả hero là một
// đoạn văn, nhãn tag là đúng một chuỗi. Thay chúng bằng chỗ giữ chỗ là vứt đi
// nội dung xuất được, đúng thứ mà chỗ giữ chỗ sinh ra để tránh.
//
// Sắc thái callout KHÔNG xuất được và đó là mất mát CHẤP NHẬN: markdown không có
// khái niệm callout màu, và bịa ra một tiền tố dạng `> **[Lưu ý]**` là nhét chữ
// vào miệng tài liệu người dùng.
// ---------------------------------------------------------------------------

/**
 * `toExternalHTML` của block `callout`.
 *
 * `<blockquote>` mang `contentRef` để BlockNote đổ inline content thật vào —
 * `htmlToMarkdown` xử lý case `'blockquote'` bằng `serializeBlockquote`
 * (@blocknote/core/src/api/exporters/markdown/htmlToMarkdown.ts), cho ra `> …`.
 */
export function CalloutExternalHTML(
  props: ReactCustomBlockRenderProps<CalloutConfig> & { context: { nestingLevel: number } },
) {
  return <blockquote ref={props.contentRef} />;
}

/**
 * `toExternalHTML` của block `docHero`.
 *
 * Mô tả ra một đoạn văn, badge ra một đoạn nối bằng `·`. Hai `<p>` chứ không
 * một: gộp lại thì markdown sinh ra một đoạn duy nhất và mô tả dính liền danh
 * sách nhãn.
 *
 * Hero rỗng ra `<div>` chứa hai `<p>` rỗng chứ KHÔNG trả `null`: hook này phải
 * trả một phần tử, và một đoạn trống ở đầu file markdown vô hại — trong khi trả
 * `null` là một nhánh mà pipeline export của BlockNote không hứa sẽ chịu được.
 */
export function DocHeroExternalHTML(
  props: ReactCustomBlockRenderProps<DocHeroConfig> & { context: { nestingLevel: number } },
) {
  const model = parseHero(props.block.props.data);
  return (
    <div>
      <p>{model.description}</p>
      {model.badges.length > 0 && <p>{model.badges.join(' · ')}</p>}
    </div>
  );
}

/**
 * `toExternalHTML` của block `docTag`.
 *
 * `<p><strong>` chứ KHÔNG `<h4>`: nhãn mục là một cái nhãn, không phải một cấp
 * đề mục. Cho nó thành heading là chèn nó vào mục lục của file markdown xuất ra
 * — và của mọi công cụ đọc file đó.
 */
export function DocTagExternalHTML(
  props: ReactCustomBlockRenderProps<DocTagConfig> & { context: { nestingLevel: number } },
) {
  const text = typeof props.block.props.text === 'string' ? props.block.props.text : '';
  return (
    <p>
      <strong>{text}</strong>
    </p>
  );
}
