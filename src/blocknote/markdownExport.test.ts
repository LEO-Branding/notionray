import { describe, expect, it } from 'vitest';
import { BlockNoteEditor, BlockNoteSchema, defaultBlockSpecs } from '@blocknote/core';
import { exportBlocksToMarkdown, exportEditor } from './markdownExport';
import { schema } from './schema';

// Editor dùng schema MẶC ĐỊNH của BlockNote — không hề biết `mermaid`/`chart`. Đây
// là "bản gốc" để đối chiếu yêu cầu "block thường vẫn export
// đúng như blocksToMarkdownLossy mặc định": thay vì tin vào chuỗi ta tự gõ, so
// thẳng với thứ thư viện trả về khi chưa có custom block nào xen vào.
const defaultOnlyEditor = BlockNoteEditor.create({
  schema: BlockNoteSchema.create({ blockSpecs: { ...defaultBlockSpecs } }),
});

// Các assertion dùng SO SÁNH CHUỖI TUYỆT ĐỐI (toBe) chứ không phải `toContain`.
// Lý do: import/round-trip phải parse ngược đúng chuỗi này, nên vị trí
// xuống dòng và dấu phân cách giữa các block là một phần của hợp đồng, không phải
// chi tiết ngẫu nhiên. `toContain('```mermaid')` sẽ để lọt lỗi thiếu newline.

