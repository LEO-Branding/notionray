import {
  BlockNoteSchema,
  defaultBlockSpecs,
  defaultInlineContentSpecs,
  type CodeBlockOptions,
} from '@blocknote/core';
import { createReactBlockSpec, createReactInlineContentSpec } from '@blocknote/react';
import { withMultiColumn } from '@blocknote/xl-multi-column';
import { createEnhancedCodeBlockSpec } from './codeBlockSpec';
import { SUPPORTED_CODE_LANGUAGES } from './codeLanguages';
import { reportHighlighterFailure } from './highlighterError';
import { MermaidBlockSpec } from './MermaidBlockSpec';
import { ChartBlockSpec } from './ChartBlockSpec';
import { ChartExternalHTML, MermaidExternalHTML } from './codeFenceExternalHTML';
import { YoutubeBlock } from './blocks/youtube/YoutubeBlock';
import { DubtrackBlock } from './blocks/youtube/DubtrackBlock';
import { DubtrackExternalHTML, YoutubeExternalHTML } from './blocks/youtube/youtubeExternalHTML';
import { PromptBlock } from './blocks/prompt/PromptBlock';
import { PromptExternalHTML } from './blocks/prompt/promptExternalHTML';
import { PromptLuoi } from './blocks/prompt/PromptLuoi';
import { PromptLuoiExternalHTML } from './blocks/prompt/luoiExternalHTML';
import { PageLinkExternalHTML, PageLinkInline } from './PageLinkSpec';
import { FormQuestion } from './blocks/form/FormQuestion';
import { FormSummary } from './blocks/form/FormSummary';
import { QuoteTable } from './blocks/quoteTable/QuoteTable';
import { ProgressTable } from './blocks/progressTable/ProgressTable';
import { Callout } from './blocks/doc/Callout';
import { DocHero } from './blocks/doc/DocHero';
import { DocTag } from './blocks/doc/DocTag';
import {
  FormQuestionExternalHTML,
  FormSummaryExternalHTML,
  QuoteTableExternalHTML,
  ProgressTableExternalHTML,
} from './templateBlocksExternalHTML';
import {
  CalloutExternalHTML,
  DocHeroExternalHTML,
  DocTagExternalHTML,
} from './docBlocksExternalHTML';

// File này giữ đuôi .ts (không phải .tsx) theo acceptance criteria của F002.
// Component JSX thật (MermaidBlockSpec, ChartBlockSpec) nằm ở file .tsx riêng, import vào đây.

// ---------------------------------------------------------------------------
// CHIỀU NGƯỢC của `toExternalHTML` (F018): nhận lại fence ```mermaid / ```chart
// khi HTML đi VÀO editor. Đây là thứ làm cho vế "paste/import markdown có code
// fence mermaid/chart tự động chuyển thành custom block" đúng với
// thao tác DÁN THẬT, chứ không chỉ đúng khi gọi tay `importMarkdownToBlocks`.
//
// ĐƯỜNG ĐI ĐÃ ĐO (@blocknote/core 0.52.1), không suy đoán:
//   sự kiện `paste` -> `defaultPasteHandler` (api/clipboard/fromClipboard/pasteExtension.ts)
//   -> thấy `text/plain` + `isMarkdown()` đúng -> `editor.pasteMarkdown(text)`
//   -> `markdownToHTML` -> `pasteHTML` -> `HTMLToBlocks`
//   -> hook `parse` của từng block spec được hỏi trên phần tử HTML.
// Trước khi có hàm này, đã đo: dán "```mermaid\ngraph TD;\n  A-->B;\n```" ra
// `{ type: 'codeBlock', props: { language: 'mermaid' } }`.
//
// `parse` là hook CÓ SẴN của `BlockImplementation`
// (`src/schema/blocks/types.ts`: `parse?: (el: HTMLElement) => Partial<Props> | undefined`)
// và `ReactCustomBlockImplementation` chỉ `Omit<..., 'render' | 'toExternalHTML'>`
// nên `createReactBlockSpec` nhận nguyên `parse`/`runsBefore`. Không có paste
// handler tự viết nào ở đây — đó là chủ ý.

