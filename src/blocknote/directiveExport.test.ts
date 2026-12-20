import { describe, expect, it } from 'vitest';
import { exportBlocksToMarkdown } from './markdownExport';
import { expandDirectiveBlocks, inlineText } from './directiveExport';
import { DIRECTIVE_NAMES, type DirectiveName } from './directiveMarker';
import { importMarkdownToBlocks } from './markdownImport';

type Blocks = Parameters<typeof exportBlocksToMarkdown>[0];
const t = (text: string) => [{ type: 'text', text, styles: {} }];

/** Chỉ loại + lồng nhau, bỏ mọi nội dung: đủ để so hình trước và sau round-trip. */
type Cay = { type: string; con: Cay[] };
function cay(blocks: unknown[]): Cay[] {
  return blocks.map((b) => {
    const x = (b ?? {}) as { type?: string; children?: unknown };
    return { type: x.type ?? '?', con: cay(Array.isArray(x.children) ? x.children : []) };
  });
}

describe('xuất directive', () => {
  it('callout → :::callout{tone=…} bao một đoạn văn giữ định dạng inline, KHÔNG còn blockquote', () => {
    const md = exportBlocksToMarkdown([
      { type: 'callout', props: { tone: 'warn' }, content: [
        { type: 'text', text: 'Cẩn thận ', styles: {} },
        { type: 'text', text: 'nhé', styles: { bold: true } },
      ] },
    ] as unknown as Blocks);
    expect(md).toBe(':::callout{tone=warn}\n\nCẩn thận **nhé**\n\n:::\n');
  });

  it('callout tone mặc định vẫn phát tone=info tường minh', () => {
    const md = exportBlocksToMarkdown([{ type: 'callout', content: 'x' }] as unknown as Blocks);
    expect(md).toBe(':::callout{tone=info}\n\nx\n\n:::\n');
  });

  // Chiều NHẬP đã lọc tone qua `CALLOUT_TONES` (`toneFromAttrs`), chiều xuất thì chỉ
  // kiểm `typeof === 'string'` nên tone rác đi thẳng ra markdown: blog nhận một tone
  // không có trong hợp đồng, còn nhập lại về `info` — hai đầu render khác nhau từ cùng
  // một tài liệu. Lọc ở cả hai chiều thì `tone` luôn là `CalloutTone`.
  it('tone ngoài CALLOUT_TONES → phát info, đối xứng với chiều nhập', () => {
    const md = exportBlocksToMarkdown([
      { type: 'callout', props: { tone: 'danger' }, content: 'x' },
    ] as unknown as Blocks);
    expect(md).toBe(':::callout{tone=info}\n\nx\n\n:::\n');
  });

  it('toggle → :::toggle[tiêu đề thuần] + con ở cấp gốc (không còn bullet `* `)', () => {
    const md = exportBlocksToMarkdown([
      { type: 'toggleListItem', content: [
        { type: 'text', text: 'Xem ', styles: {} }, { type: 'text', text: 'thêm', styles: { italic: true } },
      ], children: [
        { type: 'paragraph', content: t('con 1') },
        { type: 'bulletListItem', content: t('con 2') },
      ] },
    ] as unknown as Blocks);
    expect(md).toBe(':::toggle[Xem thêm]\n\ncon 1\n\n* con 2\n\n:::\n');
  });

  it('toggle không tiêu đề → :::toggle[] (blog tự điền "Chi tiết")', () => {
    const md = exportBlocksToMarkdown([
      { type: 'toggleListItem', content: [], children: [{ type: 'paragraph', content: t('c') }] },
    ] as unknown as Blocks);
    expect(md).toBe(':::toggle[]\n\nc\n\n:::\n');
  });

  it('hai cột → ::::columns BỐN dấu bao :::column BA dấu', () => {
    const md = exportBlocksToMarkdown([
      { type: 'columnList', children: [
        { type: 'column', props: { width: 1 }, children: [{ type: 'paragraph', content: t('Trái') }] },
        { type: 'column', props: { width: 1 }, children: [{ type: 'heading', props: { level: 2 }, content: t('Phải') }] },
      ] },
    ] as unknown as Blocks);
    expect(md).toBe('::::columns\n\n:::column\n\nTrái\n\n:::\n\n:::column\n\n## Phải\n\n:::\n\n::::\n');
  });

  // Số dấu tính TỪ DƯỚI LÊN: directive lá dùng 3 dấu, mỗi cấp bao ngoài cộng 1.
  // Bắt buộc theo hợp đồng với blog — `remark-directive` phía blog chỉ nhận directive
  // lồng khi vỏ NGOÀI nhiều dấu hơn ruột, cả loạt 3 dấu làm blog in nguyên chữ `:::`.
  const LONG = [
    { type: 'columnList', children: [
      { type: 'column', props: { width: 1 }, children: [{ type: 'callout', props: { tone: 'ok' }, content: 'a' }] },
      { type: 'column', props: { width: 1 }, children: [
        { type: 'toggleListItem', content: t('Ngoài'), children: [{ type: 'toggleListItem', content: t('Trong'), children: [{ type: 'paragraph', content: t('sâu') }] }] },
      ] },
    ] },
  ] as unknown as Blocks;

  it('lồng: mỗi cấp bao ngoài nhiều hơn ruột một dấu, mỗi cột tính riêng theo ruột của nó', () => {
    expect(exportBlocksToMarkdown(LONG)).toBe(
      '::::::columns\n\n::::column\n\n:::callout{tone=ok}\n\na\n\n:::\n\n::::\n\n:::::column\n\n' +
      '::::toggle[Ngoài]\n\n:::toggle[Trong]\n\nsâu\n\n:::\n\n::::\n\n:::::\n\n::::::\n',
    );
  });

  it('lồng: xuất rồi nhập lại ra đúng hình cũ (loại + lồng nhau)', () => {
    expect(cay(importMarkdownToBlocks(exportBlocksToMarkdown(LONG)))).toEqual(cay(LONG as unknown as unknown[]));
  });

  it('callout trong callout: vỏ ngoài bốn dấu, ruột ba dấu', () => {
    const md = exportBlocksToMarkdown([
      { type: 'callout', props: { tone: 'info' }, content: 'ngoài', children: [
        { type: 'callout', props: { tone: 'warn' }, content: 'trong' },
      ] },
    ] as unknown as Blocks);
    expect(md).toBe('::::callout{tone=info}\n\nngoài\n\n:::callout{tone=warn}\n\ntrong\n\n:::\n\n::::\n');
  });

  it('cột giữ bề rộng qua {width=…}; bề rộng 1 không phát thuộc tính', () => {
    const vao = [
      { type: 'columnList', children: [
        { type: 'column', props: { width: 2 }, children: [{ type: 'paragraph', content: t('A') }] },
        { type: 'column', props: { width: 0.5 }, children: [{ type: 'paragraph', content: t('B') }] },
        { type: 'column', props: { width: 1 }, children: [{ type: 'paragraph', content: t('C') }] },
      ] },
    ] as unknown as Blocks;
    const md = exportBlocksToMarkdown(vao);
    expect(md).toBe(
      '::::columns\n\n:::column{width=2}\n\nA\n\n:::\n\n:::column{width=0.5}\n\nB\n\n:::\n\n' +
      ':::column\n\nC\n\n:::\n\n::::\n',
    );
    const ra = importMarkdownToBlocks(md);
    const cot = (ra[0] as unknown as { children: { props: { width: number } }[] }).children;
    expect(cot.map((c) => c.props.width)).toEqual([2, 0.5, 1]);
  });

  // `columnList` MỘT cột không phải bố cục cột: `fixColumnList` của xl-multi-column
  // dọn nó ở editor sống, và chiều NHẬP cũng cố ý trải phẳng (`cols.length >= 2` mới
  // dựng `columnList`). Chiều xuất từng vẫn phát vỏ `::::columns`, nên vòng xuất →
  // nhập biến bố cục thành đoạn văn phẳng mà `matMat` không thấy gì — callout/cột đã
  // được gỡ khỏi `LOAI_MAT_MAT`. Không phát vỏ thì hai chiều gặp nhau.
  it('columnList một cột: phát thẳng nội dung cột, không vỏ ::::columns', () => {
    const md = exportBlocksToMarkdown([
      { type: 'columnList', children: [
        { type: 'column', props: { width: 1 }, children: [{ type: 'paragraph', content: t('một') }] },
      ] },
    ] as unknown as Blocks);
    expect(md).toBe('một\n');
  });

  it('columnList một cột: xuất rồi nhập lại ra đúng thứ đã xuất (idempotent)', () => {
    const vao = [
      { type: 'columnList', children: [
        { type: 'column', props: { width: 2 }, children: [
          { type: 'heading', props: { level: 2 }, content: t('Tiêu đề') },
          { type: 'paragraph', content: t('thân') },
        ] },
      ] },
    ] as unknown as Blocks;
    const md = exportBlocksToMarkdown(vao);
    expect(cay(importMarkdownToBlocks(md))).toEqual([
      { type: 'heading', con: [] }, { type: 'paragraph', con: [] },
    ]);
    expect(exportBlocksToMarkdown(importMarkdownToBlocks(md) as unknown as Blocks)).toBe(md);
  });

  // Bỏ vỏ cũng bỏ luôn một cấp lồng: directive bên trong cột đơn tụt về số dấu của
  // chính nó, không được giữ số dấu của cái vỏ đã biến mất.
  it('columnList một cột: directive bên trong về đúng ba dấu', () => {
    const md = exportBlocksToMarkdown([
      { type: 'columnList', children: [
        { type: 'column', props: { width: 1 }, children: [{ type: 'callout', props: { tone: 'ok' }, content: 'a' }] },
      ] },
    ] as unknown as Blocks);
    expect(md).toBe(':::callout{tone=ok}\n\na\n\n:::\n');
  });

  it('con KHÔNG phải column trong columnList đi thẳng, không bị bọc marker cột', () => {
    const md = exportBlocksToMarkdown([
      { type: 'columnList', children: [
        { type: 'column', props: { width: 1 }, children: [{ type: 'paragraph', content: t('A') }] },
        { type: 'paragraph', content: t('lạc') },
      ] },
    ] as unknown as Blocks);
    expect(md).toBe('::::columns\n\n:::column\n\nA\n\n:::\n\nlạc\n\n::::\n');
  });

  it('block thường và mermaid không đổi; mảng vào không bị sửa tại chỗ', () => {
    const vao = [
      { type: 'paragraph', content: t('Xin chào') },
      { type: 'mermaid', props: { source: 'graph TD;' } },
    ] as unknown as Blocks;
    const snapshot = JSON.stringify(vao);
    expect(exportBlocksToMarkdown(vao)).toBe('Xin chào\n\n```mermaid\ngraph TD;\n```\n');
    expect(JSON.stringify(vao)).toBe(snapshot);
  });

  // Đoạn đánh dấu KHÔNG mang id của block gốc. Bản đầu có truyền (theo khuôn
  // `convertCustomFences`) nhưng `blocksToMarkdownLossy` không ghi id vào markdown, nên
  // id đó chưa bao giờ tới được chiều nhập — chiều nhập dùng id do parser cấp. Ca này
  // khoá chính giả định đó: nếu một bản @blocknote/core sau này bắt đầu ghi id ra
  // markdown, nó đỏ và ta biết phải xem lại.
  it('id của block gốc không lọt vào markdown, có hay không id đều ra cùng chuỗi', () => {
    const than = { props: { tone: 'ok' }, content: 'x', children: [{ type: 'paragraph', content: t('con') }] };
    const coId = exportBlocksToMarkdown([{ id: 'c1', type: 'callout', ...than }] as unknown as Blocks);
    expect(coId).toBe(exportBlocksToMarkdown([{ type: 'callout', ...than }] as unknown as Blocks));
    expect(coId).not.toContain('c1');
  });

  it('expandDirectiveBlocks trả đoạn đánh dấu không id', () => {
    const ra = expandDirectiveBlocks([{ id: 'c1', type: 'callout', content: 'x' }] as unknown as Blocks);
    expect(ra[0]).toEqual({ type: 'paragraph', content: [{ type: 'text', text: ':::callout{tone=info}', styles: {} }] });
  });

  // Hai chiều nối với nhau qua `DIRECTIVE_NAMES` nhưng tsc KHÔNG thấy chỗ nối đó.
  // Chiều nhập được cưỡng chế mạnh (switch trên `DirectiveName`, không `default`, trả
  // giá trị → thêm hoặc xoá một tên đều ra TS2366), còn chiều xuất switch trên
  // `b.type` — chuỗi tự do, có `default`. Hai miền không map 1-1 (`DirectiveName` với
  // block type của schema) nên không nối được bằng kiểu; `satisfies` dưới đây bắt tsc
  // đòi một mẫu cho MỌI tên, và mỗi mẫu phải đi trọn vòng xuất → nhập.
  type Mau = { blocks: unknown[]; hinh: Cay[] };
  const MAU_THEO_TEN = {
    callout: {
      blocks: [{ type: 'callout', props: { tone: 'ok' }, content: 'a' }],
      hinh: [{ type: 'callout', con: [] }],
    },
    toggle: {
      blocks: [{ type: 'toggleListItem', content: t('T'), children: [{ type: 'paragraph', content: t('c') }] }],
      hinh: [{ type: 'toggleListItem', con: [{ type: 'paragraph', con: [] }] }],
    },
    columns: {
      blocks: [{ type: 'columnList', children: [
        { type: 'column', props: { width: 1 }, children: [{ type: 'paragraph', content: t('A') }] },
        { type: 'column', props: { width: 1 }, children: [{ type: 'paragraph', content: t('B') }] },
      ] }],
      hinh: [{ type: 'columnList', con: [
        { type: 'column', con: [{ type: 'paragraph', con: [] }] },
        { type: 'column', con: [{ type: 'paragraph', con: [] }] },
      ] }],
    },
    // `column` không đứng một mình được (chiều nhập trải phẳng `column` mồ côi), nên mẫu
    // của nó là cột BÊN TRONG một columnList — ca này khoá dòng `:::column` ba dấu.
    column: {
      blocks: [{ type: 'columnList', children: [
        { type: 'column', props: { width: 1 }, children: [{ type: 'paragraph', content: t('A') }] },
        { type: 'column', props: { width: 1 }, children: [{ type: 'paragraph', content: t('B') }] },
      ] }],
      hinh: [{ type: 'columnList', con: [
        { type: 'column', con: [{ type: 'paragraph', con: [] }] },
        { type: 'column', con: [{ type: 'paragraph', con: [] }] },
      ] }],
    },
  } satisfies Record<DirectiveName, Mau>;

  for (const ten of DIRECTIVE_NAMES) {
    it(`hợp đồng: marker \`${ten}\` được phát ra và chiều nhập đọc lại đúng hình`, () => {
      const { blocks, hinh } = MAU_THEO_TEN[ten];
      const md = exportBlocksToMarkdown(blocks as Blocks);
      // `\b` để `::::columns` không tính là marker của tên `column`.
      expect(md).toMatch(new RegExp(String.raw`^:{3,}${ten}\b`, 'm'));
      expect(cay(importMarkdownToBlocks(md))).toEqual(hinh);
    });
  }

  it('inlineText: chuỗi, mảng text, pageLink không chữ, link lồng content', () => {
    expect(inlineText('a')).toBe('a');
    expect(inlineText([{ type: 'text', text: 'a', styles: {} }, { type: 'pageLink', props: { pageId: 'p' } }])).toBe('a');
    expect(inlineText([{ type: 'link', href: 'x', content: [{ type: 'text', text: 'b', styles: {} }] }])).toBe('b');
  });
});