describe('exportBlocksToMarkdown', () => {
  it('serialize block mermaid thành fence ```mermaid kèm đúng source, nối với paragraph phía sau', () => {
    const markdown = exportBlocksToMarkdown([
      { type: 'mermaid', props: { source: 'graph TD;\n  A-->B;' } },
      { type: 'paragraph', content: 'Xin chào' },
    ]);

    expect(markdown).toBe('```mermaid\ngraph TD;\n  A-->B;\n```\n\nXin chào\n');
  });

  it('serialize block chart thành fence ```chart (không phải ```mermaid) kèm đúng source', () => {
    const markdown = exportBlocksToMarkdown([
      { type: 'chart', props: { source: '{"type":"bar","labels":["A","B"]}' } },
    ]);

    expect(markdown).toBe('```chart\n{"type":"bar","labels":["A","B"]}\n```\n');
  });

  it('block thường vẫn export đúng như blocksToMarkdownLossy mặc định', () => {
    const markdown = exportBlocksToMarkdown([
      { type: 'heading', props: { level: 1 }, content: 'Tiêu đề' },
      { type: 'paragraph', content: 'Đoạn văn thường' },
      { type: 'bulletListItem', content: 'Mục một' },
    ]);

    expect(markdown).toBe('# Tiêu đề\n\nĐoạn văn thường\n\n* Mục một\n');
  });

  // Test trên ghim hình dạng markdown bằng chuỗi ta tự gõ, nhưng nó KHÔNG trả lời
  // được câu hỏi thật: "có ĐÚNG BẰNG bản mặc định của thư viện không?".
  // Chuỗi hardcode chỉ phủ 3 loại block; muốn phủ rộng hơn thì phải gõ tay một chuỗi
  // kỳ vọng ngày càng dài và dễ sai. Test này đối chiếu TRỰC TIẾP với một editor dựng
  // trên schema mặc định (không có mermaid/chart), nên phủ được cả những loại block
  // và cả inline style mà chuỗi hardcode bỏ trống — bắt được lớp lỗi "việc thêm custom
  // block / hậu xử lý chuỗi làm lệch đường export của block thường".
  it('với block thường, output khớp TỪNG KÝ TỰ bản mặc định của schema không có custom block', () => {
    const blocks = [
      { type: 'heading' as const, props: { level: 2 as const }, content: 'Tiêu đề hai' },
      {
        type: 'paragraph' as const,
        content: [
          { type: 'text' as const, text: 'đậm', styles: { bold: true } },
          { type: 'text' as const, text: ' và ', styles: {} },
          { type: 'text' as const, text: 'nghiêng', styles: { italic: true } },
        ],
      },
      { type: 'numberedListItem' as const, content: 'Một' },
      { type: 'checkListItem' as const, props: { checked: true }, content: 'Xong' },
      { type: 'quote' as const, content: 'Trích dẫn' },
      { type: 'codeBlock' as const, props: { language: 'ts' }, content: 'const a = 1;' },
      {
        type: 'bulletListItem' as const,
        content: 'Cha',
        children: [{ type: 'bulletListItem' as const, content: 'Con' }],
      },
    ];

    const expected = defaultOnlyEditor.blocksToMarkdownLossy(blocks);

    // Chốt chặn chống tautology: nếu một ngày `blocksToMarkdownLossy` trả rỗng cho cả
    // hai phía thì `toBe` vẫn xanh mà chẳng chứng minh gì. Neo bằng một mốc cụ thể
    // (nested list phải được thụt lề) để bản "mặc định" chắc chắn là markdown thật.
    expect(expected).toContain('* Cha\n  * Con');

    expect(exportBlocksToMarkdown(blocks)).toBe(expected);
  });

  it('giữ nguyên thứ tự block: paragraph trước, mermaid sau', () => {
    const markdown = exportBlocksToMarkdown([
      { type: 'paragraph', content: 'Trước sơ đồ' },
      { type: 'mermaid', props: { source: 'A-->B' } },
    ]);

    expect(markdown).toBe('Trước sơ đồ\n\n```mermaid\nA-->B\n```\n');
  });

  it('xuất được cả mermaid lẫn chart trong cùng một tài liệu, mỗi block một fence riêng', () => {
    const markdown = exportBlocksToMarkdown([
      { type: 'mermaid', props: { source: 'graph LR; X-->Y;' } },
      { type: 'chart', props: { source: '{"type":"line"}' } },
    ]);

    expect(markdown).toBe(
      '```mermaid\ngraph LR; X-->Y;\n```\n\n```chart\n{"type":"line"}\n```\n',
    );
  });

  it('trả về chuỗi rỗng-an toàn khi mermaid có source rỗng (fence vẫn đúng nhãn)', () => {
    const markdown = exportBlocksToMarkdown([{ type: 'mermaid', props: { source: '' } }]);

    expect(markdown).toBe('```mermaid\n```\n');
  });

  // Hai test dưới đây tồn tại để CHỐNG một lớp lỗi cụ thể: bất kỳ thao tác cắt gọt
  // whitespace nào ở biên `source` (`.trim()` / `.trimStart()` / `.trimEnd()`) trên
  // đường export đều là MẤT NỘI DUNG của người dùng — dòng trống mở đầu và phần
  // thụt lề cuối là dữ liệu thật, không phải rác. Mọi fixture khác trong file này
  // đều không có whitespace ở biên nên không phát hiện được lỗi đó.
  // Đây chính là cạm bẫy fixture không có whitespace biên khiến
  // mutation `text.trim()` lọt, nên cố ý lặp lại phòng thủ cho cả hai custom block.

  it('giữ nguyên whitespace ở CẢ HAI biên của source mermaid, không cắt gọt', () => {
    const markdown = exportBlocksToMarkdown([
      { type: 'mermaid', props: { source: '\n  graph TD;\n    A-->B;\n  ' } },
    ]);

    expect(markdown).toBe('```mermaid\n\n  graph TD;\n    A-->B;\n  \n```\n');
  });

  it('giữ nguyên whitespace ở CẢ HAI biên của source chart, không cắt gọt', () => {
    const markdown = exportBlocksToMarkdown([
      { type: 'chart', props: { source: '\n  {"type":"bar"}\n  ' } },
    ]);

    expect(markdown).toBe('```chart\n\n  {"type":"bar"}\n  \n```\n');
  });

  it('nâng fence lên 4 backtick khi source chứa ``` (không làm hỏng fence)', () => {
    const markdown = exportBlocksToMarkdown([
      { type: 'mermaid', props: { source: 'a ``` b' } },
    ]);

    // BlockNote tự chọn độ dài fence = max(3, chuỗi backtick dài nhất + 1)
    // (@blocknote/core, htmlToMarkdown.ts hàm `serializeCodeBlock`).
    // Ghim lại vì import khi parse ngược PHẢI chấp nhận fence dài hơn 3 backtick,
    // không được hard-code đúng ba dấu.
    expect(markdown).toBe('````mermaid\na ``` b\n````\n');
  });

  // Người dùng nhấn Tab được để lồng block vào nhau, nên mermaid/chart hoàn toàn có
  // thể nằm trong `children` của một block khác. Đường export duyệt cây đệ quy chứ
  // không chỉ quét mảng cấp gốc, nên cần ghim rằng fence không bị mất khi lồng.
  //
  // Về hình dạng: fence bị ĐẨY RA cấp gốc, KHÔNG thụt lề theo list cha (trong khi
  // `* Cha` / `  * Con` ở test trên thì có thụt lề). Đây KHÔNG phải khiếm khuyết do
  // custom block gây ra mà là hành vi sẵn có của BlockNote cho mọi `<pre>`: đã đo trực tiếp,
  // `codeBlock` MẶC ĐỊNH lồng y hệt vị trí này cũng ra `"* Mục cha\n\n```ts\n..."`.
  // Ghim lại để biết round-trip sẽ mất quan hệ cha-con ở đây (giới hạn của thư
  // viện, không phải do custom block).
  it('[characterization] mermaid lồng trong list: fence còn nguyên nhưng bị đẩy ra cấp gốc (hành vi BlockNote)', () => {
    const markdown = exportBlocksToMarkdown([
      {
        type: 'bulletListItem',
        content: 'Mục cha',
        children: [{ type: 'mermaid', props: { source: 'graph TD; A-->B;' } }],
      },
    ]);

    expect(markdown).toBe('* Mục cha\n\n```mermaid\ngraph TD; A-->B;\n```\n');
  });

  it('[characterization] chart lồng sâu hai cấp: fence còn nguyên nhưng bị đẩy ra cấp gốc (hành vi BlockNote)', () => {
    const markdown = exportBlocksToMarkdown([
      {
        type: 'bulletListItem',
        content: 'Cấp 1',
        children: [
          {
            type: 'bulletListItem',
            content: 'Cấp 2',
            children: [{ type: 'chart', props: { source: '{"type":"bar"}' } }],
          },
        ],
      },
    ]);

    expect(markdown).toBe('* Cấp 1\n  * Cấp 2\n\n```chart\n{"type":"bar"}\n```\n');
  });

  // --- Bốn block của bộ template tài liệu -----------------------------------
  // Không khai `toExternalHTML` cho formQuestion/formSummary/quoteTable/
  // progressTable thì `createReactBlockSpec` rơi về dùng lại `render` (component
  // TƯƠNG TÁC) cho đường export — nhãn nút, text `<option>`, và với riêng
  // formSummary là cả một câu SAI về nội dung ("Chưa có câu hỏi nào trong
  // trang...", vì nó đọc `editor.document` của `exportEditor` dùng chung ở trên,
  // luôn là một paragraph rỗng bất kể trang thật đang xuất có gì) đều lọt vào
  // markdown. Test này dựng MỘT trang có đủ bốn block, MANG DỮ LIỆU THẬT (không
  // rỗng).
  //
  // Sau đợt "trường nhập đa dụng" (đọc `toExternalHTML` của `formQuestion`/
  // `formSummary` tại `templateBlocksExternalHTML.tsx`), `formQuestion` VÀ
  // `formSummary` không còn dùng dòng giữ chỗ — cả hai in ra nội dung THẬT
  // (`formSummary` qua prop `frozen` do `resolveSummariesInBlocks` gắn vào,
  // xem `formSummaryResolveBlocks.ts`). `quoteTable`/`progressTable` vẫn giữ
  // dòng giữ chỗ, nên test này chứng minh cả hai vế cùng lúc: nội dung thật
  // của hai block đầu không phụ thuộc vào việc trống hay có dữ liệu, và hai
  // block sau vẫn placeholder cố định bất kể dữ liệu có hay không.
  //
  // `id` của `formQuestion` là bắt buộc ở đây (khác các test khác trong file
  // không cần `id`): `collectQuestions` (`formCollect.ts`) chỉ nhặt câu hỏi có
  // `id` là chuỗi, thiếu thì khối tổng hợp âm thầm tính ra 0/0 câu.

  it('formQuestion và formSummary export ra nội dung thật; hai block còn lại vẫn placeholder cố định, không rò rỉ text điều khiển tương tác', () => {
    const markdown = exportBlocksToMarkdown([
      {
        id: 'fq1',
        type: 'formQuestion',
        props: {
          data: JSON.stringify({
            key: 'ngan-sach',
            prompt: 'Ngân sách dự kiến?',
            kind: 'single',
            options: [{ id: 'o1', label: 'Một lựa chọn' }],
            answer: ['o1'],
            note: '',
          }),
        },
      },
      {
        id: 'fs1',
        type: 'formSummary',
        props: { data: JSON.stringify({ title: 'Tổng hợp khảo sát' }) },
      },
      {
        type: 'quoteTable',
        props: {
          data: JSON.stringify({
            currency: 'VND',
            milestones: [
              {
                id: 'm1',
                name: 'Giai đoạn 1',
                collapsed: false,
                items: [
                  { id: 'i1', name: 'Thiết kế', mode: 'fixed', hours: 0, rate: 0, fixed: 5000000, note: '' },
                ],
              },
            ],
            discount: { kind: 'none', value: 0, label: 'Chiết khấu' },
            tax: { label: 'VAT', percent: 8 },
            fees: [],
            note: '',
          }),
        },
      },
      {
        type: 'progressTable',
        props: {
          data: JSON.stringify({
            milestones: [
              {
                id: 'm1',
                name: 'Giai đoạn 1',
                collapsed: false,
                tasks: [
                  { id: 't1', name: 'Việc 1', owner: 'A', status: 'doing', priority: 'high', due: '', percent: 40 },
                ],
              },
            ],
          }),
        },
      },
    ]);

    // `formSummary` in ra CHUỖI THẬT do `frozen` mang tới. Mỗi CỤM dòng liền
    // nhau trong `frozen` thành một `<p>`, nên ranh giới khối giữ nguyên một
    // dòng trắng — không được mỗi DÒNG một `<p>` nên chỗ nào cũng bị nhân đôi
    // dòng trắng, và các dòng `> ` liền nhau bị cắt thành nhiều khối trích dẫn.
    expect(markdown).toBe(
      '**Ngân sách dự kiến?**\n\nMột lựa chọn\n\n' +
        '## Tổng hợp khảo sát\n\nĐã trả lời 1/1 câu\n\n- **ngan-sach:** Một lựa chọn\n\n' +
        '[Bảng báo giá — xem bản đầy đủ trên web]\n\n' +
        '[Bảng theo dõi tiến độ — xem bản đầy đủ trên web]\n',
    );

    // `formQuestion` in ra đúng câu hỏi và đáp án THẬT — "Một lựa chọn" ở đây
    // là đáp án đã chọn, không phải nhãn nút rò rỉ.
    expect(markdown).toContain('Ngân sách dự kiến?');
    // Chốt chặn cụ thể nhất: câu rỗng-tự-sinh của formSummary — sai về nội dung
    // vì nó đọc document của exportEditor, không phải trang thật đang xuất.
    expect(markdown).not.toContain('Chưa có câu hỏi nào trong trang');
    // Nhãn nút / text <option> của các block tương tác không được lọt vào markdown.
    expect(markdown).not.toContain('Xoá câu');
    expect(markdown).not.toContain('+ Lựa chọn');
    expect(markdown).not.toContain('Trọn gói');
    expect(markdown).not.toContain('Sao chép');
  });

  // Ca ĐẦU-CUỐI: chứng minh `props.frozen` do `resolveSummariesInBlocks` gắn
  // vào SỐNG SÓT qua toàn bộ pipeline BlockNote thật (Block JSON -> ProseMirror
  // node -> external HTML -> markdown), không chỉ đúng ở mức hàm đơn lẻ.
  // `formSummaryResolveBlocks.test.ts` chỉ chứng minh HÀM `resolveSummariesInBlocks`
  // đúng; ca này là ca duy nhất chứng minh nó được NỐI vào `exportBlocksToMarkdown`
  // và prop tự chế `frozen` không bị BlockNote lọc bỏ khi convert sang node thật.
  it('[đầu-cuối] khối tổng hợp mang nội dung thật qua toàn bộ pipeline xuất markdown', () => {
    // `collectQuestions` (`formCollect.ts`) chỉ nhặt câu hỏi có `id` là CHUỖI —
    // thiếu `id` thì khối tổng hợp tính ra 0/0 câu một cách ÂM THẦM (không lỗi,
    // không rỗng-rõ-ràng), nên `id` ở đây là bắt buộc chứ không phải chi tiết
    // thừa. `key` cố tình khác `prompt`: chỉ khối TỔNG HỢP đọc `key` làm nhãn,
    // còn `FormQuestionExternalHTML` của chính câu hỏi chỉ in `prompt` — nhãn
    // riêng này là bằng chứng chuỗi tổng hợp THẬT SỰ đến từ `frozen`, không phải
    // trùng ngẫu nhiên với phần câu hỏi tự render.
    const markdown = exportBlocksToMarkdown([
      {
        id: 'q1',
        type: 'formQuestion',
        props: {
          data: JSON.stringify({
            key: 'Nhãn tổng hợp riêng',
            prompt: 'Hạn chốt phương án?',
            kind: 'date',
            options: [],
            answer: ['2026-08-20'],
            note: '',
          }),
        },
      },
      {
        id: 's1',
        type: 'formSummary',
        props: { data: JSON.stringify({ title: 'Tổng hợp khảo sát' }) },
      },
    ] as unknown as Parameters<typeof exportBlocksToMarkdown>[0]);

    // Chỉ khối tổng hợp mới có thể in ra ba dấu hiệu này.
    expect(markdown).toContain('Tổng hợp khảo sát');
    expect(markdown).toContain('Đã trả lời 1/1 câu');
    expect(markdown).toContain('Nhãn tổng hợp riêng');
    // Đích markdown PHẢI giữ nguyên cú pháp Markdown (khác PDF: PDF cần biến
    // thể chữ thuần, còn đích này thì không).
    expect(markdown).toContain('## Tổng hợp khảo sát');
    expect(markdown).toContain('**Nhãn tổng hợp riêng:**');
    // Đáp án đã định dạng — dùng chung công thức với chính câu hỏi, nhưng ở đây
    // xuất hiện lần THỨ HAI, trong dòng tổng hợp gắn với nhãn riêng ở trên.
    expect(markdown).toContain('20/08/2026');
    expect(markdown).not.toContain('xem bản đầy đủ trên web');
  });

  // --- Hợp đồng về editor dùng chung ở module scope ------------------------
  // `markdownExport.ts` tái dùng MỘT `BlockNoteEditor` cho mọi lần gọi. Hai test
  // dưới đây ghim đúng hai tính chất khiến việc tái dùng đó an toàn, để lần sau
  // ai đó đổi cách quản lý editor thì test đỏ chứ không âm thầm hỏng.

  it('hai lần gọi liên tiếp với hai bộ block khác nhau là hoàn toàn độc lập', () => {
    const first = exportBlocksToMarkdown([
      { type: 'mermaid', props: { source: 'graph TD; A-->B;' } },
      { type: 'paragraph', content: 'Tài liệu một' },
    ]);
    const second = exportBlocksToMarkdown([{ type: 'paragraph', content: 'Tài liệu hai' }]);

    // Lần 2 không được dính bất kỳ dấu vết nào của lần 1.
    expect(second).toBe('Tài liệu hai\n');
    // Và lần 1 gọi lại vẫn cho đúng kết quả cũ (editor không bị "bẩn" dần).
    expect(
      exportBlocksToMarkdown([
        { type: 'mermaid', props: { source: 'graph TD; A-->B;' } },
        { type: 'paragraph', content: 'Tài liệu một' },
      ]),
    ).toBe(first);

    // Ghim TRỰC TIẾP hai invariant khiến việc tái dùng editor module-scope là an
    // toàn. Chỉ so output như ba assert ở trên là KHÔNG đủ: một biến thể vừa nhồi
    // block vào `exportEditor` vừa trả đúng markdown sẽ cho output y hệt trong khi
    // document phình dần qua từng lần gọi — tức rò rỉ bộ nhớ thật vì trong trình
    // duyệt editor này sống suốt phiên.
    expect(exportEditor.headless).toBe(true);
    // Editor mới luôn có sẵn đúng 1 paragraph rỗng và ở đây không bao giờ được ghi
    // thêm, nên sau nhiều lần export con số này phải vẫn là 1.
    expect(exportEditor.document).toHaveLength(1);
  });

  it('không mutate mảng block đầu vào', () => {
    const blocks = [
      { type: 'mermaid' as const, props: { source: 'graph TD; A-->B;' } },
      { type: 'paragraph' as const, content: 'Nguyên vẹn' },
    ];
    const snapshot = structuredClone(blocks);

    exportBlocksToMarkdown(blocks);

    expect(blocks).toEqual(snapshot);
  });

  // --- Hợp đồng về hình dạng HTML trung gian -------------------------------
  // Markdown là kết quả CUỐI của pipeline blocks -> external HTML -> markdown, nên
  // riêng assertion markdown không ghim được `class`/`data-language` (xoá bất kỳ cái
  // nào, cái còn lại vẫn đủ để `htmlToMarkdown` suy ra nhãn ngôn ngữ). Test này ghim
  // trực tiếp mắt xích HTML ở giữa, qua API công khai `blocksToHTMLLossy` — chính là
  // exporter mà `blocksToMarkdownLossy` dùng
  // (@blocknote/core, ExportManager.ts — method `blocksToHTMLLossy` và
  //  `blocksToMarkdownLossy` cùng đi qua `createExternalHTMLExporter`).
  // Assert bằng cách parse thành DOM rồi đọc thuộc tính, KHÔNG regex chuỗi HTML thô.

  it('external HTML của block mermaid là <pre><code> mang cả class lẫn data-language', () => {
    const editor = BlockNoteEditor.create({ schema });
    const html = editor.blocksToHTMLLossy([
      { type: 'mermaid', props: { source: 'graph TD; A-->B;' } },
    ]);

    const code = new DOMParser()
      .parseFromString(html, 'text/html')
      .querySelector('pre > code');

    expect(code).not.toBeNull();
    expect(code!.getAttribute('data-language')).toBe('mermaid');
    expect(code!.className).toBe('language-mermaid');
    expect(code!.textContent).toBe('graph TD; A-->B;');
  });

  // Ô công thức phải thành con số Ở ĐÚNG LỚP NGƯỜI DÙNG GỌI. `resolveFormulasInBlocks`
  // có bộ test riêng, nhưng nó chỉ chứng minh HÀM đúng — không chứng minh hàm được
  // NỐI vào đường xuất. Trước ca này, xoá lời gọi trong `exportBlocksToMarkdown` vẫn
  // xanh 100% test, mà file khách nhận được thì mang nguyên `=SUM(A1:A2)`.
  it('bảng có công thức xuất ra kết quả chứ không xuất nguyên văn công thức', () => {
    const markdown = exportBlocksToMarkdown([
      {
        type: 'table',
        content: {
          type: 'tableContent',
          rows: [
            { cells: [[{ type: 'text', text: '8', styles: {} }]] },
            { cells: [[{ type: 'text', text: '20', styles: {} }]] },
            { cells: [[{ type: 'text', text: '=SUM(A1:A2)', styles: {} }]] },
          ],
        },
      },
    ] as unknown as Parameters<typeof exportBlocksToMarkdown>[0]);

    expect(markdown).toContain('28');
    expect(markdown).not.toContain('=SUM');
  });
});