/**
 * NGUỒN CHÂN LÝ DUY NHẤT cho tập nhãn fence được coi là custom block.
 *
 * Dùng ở HAI nơi và không được tách đôi:
 *  1. Ngay dưới đây — tham số của `parseCodeFenceAs` thu hẹp về đúng union này,
 *     nên gõ sai nhãn là lỗi BIÊN DỊCH chứ không phải một hook `parse` không bao
 *     giờ khớp.
 *  2. `markdownImport.ts` — `isCustomFenceLanguage` nhận diện nhãn ở nhánh
 *     fallback (xem ghi chú ở đó về việc nhánh ấy không còn được kích hoạt).
 *
 * VÌ SAO PHẢI CHUNG: nếu hai file mỗi bên giữ một danh sách riêng, thêm
 * custom block thứ 3 mà chỉ sửa một bên thì bên kia im lặng không làm gì — đúng
 * loại lỗi không có test nào bắt được vì cả hai bên đều "đúng" một mình.
 *
 * Ràng buộc vào schema thật (`keyof schema.blockSchema`) KHÔNG đặt được ở đây:
 * `schema` được khai báo phía dưới VÀ phụ thuộc ngược lại vào hằng này qua
 * `parseCodeFenceAs`, nên `satisfies` tại chỗ sẽ tạo vòng lặp suy luận kiểu
 * ("referenced directly or indirectly in its own initializer"). Phép kiểm đó nằm
 * ở `markdownImport.ts`, nơi `schema` đã hoàn chỉnh.
 */
export const CUSTOM_FENCE_LANGUAGES = ['mermaid', 'chart', 'youtube', 'dubtrack', 'prompt', 'promptluoi'] as const;

export type CustomFenceLanguage = (typeof CUSTOM_FENCE_LANGUAGES)[number];

/**
 * Dựng hook `parse` nhận đúng `<pre><code data-language="{language}">` (hình dạng
 * mà `toExternalHTML` của chính block này phát ra, và cũng là thứ
 * `markdownToHtml` sinh cho một code fence) và trả về `props.source`.
 *
 * Logic tách nhãn ngôn ngữ SAO CHÉP Y HỆT `createCodeBlockSpec.parse`
 * (`@blocknote/core/src/blocks/Code/block.ts`) — kể cả `includes('language-')`
 * chứ không phải `startsWith` — để hai bên không bao giờ bất đồng về "token nào
 * là ngôn ngữ" rồi cùng nhận hoặc cùng từ chối một phần tử.
 *
 * So khớp nhãn là `===`, CÓ phân biệt hoa/thường và KHÔNG tách info-string. Hệ
 * quả cố ý: ```Mermaid hay ```mermaid title="x" vẫn ở lại dạng `codeBlock`. Nới
 * lỏng là mở đường nuốt nhầm code block của người dùng.
 *
 * ĐỪNG NHẦM luật này với luật lọc của slash menu (`filterSuggestionItems` hạ về
 * chữ thường cả hai vế). Hai nơi, hai luật ngược nhau, cố ý.
 */
function parseCodeFenceAs(language: CustomFenceLanguage) {
  return (element: HTMLElement): { source: string } | undefined => {
    if (element.tagName !== 'PRE') return undefined;
    if (element.childElementCount !== 1 || element.firstElementChild?.tagName !== 'CODE') {
      return undefined;
    }

    const code = element.firstElementChild as HTMLElement;
    const found =
      code.getAttribute('data-language') ||
      code.className
        .split(' ')
        .find((name) => name.includes('language-'))
        ?.replace('language-', '');

    if (found !== language) return undefined;

    // `textContent` chứ không `innerText`: jsdom không cài đặt `innerText`, và
    // `textContent` mới là thứ giữ nguyên xuống dòng/thụt lề bên trong <code>.
    // KHÔNG `.trim()` — đối xứng với `codeBlockText` ở chiều import và với
    // `{source}` render trần ở chiều export (whitespace biên là nội dung thật).
    return { source: code.textContent ?? '' };
  };
}

