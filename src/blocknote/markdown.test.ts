import { describe, expect, it } from 'vitest';
import { importMarkdownToBlocks, importEditor } from './markdownImport';
import { exportBlocksToMarkdown } from './markdownExport';
import type { PartialBlock } from './schema';

// Cặp đối xứng của `markdownExport.test.ts`. Ở đó ghim CHIỀU ĐI
// (block -> markdown) bằng so chuỗi tuyệt đối; ở đây ghim CHIỀU VỀ
// (markdown -> block) và khép vòng round-trip.
//
// Vì sao round-trip đáng test riêng thay vì tin hai chiều đã đúng: hai chiều do hai
// cơ chế KHÁC NHAU của BlockNote đảm nhiệm — chiều đi qua `toExternalHTML` ta tự
// khai, chiều về qua parser markdown có sẵn. Chúng có thể lệch nhau (nhãn fence,
// whitespace biên) mà mỗi bên tự test vẫn xanh.

// --- helper đọc dữ liệu ra khỏi union `PartialBlock` -------------------------
// `PartialBlock` là union của MỌI loại block trong schema, nên `.props` không có
// khoá `source` chung và `.content` không có shape chung. Hai helper dưới đây gom
// chỗ ép kiểu vào một nơi thay vì rải khắp các assertion.

function propsOf(block: PartialBlock): Record<string, unknown> {
  return (block.props ?? {}) as Record<string, unknown>;
}

function textOf(block: PartialBlock): string {
  const content = block.content;
  if (!Array.isArray(content)) return '';
  return (content as Array<{ text?: string }>).map((node) => node.text ?? '').join('');
}

function childrenOf(block: PartialBlock): PartialBlock[] {
  return (block.children ?? []) as PartialBlock[];
}