describe('lưới hai cột trên đường xuất markdown', () => {
  it('giữ được chữ trong CẢ hai cột', () => {
    // Cột là block CHỨA CON. Nếu đường xuất bỏ qua `children`, nội dung hai cột
    // biến mất mà không lỗi nào báo — cùng lớp lỗi với `toExternalHTML` dùng lại
    // `render`. Đây cũng là chỗ duy nhất khoá rằng hai block của THƯ VIỆN có
    // đường xuất markdown chạy được trong app này.
    const md = exportBlocksToMarkdown([
      {
        type: 'columnList',
        children: [
          {
            type: 'column',
            props: { width: 1 },
            children: [{ type: 'paragraph', content: 'Front-end' }],
          },
          {
            type: 'column',
            props: { width: 1 },
            children: [{ type: 'paragraph', content: 'Back-end' }],
          },
        ],
      },
    ] as unknown as Parameters<typeof exportBlocksToMarkdown>[0])

    expect(md).toContain('Front-end')
    expect(md).toContain('Back-end')
  })
})

describe('khối Tổng hợp giữ đúng cấu trúc Markdown', () => {
  it('đáp án nhiều dòng ra MỘT khối trích dẫn liền, không bị cắt thành nhiều khối', () => {
    // `formSummaryText.ts` cố ý đặt dấu `>` ở TỪNG dòng vì "Markdown gộp các
    // dòng liền nhau thành một đoạn, nên trích dẫn một lần rồi xuống dòng trần
    // sẽ mất ngắt dòng". Chủ đích đó chỉ đạt được nếu các dòng `>` nằm LIỀN
    // nhau trong markdown cuối; một dòng trắng chen vào giữa sẽ cắt đôi khối
    // trích dẫn. Nút "Sao chép MD" gọi thẳng `summaryToMarkdown` nên luôn ra
    // bản liền — đường xuất file phải khớp, kẻo cùng một hàm cho hai kết quả.
    const markdown = exportBlocksToMarkdown([
      {
        id: 'fq1',
        type: 'formQuestion',
        props: {
          data: JSON.stringify({
            key: 'Mô tả',
            prompt: 'Mô tả yêu cầu?',
            kind: 'text',
            options: [],
            answer: ['dòng một\ndòng hai'],
            note: '',
          }),
        },
      },
      { id: 'fs1', type: 'formSummary', props: { data: '' } },
    ] as unknown as Parameters<typeof exportBlocksToMarkdown>[0])

    // Hai dòng `>` LIỀN nhau — không dòng trắng chen giữa, nên chúng là MỘT
    // khối trích dẫn. Và LIỀN theo nghĩa đen: đúng một ký tự xuống dòng giữa
    // hai dòng, không có ký hiệu nối dòng nào chen vào (xem ca "không rò ký tự
    // \ nào" ngay dưới).
    expect(markdown).toContain('  > dòng một\n  > dòng hai')
    // Ranh giới khối vẫn còn: tiêu đề và dòng đếm là các đoạn riêng.
    expect(markdown).toContain('## Tổng hợp\n\nĐã trả lời 1/1 câu')
  })

  it('khối Tổng hợp không còn dòng trắng cắt đôi khối trích dẫn', () => {
    const markdown = exportBlocksToMarkdown([
      {
        id: 'fq1',
        type: 'formQuestion',
        props: {
          data: JSON.stringify({
            key: 'Mô tả',
            prompt: 'Mô tả yêu cầu?',
            kind: 'text',
            options: [],
            answer: ['một\nhai\nba'],
            note: '',
          }),
        },
      },
      { id: 'fs1', type: 'formSummary', props: { data: '' } },
    ] as unknown as Parameters<typeof exportBlocksToMarkdown>[0])

    // Ba dòng đáp án phải nằm trong một khối liền, không có `>` nào bị dòng
    // trắng tách ra thành khối riêng.
    //
    // Neo `^` (cờ `m`) và `.*` giữa hai dấu `>`: cấu trúc hỏng thật sự là
    // `  > một\n\n  > hai`, tức GIỮA hai dấu `>` có CHỮ. Một regex đòi hai `>`
    // cách nhau chỉ bởi khoảng trắng (`/>\s*\n\s*\n\s*>/`) chỉ khớp khi có một
    // dòng trích dẫn RỖNG — nó xanh cả khi bản vá bị hoàn tác, tức là một lưới
    // trống mang tên một lưới thật (review m-1).
    expect(markdown).not.toMatch(/^\s*>.*\n\s*\n\s*>/m)
  })

  // Bản vá gộp dòng ở `templateBlocksExternalHTML.tsx` từng dùng `<br>`, mà
  // `htmlToMarkdown` dịch `<br>` thành hard line break kiểu CommonMark — một
  // dấu `\` ở CUỐI DÒNG (case 'br' trong `serializeInlineContent`). Dấu đó chỉ
  // render thành ngắt dòng khi đoạn văn còn tiếp tục; ở đây dòng sau luôn là
  // một mục danh sách mới hoặc một khối trích dẫn — cả hai đều NGẮT đoạn văn —
  // nên `\` hiện nguyên hình cho người nhận file `.md`.
  //
  // Ca này cần NHIỀU câu hỏi mới lộ: chỉ dòng CUỐI của mỗi cụm là không mang
  // `\`, nên một khối Tổng hợp một câu (như hai ca trên) luôn xanh.
  it('khối Tổng hợp nhiều câu KHÔNG rò ký tự \\ nào vào file xuất', () => {
    const cauHoi = (id: string, patch: Record<string, unknown>) => ({
      id,
      type: 'formQuestion',
      props: {
        data: JSON.stringify({ options: [], note: '', unit: '', scaleMax: 5, ...patch }),
      },
    })

    const markdown = exportBlocksToMarkdown([
      cauHoi('fq1', { key: 'Hạn chót', prompt: 'Hạn chót?', kind: 'date', answer: ['2026-08-20'] }),
      cauHoi('fq2', { key: 'Ngân sách', prompt: 'Bao nhiêu?', kind: 'number', answer: ['100'] }),
      cauHoi('fq3', { key: 'Xác nhận', prompt: 'Đã duyệt?', kind: 'check', answer: ['1'] }),
      cauHoi('fq4', {
        key: 'Mô tả',
        prompt: 'Mô tả yêu cầu?',
        kind: 'text',
        answer: ['dòng một\ndòng hai'],
      }),
      cauHoi('fq5', { key: 'Ghi chú', prompt: 'Ghi chú?', kind: 'text', answer: [] }),
      { id: 'fs1', type: 'formSummary', props: { data: '' } },
    ] as unknown as Parameters<typeof exportBlocksToMarkdown>[0])

    expect(markdown).not.toContain('\\')
    // Bốn dòng nhãn nối nhau bằng ĐÚNG một ký tự xuống dòng: chúng vẫn là bốn
    // mục của cùng MỘT danh sách, không bị dòng trắng cắt rời.
    expect(markdown).toContain(
      '- **Hạn chót:** 20/08/2026\n- **Ngân sách:** 100\n- **Xác nhận:** Có\n- **Mô tả:**\n',
    )
    // Nhãn của mục nhiều dòng là một đoạn RIÊNG, hai dòng trích dẫn theo sau
    // vẫn dính thành một khối.
    expect(markdown).toContain('- **Mô tả:**\n  > dòng một\n  > dòng hai\n')
    expect(markdown).toContain('⚠ Chưa trả lời: Ghi chú')
  })
})