// `runsBefore: ['codeBlock']` là BẮT BUỘC, không phải phòng xa: `<pre><code>` khớp
// CẢ hook `parse` của codeBlock mặc định lẫn hook ở trên. Ai chạy trước thì thắng,
// mà thứ tự đăng ký block trong `blockSpecs` KHÔNG quyết định điều đó —
// `ExtensionManager` sắp xếp theo `runsBefore` (xem test
// "orders an extension before another it declares in runsBefore" của chính thư viện).
//
// Mỗi spec nhận một MẢNG RIÊNG (viết thẳng tại chỗ) thay vì cùng trỏ vào một hằng
// dùng chung: `runsBefore?: string[]` trong `@blocknote/core` là mảng MUTABLE và
// được thư viện giữ theo THAM CHIẾU, nên một hằng dùng chung sẽ khiến mermaid và
// chart chia nhau đúng một mảng — ai sắp xếp/ghi vào đó cũng đụng cả hai. `as const`
// hay `Object.freeze` không dùng được ở đây vì cả hai cho kiểu `readonly`, không gán
// được vào `string[]`.

// Config của block "mermaid" tách riêng (với `as const`) để MermaidBlockSpec.tsx
// import type lại đúng shape literal (`readonly source: { readonly default: '' }`)
// mà `createReactBlockSpec` yêu cầu, tránh phải khai báo tay type trùng lặp/lệch.
const mermaidBlockConfig = {
  type: 'mermaid',
  propSchema: {
    source: { default: '' },
  },
  content: 'none',
} as const;

export type MermaidBlockConfig = typeof mermaidBlockConfig;

// Custom block "mermaid" — render thật qua MermaidBlockSpec (F003).
// `toExternalHTML` KHÔNG dùng lại `render`: `render` sinh UI tương tác (textarea,
// SVG mermaid đã dựng) vốn vô nghĩa khi export. Khai riêng một component sinh
// `<pre><code data-language="mermaid">` để pipeline markdown của BlockNote tự dịch
// thành fence ```mermaid — xem giải thích cơ chế trong codeFenceExternalHTML.tsx.
const mermaidBlockSpec = createReactBlockSpec(mermaidBlockConfig, {
  render: MermaidBlockSpec,
  toExternalHTML: MermaidExternalHTML,
  parse: parseCodeFenceAs('mermaid'),
  runsBefore: ['codeBlock'],
})();

// Config của block "chart" tách riêng (với `as const`) để ChartBlockSpec.tsx
// import type lại đúng shape literal, giống mermaidBlockConfig ở trên.
const chartBlockConfig = {
  type: 'chart',
  propSchema: {
    source: { default: '' },
  },
  content: 'none',
} as const;

export type ChartBlockConfig = typeof chartBlockConfig;

// Custom block "chart" — render thật qua ChartBlockSpec (F004).
// `toExternalHTML` riêng để export ra fence ```chart, cùng lý do như mermaid ở trên.
const chartBlockSpec = createReactBlockSpec(chartBlockConfig, {
  render: ChartBlockSpec,
  toExternalHTML: ChartExternalHTML,
  parse: parseCodeFenceAs('chart'),
  runsBefore: ['codeBlock'],
})();

// Config của block "youtube" tách riêng (với `as const`), cùng lý do mermaid/chart
// ở trên. `props.source` là JSON `NguonYoutube` (`{url, videoId}` — youtubeModel.ts),
// KHÔNG phải URL thô: giữ cả URL gốc lẫn videoId đã trích để render không phải
// parse lại URL mỗi lần vẽ.
const youtubeBlockConfig = {
  type: 'youtube',
  propSchema: {
    source: { default: '' },
  },
  content: 'none',
} as const;

export type YoutubeBlockConfig = typeof youtubeBlockConfig;