describe('importMarkdownToBlocks', () => {
  // --- nhận diện fence custom -----------------------------------------

  it('chuyển fence ```mermaid thành block mermaid với đúng props.source', () => {
    const blocks = importMarkdownToBlocks('```mermaid\ngraph TD;\n  A-->B;\n```\n');

    expect(blocks).toHaveLength(1);
    expect(blocks[0].type).toBe('mermaid');
    // `toEqual` trên TOÀN BỘ props (không chỉ `.source`) để bắt luôn trường hợp
    // `props.language` của codeBlock cũ bị bê nguyên sang block mới.
    expect(propsOf(blocks[0])).toEqual({ source: 'graph TD;\n  A-->B;' });
  });

  it('chuyển fence ```chart thành block chart (KHÔNG nhầm sang mermaid) với đúng props.source', () => {
    const blocks = importMarkdownToBlocks('```chart\n{"type":"bar","labels":["A","B"]}\n```\n');

    expect(blocks).toHaveLength(1);
    expect(blocks[0].type).toBe('chart');
    expect(propsOf(blocks[0])).toEqual({ source: '{"type":"bar","labels":["A","B"]}' });
  });

  it('giữ nguyên codeBlock cho fence ngôn ngữ thường (```js), không chuyển nhầm', () => {
    const blocks = importMarkdownToBlocks('```js\nconst a = 1;\n```\n');

    expect(blocks).toHaveLength(1);
    expect(blocks[0].type).toBe('codeBlock');
    expect(propsOf(blocks[0])).toEqual({ language: 'js' });
    expect(textOf(blocks[0])).toBe('const a = 1;');
  });

  // Falsifying test cho logic nhận diện: một implementation "chuyển MỌI codeBlock
  // thành mermaid" hay "chuyển khi language CHỨA chữ mermaid" đều lọt qua ba test
  // trên. Fence không nhãn và fence có nhãn na ná chốt chặn hai lối tắt đó.
  it('không đụng vào fence không có nhãn ngôn ngữ', () => {
    const blocks = importMarkdownToBlocks('```\nkhông có nhãn\n```\n');

    expect(blocks[0].type).toBe('codeBlock');
  });

  it('chỉ khớp nhãn CHÍNH XÁC: ```mermaid-ish và ```charts vẫn là codeBlock', () => {
    const blocks = importMarkdownToBlocks('```mermaid-ish\na\n```\n\n```charts\nb\n```\n');

    expect(blocks.map((b) => b.type)).toEqual(['codeBlock', 'codeBlock']);
  });

  // `markdownImport.ts` tuyên bố CỐ Ý giữ lại `id` khi thay codeBlock bằng block
  // custom. Không có test này thì lời tuyên bố đó không kiểm chứng được: bỏ `id` đi
  // mọi test khác vẫn xanh.
  //
  // Đã thử assert id của block chuyển đổi BẰNG id parser sinh ra cho cùng chuỗi
  // markdown — SAI: parser cấp uuid ngẫu nhiên mới mỗi lần gọi (đo được hai lần chạy
  // ra hai uuid khác nhau), nên phép so đó chỉ đỏ giả. Assert đúng thứ kiểm chứng
  // được: block custom vẫn MANG id, và id đó khác biệt với các block khác cùng tài liệu.
  it('giữ lại id cho block custom sau khi chuyển đổi', () => {
    const blocks = importMarkdownToBlocks('```mermaid\nA-->B\n```\n\nĐoạn văn\n');

    expect(blocks[0].type).toBe('mermaid');
    expect(typeof blocks[0].id).toBe('string');
    expect(blocks[0].id).not.toBe('');
    // Không phải id "dùng chung" bịa ra: khác id của block kế bên.
    expect(blocks[0].id).not.toBe(blocks[1].id);
  });

  // --- markdown thường không bị ảnh hưởng ----------------------------------

  it('markdown thường (heading/paragraph/list) vẫn parse như mặc định', () => {
    const blocks = importMarkdownToBlocks('# Tiêu đề\n\nĐoạn văn\n\n* Mục một\n');

    expect(blocks.map((b) => b.type)).toEqual(['heading', 'paragraph', 'bulletListItem']);
    expect(blocks.map(textOf)).toEqual(['Tiêu đề', 'Đoạn văn', 'Mục một']);
    expect(propsOf(blocks[0]).level).toBe(1);
  });

  it('giữ đúng thứ tự và loại khi trộn fence custom với block thường', () => {
    const blocks = importMarkdownToBlocks(
      'Trước sơ đồ\n\n```mermaid\nA-->B\n```\n\n```chart\n{"type":"line"}\n```\n\nSau biểu đồ\n',
    );

    expect(blocks.map((b) => b.type)).toEqual(['paragraph', 'mermaid', 'chart', 'paragraph']);
  });

  // --- block lồng nhau ------------------------------------------------------
  // Parser markdown CÓ sinh `children` thật (fence thụt lề trong list item), nên
  // hậu xử lý phải duyệt đệ quy chứ không chỉ quét mảng cấp gốc.

  it('chuyển cả fence mermaid nằm trong children của list item', () => {
    const blocks = importMarkdownToBlocks('* Mục cha\n\n  ```mermaid\n  graph TD; A-->B;\n  ```\n');

    expect(blocks).toHaveLength(1);
    expect(blocks[0].type).toBe('bulletListItem');

    const children = childrenOf(blocks[0]);
    expect(children).toHaveLength(1);
    expect(children[0].type).toBe('mermaid');
    expect(propsOf(children[0])).toEqual({ source: 'graph TD; A-->B;' });
  });

  it('chuyển cả fence chart lồng sâu hai cấp', () => {
    const blocks = importMarkdownToBlocks(
      '* Cha\n  * Con\n\n    ```chart\n    {"type":"bar"}\n    ```\n',
    );

    const deep = childrenOf(childrenOf(blocks[0])[0])[0];
    expect(deep.type).toBe('chart');
    expect(propsOf(deep)).toEqual({ source: '{"type":"bar"}' });
  });

  // --- biên ------------------------------------------------------------------

  it('giữ nguyên whitespace ở CẢ HAI biên của source, không cắt gọt', () => {
    const blocks = importMarkdownToBlocks('```mermaid\n\n  graph TD;\n    A-->B;\n  \n```\n');

    expect(propsOf(blocks[0])).toEqual({ source: '\n  graph TD;\n    A-->B;\n  ' });
  });

  it('fence mermaid rỗng cho source rỗng (không phải undefined)', () => {
    const blocks = importMarkdownToBlocks('```mermaid\n```\n');

    expect(blocks[0].type).toBe('mermaid');
    expect(propsOf(blocks[0])).toEqual({ source: '' });
  });

  it('nhận cả fence 4 backtick (không hard-code đúng ba dấu)', () => {
    const blocks = importMarkdownToBlocks('````mermaid\na ``` b\n````\n');

    expect(blocks[0].type).toBe('mermaid');
    expect(propsOf(blocks[0])).toEqual({ source: 'a ``` b' });
  });

  it('nhận cả fence dấu ngã ~~~mermaid', () => {
    const blocks = importMarkdownToBlocks('~~~mermaid\ngraph TD; A-->B;\n~~~\n');

    expect(blocks[0].type).toBe('mermaid');
    expect(propsOf(blocks[0])).toEqual({ source: 'graph TD; A-->B;' });
  });

  // --- Xuống dòng kiểu Windows (CRLF) ---------------------------------------
  // Đây là đường vào CHÍNH của tính năng: người dùng copy markdown rồi dán vào app.
  // Trên Windows clipboard trả về CRLF, và parser của BlockNote cắt dòng bằng
  // `markdown.split("\n")` mà KHÔNG gỡ `\r` (xem trích dẫn trong markdownImport.ts).
  // Hậu quả nếu không chuẩn hoá: `\r` còn sót lại bám vào cuối mỗi dòng làm hỏng mọi
  // nhận diện cú pháp — fence không được nhận, cả list/heading cũng hỏng theo.

  it('nhận fence mermaid khi markdown dùng xuống dòng CRLF của Windows', () => {
    const blocks = importMarkdownToBlocks('```mermaid\r\ngraph TD;\r\nA-->B;\r\n```\r\n');

    expect(blocks).toHaveLength(1);
    expect(blocks[0].type).toBe('mermaid');
    // Source trả về đã chuẩn hoá sang LF — nội dung không mất, chỉ đổi kiểu xuống dòng.
    expect(propsOf(blocks[0])).toEqual({ source: 'graph TD;\nA-->B;' });
  });

  // Không chỉ fence: CRLF phá cả cú pháp markdown thường. Test này chứng minh việc
  // chuẩn hoá là sửa cho TOÀN BỘ đường import, không phải mẹo riêng cho custom block.
  it('parse đúng heading và list khi markdown dùng CRLF', () => {
    const blocks = importMarkdownToBlocks('# Tiêu đề\r\n\r\n* Mục một\r\n* Mục hai\r\n');

    expect(blocks.map((b) => b.type)).toEqual(['heading', 'bulletListItem', 'bulletListItem']);
    expect(blocks.map(textOf)).toEqual(['Tiêu đề', 'Mục một', 'Mục hai']);
  });

  it('nhận cả xuống dòng CR đơn lẻ (kiểu Mac cũ)', () => {
    const blocks = importMarkdownToBlocks('```mermaid\rgraph TD;\r```\r');

    expect(blocks[0].type).toBe('mermaid');
    expect(propsOf(blocks[0])).toEqual({ source: 'graph TD;' });
  });

  // [characterization] Đã đo thực tế: markdown rỗng KHÔNG cho mảng rỗng mà cho đúng
  // một paragraph rỗng — đó là hợp đồng của `tryParseMarkdownToBlocks` (tài liệu
  // BlockNote luôn coi document tối thiểu là một paragraph). Ghim hành vi THẬT thay
  // vì thêm nhánh đặc biệt để ép về `[]`: caller (`replaceBlocks`/`initialContent`)
  // vốn cần ít nhất một block, và bịa ra `[]` sẽ lệch khỏi thư viện.
  it('[characterization] markdown rỗng cho đúng một paragraph rỗng, không ném lỗi', () => {
    const blocks = importMarkdownToBlocks('');

    expect(blocks).toHaveLength(1);
    expect(blocks[0].type).toBe('paragraph');
    expect(textOf(blocks[0])).toBe('');
  });

  // --- Hợp đồng về editor dùng chung ở module scope --------------------------
  // Đối xứng với "Hợp đồng về editor dùng chung" trong `markdownExport.test.ts`.

  it('hai lần gọi liên tiếp là độc lập và không làm bẩn editor dùng chung', () => {
    const first = importMarkdownToBlocks('```mermaid\ngraph TD; A-->B;\n```\n\nTài liệu một\n');
    const second = importMarkdownToBlocks('Tài liệu hai\n');

    expect(second).toHaveLength(1);
    expect(textOf(second[0])).toBe('Tài liệu hai');
    expect(first.map((b) => b.type)).toEqual(['mermaid', 'paragraph']);

    // Chỉ so output là KHÔNG đủ: một biến thể vừa nhồi block vào `importEditor` vừa
    // trả đúng kết quả sẽ cho output y hệt trong khi document phình dần qua từng lần
    // gọi — rò rỉ bộ nhớ thật vì trong trình duyệt editor này sống suốt phiên.
    expect(importEditor.headless).toBe(true);
    expect(importEditor.document).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Round-trip khép kín
// ---------------------------------------------------------------------------
// Mỗi case assert HAI tầng, vì mỗi tầng bắt một lớp lỗi khác nhau:
//  1) Cấu trúc: `type` + `props.source` / text khớp bản gốc (không so `id` — id do
//     parser sinh mới mỗi lần, so nó là test giả).
//  2) Markdown: export lại bản vừa import phải ra ĐÚNG chuỗi markdown ban đầu.
//     Tầng này bắt được mất mát mà tầng 1 bỏ qua (thứ tự, block lạ chen vào,
//     whitespace) và không cần liệt kê tay từng thuộc tính.

describe('round-trip export -> import', () => {
  it('1 mermaid + 1 paragraph: source và nội dung khớp bản gốc', () => {
    const original: PartialBlock[] = [
      { type: 'mermaid', props: { source: 'graph TD;\n  A-->B;' } },
      { type: 'paragraph', content: 'Xin chào' },
    ];

    const markdown = exportBlocksToMarkdown(original);
    // Neo chống tautology: nếu export lặng lẽ trả rỗng thì round-trip "rỗng -> rỗng"
    // vẫn xanh mà chẳng chứng minh gì.
    expect(markdown).toBe('```mermaid\ngraph TD;\n  A-->B;\n```\n\nXin chào\n');

    const restored = importMarkdownToBlocks(markdown);

    expect(restored.map((b) => b.type)).toEqual(['mermaid', 'paragraph']);
    expect(propsOf(restored[0]).source).toBe('graph TD;\n  A-->B;');
    expect(textOf(restored[1])).toBe('Xin chào');
    expect(exportBlocksToMarkdown(restored)).toBe(markdown);
  });

  it('1 chart + 1 paragraph: source JSON khớp từng ký tự', () => {
    const original: PartialBlock[] = [
      { type: 'paragraph', content: 'Doanh thu' },
      { type: 'chart', props: { source: '{"type":"bar","labels":["A","B"]}' } },
    ];

    const markdown = exportBlocksToMarkdown(original);
    expect(markdown).toBe('Doanh thu\n\n```chart\n{"type":"bar","labels":["A","B"]}\n```\n');

    const restored = importMarkdownToBlocks(markdown);

    expect(restored.map((b) => b.type)).toEqual(['paragraph', 'chart']);
    expect(textOf(restored[0])).toBe('Doanh thu');
    expect(propsOf(restored[1]).source).toBe('{"type":"bar","labels":["A","B"]}');
    expect(exportBlocksToMarkdown(restored)).toBe(markdown);
  });

  it('mermaid và chart trong cùng tài liệu không bị hoán nhãn cho nhau', () => {
    const original: PartialBlock[] = [
      { type: 'mermaid', props: { source: 'graph LR; X-->Y;' } },
      { type: 'chart', props: { source: '{"type":"line"}' } },
    ];

    const restored = importMarkdownToBlocks(exportBlocksToMarkdown(original));

    expect(restored.map((b) => b.type)).toEqual(['mermaid', 'chart']);
    expect(propsOf(restored[0]).source).toBe('graph LR; X-->Y;');
    expect(propsOf(restored[1]).source).toBe('{"type":"line"}');
  });

  // CẢNH BÁO khi đọc test này: fixture kết thúc bằng DẤU CÁCH, nên nó KHÔNG phủ
  // trường hợp source kết thúc bằng `\n` — đúng ký tự biên duy nhất bị mất khi
  // round-trip. Đừng đọc test này thành "round-trip lossless ở cả hai biên"; xem
  // test `[characterization]` ngay bên dưới để biết giới hạn thật.
  it('round-trip giữ nguyên whitespace đầu dòng và dấu cách cuối của source', () => {
    const original: PartialBlock[] = [
      { type: 'mermaid', props: { source: '\n  graph TD;\n    A-->B;\n  ' } },
    ];

    const restored = importMarkdownToBlocks(exportBlocksToMarkdown(original));

    expect(propsOf(restored[0]).source).toBe('\n  graph TD;\n    A-->B;\n  ');
  });

  // [characterization] Round-trip NUỐT ĐÚNG MỘT `\n` ở cuối `source`.
  // Không phải lỗi của import mà là hệ quả nội tại của cách mã hoá code fence: fence
  // đóng ``` bắt buộc nằm trên dòng riêng, nên `source` và `source + '\n'` sinh ra
  // markdown GIỐNG HỆT nhau — thông tin đó không tồn tại trong markdown để mà khôi
  // phục. Đã đo trực tiếp cả ba mốc dưới đây.
  // Không sửa được nếu vẫn dùng code fence; ghim lại để không ai tin nhầm là lossless.
  it('[characterization] round-trip nuốt đúng một `\\n` ở cuối source', () => {
    const roundTrip = (source: string): unknown =>
      propsOf(importMarkdownToBlocks(exportBlocksToMarkdown([{ type: 'mermaid', props: { source } }] as PartialBlock[]))[0]).source;

    expect(roundTrip('a\n')).toBe('a');
    expect(roundTrip('a\n\n')).toBe('a\n');
    expect(roundTrip('\n')).toBe('');

    // Chỉ MỘT `\n` cuối bị mất — source không kết thúc bằng newline thì nguyên vẹn.
    expect(roundTrip('a')).toBe('a');
    expect(roundTrip('a\n  ')).toBe('a\n  ');
  });

  // Source của chart là JSON, nên ký tự `&`, `<`, `>` là dữ liệu thật rất dễ gặp
  // (`"a & b"`, `"<tag>"`). Đường export đi qua HTML trung gian — nơi các ký tự này
  // BẮT BUỘC phải được escape rồi unescape lại. Test này canh gác lớp lỗi "upstream
  // đổi cách escape làm hỏng JSON của người dùng", gồm cả entity đã viết sẵn
  // (`&amp;`) vốn sẽ bị double-unescape nếu ai đó thêm bước giải mã thừa.
  it('round-trip giữ nguyên ký tự & < > và entity viết sẵn trong source chart', () => {
    const sources = ['{"a":"x & y","b":"<t>"}', '{"raw":"&amp;"}', 'A --> B & C'];

    for (const source of sources) {
      const restored = importMarkdownToBlocks(
        exportBlocksToMarkdown([{ type: 'chart', props: { source } }]),
      );

      expect(restored[0].type).toBe('chart');
      expect(propsOf(restored[0]).source).toBe(source);
    }
  });

  it('round-trip qua source chứa ``` (fence 4 backtick) không vỡ', () => {
    const original: PartialBlock[] = [{ type: 'mermaid', props: { source: 'a ``` b' } }];

    const restored = importMarkdownToBlocks(exportBlocksToMarkdown(original));

    expect(restored).toHaveLength(1);
    expect(restored[0].type).toBe('mermaid');
    expect(propsOf(restored[0]).source).toBe('a ``` b');
  });

  it('block thường round-trip nguyên vẹn về loại và nội dung', () => {
    const original: PartialBlock[] = [
      { type: 'heading', props: { level: 1 }, content: 'Tiêu đề' },
      { type: 'paragraph', content: 'Đoạn văn thường' },
      { type: 'bulletListItem', content: 'Mục một' },
    ];

    const markdown = exportBlocksToMarkdown(original);
    const restored = importMarkdownToBlocks(markdown);

    expect(restored.map((b) => b.type)).toEqual(['heading', 'paragraph', 'bulletListItem']);
    expect(restored.map(textOf)).toEqual(['Tiêu đề', 'Đoạn văn thường', 'Mục một']);
    expect(exportBlocksToMarkdown(restored)).toBe(markdown);
  });

  // [characterization] — mất mát ĐÃ BIẾT, ghim lại chứ không che giấu.
  // Đã đo: khi export, `<pre>` bị BlockNote đẩy ra cấp gốc thay vì thụt lề theo
  // list cha (hành vi sẵn có cho MỌI code block, kể cả `codeBlock` mặc định — không
  // phải do custom block gây ra). Hệ quả: round-trip của mermaid LỒNG trong list làm
  // mất quan hệ cha-con — block quay về nằm ở cấp gốc.
  // Bản thân chiều import KHÔNG mất gì (test "chuyển cả fence mermaid nằm trong
  // children" ở trên chứng minh nó đọc được fence lồng); mất mát nằm ở chiều export.
  it('[characterization] mermaid lồng trong list: round-trip làm block trồi lên cấp gốc', () => {
    const original: PartialBlock[] = [
      {
        type: 'bulletListItem',
        content: 'Mục cha',
        children: [{ type: 'mermaid', props: { source: 'graph TD; A-->B;' } }],
      },
    ];

    const restored = importMarkdownToBlocks(exportBlocksToMarkdown(original));

    // Nội dung KHÔNG mất, nhưng cấu trúc phẳng ra: 2 block cấp gốc thay vì 1 cha + 1 con.
    expect(restored.map((b) => b.type)).toEqual(['bulletListItem', 'mermaid']);
    expect(childrenOf(restored[0])).toHaveLength(0);
    expect(propsOf(restored[1]).source).toBe('graph TD; A-->B;');
  });
});
