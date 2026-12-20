import type { ReactCustomBlockRenderProps } from '@blocknote/react';
import type { ChartBlockConfig, MermaidBlockConfig } from './schema';

// ---------------------------------------------------------------------------
// Mọi trích dẫn `node_modules` trong file này đã kiểm chứng ở
// @blocknote/core 0.52.1 / @blocknote/react 0.52.1. Ưu tiên trỏ bằng TÊN SYMBOL
// (grep được, sống sót qua nâng version) thay vì số dòng.
//
// WHY file này tồn tại: BlockNote 0.52 KHÔNG có hook `toMarkdown` cho custom
// block. Đã kiểm chứng: `grep -rn "toMarkdown" node_modules/@blocknote/` không
// khớp file nào, và type `BlockImplementation`
// (node_modules/@blocknote/core/src/schema/blocks/types.ts) chỉ có
// `meta` / `render` / `toExternalHTML` / `parse` / `runsBefore` / `parseContent`.
//
// Cơ chế native DUY NHẤT để điều khiển markdown của một custom block là
// `toExternalHTML`, vì pipeline export markdown là:
//   blocks --(createExternalHTMLExporter)--> HTML --(htmlToMarkdown)--> markdown
//   (node_modules/@blocknote/core/src/api/exporters/markdown/markdownExporter.ts,
//    hàm `blocksToMarkdown`)
// và `toExternalHTML` chính là thứ được gọi để sinh HTML cho từng block
//   (node_modules/@blocknote/core/src/api/exporters/html/util/serializeBlocksExternalHTML.ts,
//    hàm `serializeBlock`).
//
// `htmlToMarkdown` là serializer DOM tự viết của BlockNote (đã bỏ
// unified/rehype-remark — xem comment đầu file
// node_modules/@blocknote/core/src/api/exporters/markdown/htmlToMarkdown.ts).
// Nó dịch `<pre>` thành code fence và lấy nhãn ngôn ngữ từ `data-language` của
// `<code>`, fallback sang class `language-*`
//   (htmlToMarkdown.ts, hàm `serializeCodeBlock` và `extractLanguageFromClass`).
// => Trả về `<pre><code data-language="mermaid">{source}</code></pre>` là cách
// "dùng bản có sẵn của thư viện" để ra đúng ```mermaid, KHÔNG phải tự chế.
//
// Hình dạng HTML ở đây cố ý sao chép y hệt `toExternalHTML` của code block mặc
// định trong BlockNote (node_modules/@blocknote/core/src/blocks/Code/block.ts)
// — vừa `class="language-X"` vừa `data-language="X"` — để markdown sinh ra không
// khác gì code block gốc.
//
// Lưu ý về wrapper: `createReactBlockSpec` bọc kết quả `toExternalHTML` trong
// `BlockContentWrapper` (div.bn-block-content)
//   (node_modules/@blocknote/react/src/schema/ReactBlockSpec.tsx),
// nhưng lớp bọc đó bị exporter gỡ bỏ, chỉ giữ lại các con của nó
//   (serializeBlocksExternalHTML.ts, nhánh gỡ wrapper trong `serializeBlock`),
// nên `<pre>` vẫn nằm đúng ở cấp block trong HTML cuối cùng.
//
// LƯU Ý cho F019 — `<pre>` KHÔNG ra "sạch": trước khi gỡ wrapper, exporter copy
// mọi thuộc tính `data*` của wrapper xuống con đầu tiên
//   (serializeBlocksExternalHTML.ts, vòng lặp copy thuộc tính `data*` sang
//    `firstChild` ngay trước nhánh gỡ wrapper),
// nên prop `source` xuất hiện LẦN THỨ HAI dưới dạng `data-source` trên `<pre>`.
// HTML thật đã dump được (thực tế nằm TRÊN MỘT DÒNG, ở đây ngắt dòng cho vừa khổ
// comment; lưu ý `>` KHÔNG được escape trong GIÁ TRỊ THUỘC TÍNH — serializer HTML chỉ
// escape `&`, U+00A0 và `"` ở đó — nên `--&gt;` chỉ xuất hiện trong text node):
//   <pre data-source="graph TD; A-->B;"><code class="language-mermaid"
//        data-language="mermaid">graph TD; A--&gt;B;</code></pre>
// Vô hại với markdown (`serializeCodeBlock` chỉ đọc `<code>`), nhưng làm payload
// khi copy HTML bị nhân đôi, và là chi tiết dễ gây bất ngờ khi F019 parse HTML.
// ---------------------------------------------------------------------------

// `data-language` là thứ QUYẾT ĐỊNH nhãn fence: `serializeCodeBlock` đọc nó TRƯỚC,
// chỉ khi thiếu mới rơi xuống `extractLanguageFromClass` parse `class="language-*"`
// (cả hai hàm ở htmlToMarkdown.ts).
// => `className` bên dưới KHÔNG phải code chết, đừng xoá: nó là fallback dự phòng và
// là quy ước highlight chuẩn của markdown/HTML, giữ cho HTML copy ra ngoài app vẫn
// đọc được ngôn ngữ. Cả hai thuộc tính đều được ghim bằng test
// ("hình dạng HTML export" trong markdownExport.test.ts).
//
// `{source}` render trần, KHÔNG `.trim()`: whitespace ở biên là nội dung thật của
// người dùng (xem 2 test biên trong markdownExport.test.ts).
export function CodeFence({ language, source }: { language: string; source: string }) {
  return (
    <pre>
      <code className={`language-${language}`} data-language={language}>
        {source}
      </code>
    </pre>
  );
}

/** `toExternalHTML` của block `mermaid` — sinh fence ```mermaid khi export markdown. */
export function MermaidExternalHTML({ block }: ReactCustomBlockRenderProps<MermaidBlockConfig>) {
  return <CodeFence language="mermaid" source={block.props.source} />;
}

/** `toExternalHTML` của block `chart` — sinh fence ```chart khi export markdown. */
export function ChartExternalHTML({ block }: ReactCustomBlockRenderProps<ChartBlockConfig>) {
  return <CodeFence language="chart" source={block.props.source} />;
}