// Custom block "youtube". `YoutubeBlock` ở đây chỉ là vỏ mỏng tải-ngay: nó đọc
// context rồi `React.lazy` phần UI thật (`YoutubeBlockUI`) — schema này nằm trong
// bundle tải-ngay của CẢ app chính lẫn trang công khai, mà trình phát + IFrame API
// + Web Audio thì phần lớn người xem không bao giờ chạm tới.
// `toExternalHTML` xuất fence ```youtube: đây là hợp đồng để dub-worker định vị
// block trong markdown xuất qua agent API, cùng cơ chế mermaid/chart.
const youtubeBlockSpec = createReactBlockSpec(youtubeBlockConfig, {
  render: YoutubeBlock,
  toExternalHTML: YoutubeExternalHTML,
  parse: parseCodeFenceAs('youtube'),
  runsBefore: ['codeBlock'],
})();

// Config của block "dubtrack" — worker-only (không có mục slash menu, xem
// slashMenuItems.ts): dub-worker ghi fence ```dubtrack trực tiếp vào markdown của
// trang sau khi lồng tiếng xong. `props.source` là JSON `Dubtrack` (manifest file
// audio + segment — youtubeModel.ts).
const dubtrackBlockConfig = {
  type: 'dubtrack',
  propSchema: {
    source: { default: '' },
  },
  content: 'none',
} as const;

export type DubtrackBlockConfig = typeof dubtrackBlockConfig;

const dubtrackBlockSpec = createReactBlockSpec(dubtrackBlockConfig, {
  render: DubtrackBlock,
  toExternalHTML: DubtrackExternalHTML,
  parse: parseCodeFenceAs('dubtrack'),
  runsBefore: ['codeBlock'],
})();

// Block "prompt": `props.source` is the JSON of `PromptModel` (promptModel.ts).
// Fence-based like youtube so the agent API and the prompt importer script can write
// cards as markdown.
const promptBlockConfig = {
  type: 'prompt',
  propSchema: { source: { default: '' } },
  content: 'none',
} as const;

export type PromptBlockConfig = typeof promptBlockConfig;

const promptBlockSpec = createReactBlockSpec(promptBlockConfig, {
  render: PromptBlock,
  toExternalHTML: PromptExternalHTML,
  parse: parseCodeFenceAs('prompt'),
  runsBefore: ['codeBlock'],
})();

// Block "promptluoi": the tab strip + grid over the `prompt` cards of the
// page (`props.source` is the JSON of `LuoiModel`, luoiModel.ts). Lowercase
// type ON PURPOSE — the type IS the fence language (CUSTOM_FENCE_LANGUAGES is
// `satisfies readonly Block['type'][]` in storage.ts).
const promptLuoiConfig = {
  type: 'promptluoi',
  propSchema: { source: { default: '' } },
  content: 'none',
} as const;

export type PromptLuoiConfig = typeof promptLuoiConfig;

const promptLuoiSpec = createReactBlockSpec(promptLuoiConfig, {
  render: PromptLuoi,
  toExternalHTML: PromptLuoiExternalHTML,
  parse: parseCodeFenceAs('promptluoi'),
  runsBefore: ['codeBlock'],
})();

// Code block: giới hạn ngôn ngữ theo danh sách ở `codeLanguages.ts`.
// Mọi tham chiếu nội bộ dưới đây theo @blocknote/core@0.52.1; trích tên SYMBOL
// thay vì số dòng node_modules để comment không mục theo bản vá của thư viện.
//
// WHY phải tự gọi `createCodeBlockSpec`: `BlockNoteEditor.create`/`useCreateBlockNote`
// KHÔNG có option `codeBlock` nào; `defaultBlockSpecs.codeBlock` là
// `createCodeBlockSpec()` gọi rỗng. Đường duy nhất để truyền options là tạo spec
// riêng rồi ghi đè key `codeBlock`.
//
// WHY danh sách này là "giới hạn" chứ không phải "thêm vào": `CodeBlockOptions`
// khai `supportedLanguages?` là TUỲ CHỌN, nên mặc định nó là `undefined` — KHÔNG
// phải `{}`. (`{}` chỉ là fallback CỤC BỘ trong thân `getLanguageId`:
// `Object.entries(options.supportedLanguages ?? {})`.) Khác biệt này có hậu quả
// thật: `undefined` là falsy nên cổng `if (options.supportedLanguages)` ĐÓNG và
// `<select>` chọn ngôn ngữ KHÔNG hề được render — đúng cổng mà cả feature này dựa
// vào; còn `{}` thì truthy, `<select>` sẽ render nhưng RỖNG.
// Vậy nên khai danh sách ở đây vừa là bật `<select>`, vừa là trần cứng: Shiki
// chỉ được hỏi grammar theo DANH SÁCH NÀY — không thể kéo cả bảng ngôn ngữ mặc
// định (~360 grammar) của thư viện.
//
// ĐỌC TRƯỚC KHI SỬA: code block nhiều ngôn ngữ có tô màu như notion.com cần
// `createHighlighter` và các package mang grammar Shiki, nhưng không được kéo
// hàng trăm KB vào entry. Cách bảo vệ là ghim
// bằng đo đạc trên `dist/` thật — entry không được chứa grammar, mỗi grammar phải
// nằm ở chunk lazy riêng (xem `codeBlockLanguages.test.tsx`). Danh sách ngôn ngữ
// tách sang `codeLanguages.ts` vì nó đã dài ~60 mục.
//
// `aliases` chỉ ảnh hưởng input rule gõ tay ```js + space: `createCodeBlockSpec`
// khai `inputRules` với `find: /^```(.*?)\s$/` rồi giải nhãn qua `getLanguageId`.
// Import markdown (markdownImport.ts) KHÔNG đi qua đó — nó đọc thẳng
// `props.language` mà `parse()` của code block gán từ `data-language`/`language-*`
// — nên ```js import vào vẫn giữ nguyên 'js' (xem test [characterization] trong
// codeBlockLanguages.test.tsx).
//
// CỐ Ý KHÔNG đặt `defaultLanguage`: nó là nguồn của `propSchema.language.default`
// (`createCodeBlockConfig`), đổi sẽ lan sang storage/migration. Mặc định 'text'
// vẫn hiện đúng vì danh sách có mục "Plain Text"; language ngoài danh sách thì
// <select> hiện trống (xem codeBlockLanguages.test.tsx).
export const codeBlockOptions: CodeBlockOptions = {
  supportedLanguages: SUPPORTED_CODE_LANGUAGES,
  // Tô màu cú pháp. `createHighlighter` là factory ASYNC trong `CodeBlockOptions`
  // (`() => Promise<HighlighterGeneric>`), nên toàn bộ Shiki nằm được sau một
  // `import()` động — điều kiện BẮT BUỘC để entry bundle không phình: `schema.ts`
  // nằm trên đường import của entry, mà trần entry chỉ còn ~40 KB gzip dư.
  // Lý do chi tiết + cách chọn theme nằm trong `codeBlockHighlighter.ts`.
  //
  // BlockNote gọi hàm này TỐI ĐA MỘT LẦN cho cả ứng dụng (nó cache promise vào
  // `globalThis[Symbol.for('blocknote.shikiHighlighterPromise')]`), và chỉ gọi
  // khi có code block thật sự cần tô màu — mở trang không có code block thì
  // không tải gì thêm.
  //
  // Hỏng ở đây KHÔNG TỰ KHỎI và không có đường nào khác báo ra người dùng (thư
  // viện cache cả promise đã reject, `prosemirror-highlight` chỉ console.error)
  // — lý do đầy đủ nằm trong `highlighterError.ts`. Vẫn NÉM TIẾP sau khi báo:
  // `prosemirror-highlight` cần promise reject để dọn hàng đợi của nó, lớp này
  // chỉ mở thêm một đường báo tin chứ không đổi luồng điều khiển.
  createHighlighter: async () => {
    try {
      const { createCodeBlockHighlighter } = await import('./codeBlockHighlighter');
      return await createCodeBlockHighlighter();
    } catch (error) {
      reportHighlighterFailure(error);
      throw error;
    }
  },
};

// Inline content "@trang" — node CHỈ lưu `pageId`; title/icon đọc động qua
// `pageLinkBridge` lúc render (PageLinkInline), nên đổi tên/icon một trang thì
// MỌI link trỏ tới nó tự cập nhật mà không cần đi lại từng node trong tài liệu.
const pageLinkSpec = createReactInlineContentSpec(
  {
    type: 'pageLink',
    propSchema: { pageId: { default: '' } },
    content: 'none',
  } as const,
  // `toExternalHTML` bắt buộc khai riêng: thiếu nó BlockNote dùng `render` cho
  // export, và render headless phun chữ "Trang đã xoá" vào markdown (xem
  // `PageLinkExternalHTML`). Chiều nhập ngược nằm ở `markdownImport.ts`.
  { render: PageLinkInline, toExternalHTML: PageLinkExternalHTML },
);

// ---------------------------------------------------------------------------
// Bốn block của bộ template tài liệu (khảo sát kiến trúc / báo giá / tiến độ).
//
// Tất cả dùng CHUNG một hình dạng prop: đúng một `data` chứa chuỗi JSON. Lý do
// không tách thành nhiều prop nguyên thuỷ hay prop kiểu object: `models/factory.ts`
// clone nông với giả định props luôn nguyên thuỷ, mà các block này có dữ liệu
// dạng cây (milestone chứa hạng mục). Đánh đổi đã chấp nhận: CRDT coi cả bảng là
// MỘT giá trị, hai người sửa hai hàng khác nhau cùng lúc thì một bên mất.
//
// KHÁC mermaid/chart: hai block đó CÓ khai `parse`/`runsBefore` (xem
// `mermaidBlockSpec`/`chartBlockSpec` phía trên) để nhận lại code fence lúc dán
// — đừng gỡ. Bốn block dưới đây KHÔNG khai, vì chúng không có dạng biểu diễn
// HTML/markdown nào để nhận lại, nên không có gì để tranh chấp với `codeBlock`.
const formQuestionConfig = {
  type: 'formQuestion',
  propSchema: {
    data: { default: '' },
  },
  content: 'none',
} as const;

export type FormQuestionConfig = typeof formQuestionConfig;

const formQuestionSpec = createReactBlockSpec(formQuestionConfig, {
  render: FormQuestion,
  toExternalHTML: FormQuestionExternalHTML,
})();

// Khối tổng hợp: KHÔNG lưu câu trả lời nào — nó đọc lại toàn bộ tài liệu mỗi
// lần vẽ. `data` chỉ giữ tiêu đề khối, thứ duy nhất người dùng đặt riêng cho nó.
//
// `frozen`: nội dung tổng hợp ĐÃ TÍNH SẴN, do `resolveSummariesInBlocks`
// (formSummaryResolveBlocks.ts) gắn vào bản SAO của block NGAY TRƯỚC lúc
// serialize sang markdown/PDF — người dùng không bao giờ gõ vào prop này.
// PHẢI khai ở đây, không được bỏ qua: `createReactBlockSpec` bọc MỌI
// `toExternalHTML` (kể cả bản tự khai) trong `BlockContentWrapper`
// (@blocknote/react/src/schema/ReactBlockSpec.tsx, hàm `toExternalHTML` ở
// dòng ~235-267), và `BlockContentWrapper` duyệt TOÀN BỘ `block.props` rồi
// tra `propSchema[prop].default` cho từng prop (dòng ~112-121) — prop nào
// không có trong `propSchema` làm `spec` là `undefined`, đọc `.default` trên
// đó NÉM `TypeError`, sập cả export chứ không lặng lẽ bỏ qua. Đã đo trực
// tiếp bằng test đầu-cuối ở `markdownExport.test.ts`: thiếu khai báo này,
// `exportBlocksToMarkdown` ném ngay khi trang có `formSummary`.
const formSummaryConfig = {
  type: 'formSummary',
  propSchema: {
    data: { default: '' },
    frozen: { default: '' },
  },
  content: 'none',
} as const;

export type FormSummaryConfig = typeof formSummaryConfig;

const formSummarySpec = createReactBlockSpec(formSummaryConfig, {
  render: FormSummary,
  toExternalHTML: FormSummaryExternalHTML,
})();

const quoteTableConfig = {
  type: 'quoteTable',
  propSchema: {
    data: { default: '' },
  },
  content: 'none',
} as const;

export type QuoteTableConfig = typeof quoteTableConfig;

const quoteTableSpec = createReactBlockSpec(quoteTableConfig, {
  render: QuoteTable,
  toExternalHTML: QuoteTableExternalHTML,
})();

const progressTableConfig = {
  type: 'progressTable',
  propSchema: {
    data: { default: '' },
  },
  content: 'none',
} as const;

export type ProgressTableConfig = typeof progressTableConfig;

const progressTableSpec = createReactBlockSpec(progressTableConfig, {
  render: ProgressTable,
  toExternalHTML: ProgressTableExternalHTML,
})();

// ---------------------------------------------------------------------------
// Block của kiểu trình bày tài liệu (callout / hero / nhãn tag).
//
// KHÁC bốn block template ngay trên: `callout` dùng `content: 'inline'`, tức
// nội dung là rich text THẬT của ProseMirror chứ không phải một chuỗi trong
// prop. Nó tự hưởng in đậm/nghiêng/link/`@trang`, tự hoà CRDT ở mức ký tự (hai
// người sửa hai câu khác nhau không đè nhau), và `toExternalHTML` của nó GIỮ
// ĐƯỢC nội dung — một `<blockquote>` thật, không phải chỗ giữ chỗ.
//
// GIỐNG bốn block đó: KHÔNG khai `parse`/`runsBefore`. `<blockquote>` mà
// `toExternalHTML` phát ra cũng chính là hình dạng của block `quote` mặc định,
// nên khai `parse` ở đây là tranh chấp với `quote` mỗi lần người dùng dán một
// trích dẫn thường — cái giá lớn hơn hẳn phần được, vì dán qua lại giữa hai
// trang của chính app đã đi đường HTML nội bộ chứ không qua markdown.
const calloutConfig = {
  type: 'callout',
  propSchema: {
    tone: { default: 'info', values: ['info', 'ok', 'warn'] },
  },
  content: 'inline',
} as const;

export type CalloutConfig = typeof calloutConfig;

const calloutSpec = createReactBlockSpec(calloutConfig, {
  render: Callout,
  toExternalHTML: CalloutExternalHTML,
})();

// `data` JSON thay vì hai prop rời: `badges` là MẢNG, mà props của BlockNote
// được clone NÔNG với giả định giá trị nguyên thuỷ (`models/factory.ts:56-65`)
// — cùng lý do bốn block template đã chọn.
const docHeroConfig = {
  type: 'docHero',
  propSchema: {
    data: { default: '' },
  },
  content: 'none',
} as const;

export type DocHeroConfig = typeof docHeroConfig;

const docHeroSpec = createReactBlockSpec(docHeroConfig, {
  render: DocHero,
  toExternalHTML: DocHeroExternalHTML,
})();

// Prop `text` là CHUỖI THUẦN, không phải `data` JSON: dữ liệu đúng một chuỗi, và
// prop nguyên thuỷ thì `models/factory.ts` clone nông được an toàn. Đây là khác
// biệt duy nhất về hình dạng prop giữa các block trình bày — dùng JSON cho một
// trường duy nhất là gánh thêm một tầng parse không mua được gì.
const docTagConfig = {
  type: 'docTag',
  propSchema: {
    text: { default: '' },
  },
  content: 'none',
} as const;

export type DocTagConfig = typeof docTagConfig;

const docTagSpec = createReactBlockSpec(docTagConfig, {
  render: DocTag,
  toExternalHTML: DocTagExternalHTML,
})();

/**
 * Schema của app.
 *
 * `withMultiColumn` BỌC BÊN NGOÀI chứ không thêm hai spec vào `blockSpecs`: hai
 * block `columnList`/`column` của gói `@blocknote/xl-multi-column` đi kèm cả node
 * ProseMirror lẫn phần xử lý kéo-thả riêng, và `withMultiColumn` là API DUY NHẤT
 * được thư viện hứa sẽ nối đủ chúng. Nhét tay `ColumnBlock`/`ColumnListBlock` vào
 * `blockSpecs` là dựa vào chi tiết nội bộ có thể đổi sau một bản vá.
 *
 * BỐN hệ quả phải nhớ, cả bốn đều KHÔNG đi kèm theo lời gọi này:
 *  1. `dropCursor: multiColumnDropCursor` phải nối tay ở `Editor.tsx` — thiếu nó
 *     thì hai block vẫn tồn tại nhưng không có cách nào tạo ra bằng kéo-thả.
 *  2. `getMultiColumnSlashMenuItems(editor)` phải nối tay ở `Editor.tsx`.
 *  3. Hàm ở (2) đọc `editor.dictionary.multi_column` và **NÉM** khi thiếu — xem
 *     docstring `viDictionary` trong `dictionary.ts`.
 *  4. Hai type mới phải có trong `APP_CUSTOM_BLOCK_TYPES` (`storage.ts`), nếu
 *     không thì nhập một file backup có bố cục hai cột sẽ bọc cả lưới thành
 *     paragraph — mất sạch nội dung, im lặng.
 *
 * Mapping PDF thì KHÔNG phải làm gì: `pdfDefaultSchemaMappings.blockMapping` đã
 * gồm sẵn hai key đó (`pdfBlockMappingForDefaultSchema` khai kiểu kèm
 * `typeof multiColumnSchema.blockSchema`), và `pdfExport.tsx` spread mapping ấy.
 * CSS bố cục cũng có sẵn trong `@blocknote/core/dist/style.css`, nạp qua chuỗi
 * `@blocknote/mantine/style.css` → `blocknoteStyles.css` → `@blocknote/react/style.css`.
 */
export const schema = withMultiColumn(BlockNoteSchema.create({
  blockSpecs: {
    ...defaultBlockSpecs,
    // Phải đứng SAU `...defaultBlockSpecs` để ghi đè bản không-options của nó.
    // `createEnhancedCodeBlockSpec` là `createCodeBlockSpec` được BỌC (không
    // phải chép lại) để thay `<select>` gốc bằng thanh công cụ có ô tìm kiếm và
    // nút chép mã — xem `codeBlockSpec.ts`.
    codeBlock: createEnhancedCodeBlockSpec(codeBlockOptions),
    mermaid: mermaidBlockSpec,
    chart: chartBlockSpec,
    youtube: youtubeBlockSpec,
    dubtrack: dubtrackBlockSpec,
    prompt: promptBlockSpec,
    promptluoi: promptLuoiSpec,
    formQuestion: formQuestionSpec,
    formSummary: formSummarySpec,
    quoteTable: quoteTableSpec,
    progressTable: progressTableSpec,
    callout: calloutSpec,
    docHero: docHeroSpec,
    docTag: docTagSpec,
  },
  inlineContentSpecs: {
    ...defaultInlineContentSpecs,
    pageLink: pageLinkSpec,
  },
}));

// `schema.Block` là property tiện ích có sẵn của BlockNote (CustomBlockNoteSchema)
// dùng riêng để suy ra type Block runtime đầy đủ (id, props, children...) từ schema.
export type Block = (typeof schema)['Block'];

// Bản "một phần" của `Block`: `id`/`props`/`content` đều không bắt buộc — dạng dữ
// liệu mà mọi API nhận block đầu vào của BlockNote dùng (`blocksToMarkdownLossy`,
// `initialContent`, `insertBlocks`...). `schema.PartialBlock` cũng là property tiện
// ích có sẵn của `CustomBlockNoteSchema` (@blocknote/core, types/src/schema/schema.d.ts).
//
// Đặt CẠNH `Block` ở đây (chứ không ở module export markdown) vì đây là type thuộc
// về schema, không thuộc về một hướng chuyển đổi cụ thể.
export type PartialBlock = (typeof schema)['PartialBlock'];
