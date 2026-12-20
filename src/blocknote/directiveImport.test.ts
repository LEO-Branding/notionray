import { describe, expect, it } from 'vitest';
import { foldDirectiveBlocks, isolateDirectiveLines } from './directiveImport';
import { importMarkdownToBlocks } from './markdownImport';
import { exportBlocksToMarkdown } from './markdownExport';

describe('isolateDirectiveLines', () => {
  it('chèn dòng trống quanh dòng ::: để parser không gộp vào đoạn kề', () => {
    expect(isolateDirectiveLines(':::callout{tone=warn}\nCẩn thận\n:::\nSau'))
      .toBe(':::callout{tone=warn}\n\nCẩn thận\n\n:::\n\nSau');
  });

  it('không nhân đôi dòng trống đã có; hai dòng ::: liền nhau', () => {
    expect(isolateDirectiveLines('A\n\n::::columns\n:::column\nx'))
      .toBe('A\n\n::::columns\n\n:::column\n\nx');
  });

  it('bỏ qua ::: nằm trong code fence ``` và ~~~', () => {
    const md = '```txt\n:::callout\n```\n~~~\n:::\n~~~\n:::';
    // `:::` cuối nằm ngoài fence nên VẪN được tách: thêm dòng trống trước.
    expect(isolateDirectiveLines(md)).toBe('```txt\n:::callout\n```\n~~~\n:::\n~~~\n\n:::');
  });

  it('văn bản không có ::: → nguyên vẹn từng byte', () => {
    const md = '# T\n\nĐoạn a:b\n\n* x\n';
    expect(isolateDirectiveLines(md)).toBe(md);
  });

  it('fence đóng phải dài ≥ fence mở: ``` bên trong ```` không đóng, ::: sau đó vẫn được tách', () => {
    const md = '````\n```\n:::x\n````\n:::callout\nA';
    expect(isolateDirectiveLines(md)).toBe('````\n```\n:::x\n````\n\n:::callout\n\nA');
  });

  it('dòng ```json bên trong fence KHÔNG đóng fence: chỉ dấu fence + khoảng trắng mới là dòng đóng', () => {
    const md = '```\n```json\n:::x\n```\n:::callout\nA';
    expect(isolateDirectiveLines(md)).toBe('```\n```json\n:::x\n```\n\n:::callout\n\nA');
  });

  it('không nhân đôi dòng trống ĐÃ CÓ sau directive', () => {
    const md = ':::\n\nSau';
    expect(isolateDirectiveLines(md)).toBe(':::\n\nSau');
  });

  // Chỉ tách những dòng mà chiều nhập THẬT SỰ sẽ gấp. Bản đầu tách theo
  // `isDirectiveLine` (chỉ kiểm `:{3,}`), nên MỌI dòng bắt đầu bằng ≥3 dấu hai chấm
  // đều bị chèn dòng trống hai bên — kể cả cú pháp directive của hệ khác (`::: note`
  // kiểu pandoc) hay chữ của người dùng. Parser BlockNote gộp dòng liền kề thành MỘT
  // đoạn, nên đó là đổi bố cục đoạn ở nội dung không liên quan gì tới hợp đồng này.
  it('tên lạ giữa đoạn: giữ nguyên, không chèn dòng trống', () => {
    const md = 'dòng một\n::: chú thích\ndòng ba';
    expect(isolateDirectiveLines(md)).toBe(md);
  });

  it('dấu hai chấm không kèm tên hợp đồng: giữ nguyên từng byte', () => {
    const md = 'Cú pháp là:\n::::::: gì đó\ntiếp';
    expect(isolateDirectiveLines(md)).toBe(md);
  });

  it('tên directive của hệ khác (:::note kiểu pandoc) không bị tách', () => {
    const md = 'trước\n:::note\nsau';
    expect(isolateDirectiveLines(md)).toBe(md);
  });

  it('đuôi hỏng sau tên hợp đồng (thừa chữ ngoài [nhãn]{thuộc tính}) giữ nguyên', () => {
    const md = 'trước\n:::callout thừa chữ\nsau';
    expect(isolateDirectiveLines(md)).toBe(md);
  });

  it('markdown ngoài dùng ::: kiểu khác: ba dòng vẫn là MỘT đoạn sau khi nhập', () => {
    expect(importMarkdownToBlocks('dòng một\n::: chú thích\ndòng ba')).toHaveLength(1);
  });
});

const p = (text: string, id?: string) => ({ id, type: 'paragraph', content: [{ type: 'text', text, styles: {} }] });
type Blocks = Parameters<typeof foldDirectiveBlocks>[0];

describe('foldDirectiveBlocks', () => {
  it('callout: đoạn đầu thành inline content, tone theo thuộc tính, giữ id đánh dấu mở', () => {
    const ra = foldDirectiveBlocks([p(':::callout{tone=warn}', 'm1'), p('Thân'), p(':::')] as unknown as Blocks);
    expect(ra).toEqual([{ id: 'm1', type: 'callout', props: { tone: 'warn' }, content: [{ type: 'text', text: 'Thân', styles: {} }] }]);
  });

  // Nếu chỉ đoạn ĐẦU vào callout thì mọi khối khác trong thân bị
  // đẩy ra NGOÀI callout (hoặc thân trả về nguyên khi không có đoạn nào). Chiều xuất
  // lại lồng children của callout GIỮA đoạn thân và dòng đóng, nên nhập lại là đổi bố
  // cục im lặng mà `matMat` vẫn báo "không mất gì". Luật: mở/đóng khớp thì LUÔN có
  // callout; đoạn đầu là `content`, MỌI khối còn lại theo thứ tự là `children`.
  //
  // "Đoạn đầu" là đoạn văn ĐỨNG NGAY ĐẦU thân, không phải "đoạn
  // văn đầu tiên tìm thấy ở bất kỳ đâu trong thân". Chiều xuất luôn đặt đoạn thân ngay
  // sau dòng mở (`directiveExport.ts`), nên đối xứng đúng là chỉ nhận vị trí 0. Nếu
  // `findIndex` nhặt đoạn ở GIỮA thân làm `content`, tức nội dung nhảy lên TRƯỚC các
  // khối vốn đứng trước nó — đã đo trên markdown agent hay viết (`## Tiêu đề` rồi mới
  // đến chữ) và `matMat` vẫn báo "không mất gì".
  it('callout: tone lạ → info; thân KHÔNG mở đầu bằng đoạn văn → content rỗng, mọi khối giữ đúng thứ tự', () => {
    const ra = foldDirectiveBlocks([
      p(':::callout{tone=danger}'), { type: 'bulletListItem', content: [] }, p('Một'), p('Hai'), p(':::'),
    ] as unknown as Blocks);
    expect(ra).toHaveLength(1);
    expect(ra[0]).toMatchObject({
      type: 'callout',
      props: { tone: 'info' },
      content: [],
      children: [{ type: 'bulletListItem', content: [] }, p('Một'), p('Hai')],
    });
  });

  it('callout agent viết mở đầu bằng heading: nhập rồi xuất lại ra ĐÚNG chuỗi cũ, không đảo thứ tự', () => {
    const md = ':::callout{tone=info}\n\n## Tiêu đề\n\nNội dung\n\n:::\n';
    expect(exportBlocksToMarkdown(importMarkdownToBlocks(md))).toBe(md);
  });

  it('callout không có đoạn nào → callout content rỗng mang thân làm children, không bị xoá', () => {
    const ra = foldDirectiveBlocks([p(':::callout'), { type: 'bulletListItem', content: [] }, p(':::')] as unknown as Blocks);
    expect(ra).toEqual([{
      type: 'callout', props: { tone: 'info' }, content: [],
      children: [{ type: 'bulletListItem', content: [] }],
    }]);
  });

  it('callout hai đoạn: đoạn đầu là content, đoạn sau là children', () => {
    const ra = foldDirectiveBlocks([p(':::callout'), p('Một'), p('Hai'), p(':::')] as unknown as Blocks);
    expect(ra).toEqual([{
      type: 'callout', props: { tone: 'info' },
      content: [{ type: 'text', text: 'Một', styles: {} }],
      children: [p('Hai')],
    }]);
  });

  it('callout rỗng và callout chỉ có children sống qua vòng xuất → nhập', () => {
    type Blocks2 = Parameters<typeof exportBlocksToMarkdown>[0];
    const rong = [{ type: 'callout', props: { tone: 'info' }, content: [] }] as unknown as Blocks2;
    const raRong = importMarkdownToBlocks(exportBlocksToMarkdown(rong));
    expect(raRong.map((b) => b.type)).toEqual(['callout']);

    const coCon = [{
      type: 'callout', props: { tone: 'warn' }, content: [],
      children: [{ type: 'bulletListItem', content: [{ type: 'text', text: 'x', styles: {} }] }],
    }] as unknown as Blocks2;
    const raCon = importMarkdownToBlocks(exportBlocksToMarkdown(coCon));
    expect(raCon).toHaveLength(1);
    expect(raCon[0]).toMatchObject({ type: 'callout', props: { tone: 'warn' } });
    expect((raCon[0] as unknown as { children: { type: string }[] }).children.map((c) => c.type))
      .toEqual(['bulletListItem']);
  });

  it('toggle: nhãn thành tiêu đề, thân thành children; không nhãn → "Chi tiết"', () => {
    const ra = foldDirectiveBlocks([p(':::toggle[Xem thêm]', 't1'), p('c1'), p(':::'), p(':::toggle[]'), p(':::')] as unknown as Blocks);
    expect(ra[0]).toEqual({ id: 't1', type: 'toggleListItem', content: [{ type: 'text', text: 'Xem thêm', styles: {} }], children: [p('c1')] });
    expect(ra[1]).toMatchObject({ type: 'toggleListItem', content: [{ type: 'text', text: 'Chi tiết', styles: {} }], children: [] });
  });

  it('columns: hai cột → columnList; cột rỗng được một paragraph rỗng', () => {
    const ra = foldDirectiveBlocks([
      p('::::columns', 'cl'), p(':::column', 'c1'), p('Trái'), p(':::'), p(':::column', 'c2'), p(':::'), p('::::'),
    ] as unknown as Blocks);
    expect(ra).toEqual([{
      id: 'cl', type: 'columnList', children: [
        { id: 'c1', type: 'column', props: { width: 1 }, children: [p('Trái')] },
        { id: 'c2', type: 'column', props: { width: 1 }, children: [{ type: 'paragraph', content: [] }] },
      ],
    }]);
  });

  it('columns một cột → trải phẳng; column mồ côi → trải phẳng; block lạ trong columns đứng sau', () => {
    const ra = foldDirectiveBlocks([
      p('::::columns'), p(':::column'), p('Một'), p(':::'), p('Lạc'), p('::::'),
      p(':::column'), p('Mồ côi'), p(':::'),
    ] as unknown as Blocks);
    expect(ra).toEqual([p('Một'), p('Lạc'), p('Mồ côi')]);
  });

  it('dạng ba dấu của bài cũ (:::columns bao :::column) vẫn gấp đúng nhờ stack', () => {
    const ra = foldDirectiveBlocks([
      p(':::columns'), p(':::column'), p('A'), p(':::'), p(':::column'), p('B'), p(':::'), p(':::'),
    ] as unknown as Blocks);
    expect(ra).toHaveLength(1);
    expect(ra[0]).toMatchObject({ type: 'columnList' });
    expect((ra[0] as { children: unknown[] }).children).toHaveLength(2);
  });

  it('lồng: toggle trong cột, callout trong toggle', () => {
    const ra = foldDirectiveBlocks([
      p('::::columns'), p(':::column'), p(':::toggle[T]'), p(':::callout{tone=ok}'), p('x'), p(':::'), p(':::'), p(':::'),
      p(':::column'), p('B'), p(':::'), p('::::'),
    ] as unknown as Blocks);
    const cot1 = (ra[0] as { children: { children: unknown[] }[] }).children[0];
    expect(cot1.children[0]).toMatchObject({ type: 'toggleListItem', children: [{ type: 'callout', props: { tone: 'ok' } }] });
  });

  it('hỏng: không đóng, ::: lạc, tên lạ → giữ nguyên chữ, không ném', () => {
    const vao = [p(':::callout'), p('Thân không đóng'), p(':::spoiler'), p('x'), p(':::'), p(':::')] as unknown as Blocks;
    const ra = foldDirectiveBlocks(vao);
    // ':::spoiler' không phải directive → chữ; ':::' đầu tiên đóng callout (thân gồm cả
    // spoiler+x, là children của callout theo luật đối xứng); ':::' cuối lạc → chữ.
    expect(ra.map((b) => (b as { type: string }).type)).toEqual(['callout', 'paragraph']);
    expect((ra[0] as { children: { type: string }[] }).children.map((c) => c.type))
      .toEqual(['paragraph', 'paragraph']);
    expect(inlineTextOf(ra[1])).toBe(':::');
    const chiMo = foldDirectiveBlocks([p(':::toggle[a]'), p('b')] as unknown as Blocks);
    expect(chiMo).toEqual([p(':::toggle[a]'), p('b')]);
  });

  it('đệ quy vào children của block thường (directive trong list item)', () => {
    const ra = foldDirectiveBlocks([
      { type: 'bulletListItem', content: [], children: [p(':::callout'), p('x'), p(':::')] },
    ] as unknown as Blocks);
    expect((ra[0] as { children: { type: string }[] }).children[0].type).toBe('callout');
  });

  // Hai ca dưới khoá ĐÚNG MỘT thứ: lượt đệ quy cho marker mở không đóng KHÔNG quét lại
  // từ đầu (dùng lại `inner.items`) nên chi phí tuyến tính, và trần `DO_SAU_TOI_DA` chặn
  // tràn stack. Chúng KHÔNG khoá cache nào — thuật toán không có chỗ nào tra lại kết quả
  // cũ (xem docstring `parseSeq`); đừng đọc chúng như bằng chứng cho một cache.
  it('40 marker :::column liên tiếp không đóng → 40 paragraph nguyên văn, không quét lại bậc hai', () => {
    const vao = Array.from({ length: 40 }, () => p(':::column')) as unknown as Blocks;
    const bd = performance.now();
    const ra = foldDirectiveBlocks(vao);
    const ms = performance.now() - bd;
    expect(ra).toEqual(vao);
    expect(ms).toBeLessThan(200);
  });

  // 7000 marker mở = 70 KB `:::column` (`:::column\n` là 10 byte), lọt thoải mái dưới
  // trần thân 1 MB của `PUT /api/agent/pages/:id/content`. Bản cũ đệ quy theo từng marker
  // mở nên tràn stack (RangeError) từ khoảng 6000 → route trả 500. Trần độ sâu chặn
  // trước.
  it('7000 marker :::column liên tiếp không đóng → 7000 paragraph nguyên văn, không tràn stack', () => {
    const vao = Array.from({ length: 7000 }, () => p(':::column')) as unknown as Blocks;
    const bd = performance.now();
    const ra = foldDirectiveBlocks(vao);
    const ms = performance.now() - bd;
    expect(ra).toEqual(vao);
    expect(ms).toBeLessThan(2000);
  });

  it('lồng ĐÓNG ĐỦ sâu hơn trần: không ném, chữ trong cùng không mất', () => {
    const vao = [
      ...Array.from({ length: 70 }, () => p(':::column')),
      p('đáy'),
      ...Array.from({ length: 70 }, () => p(':::')),
    ] as unknown as Blocks;
    const ra = foldDirectiveBlocks(vao);
    expect(JSON.stringify(ra)).toContain('đáy');
  });

  it('columnList THẬT (không phải build từ directive) giữ nguyên hình, không trải phẳng column con', () => {
    const vao = [{
      type: 'columnList', children: [
        { id: 'c1', type: 'column', props: { width: 1 }, children: [p('A')] },
        { id: 'c2', type: 'column', props: { width: 1 }, children: [p('B')] },
      ],
    }] as unknown as Blocks;
    expect(foldDirectiveBlocks(vao)).toEqual(vao);
  });

  it('callout: paragraph thân có children → callout mang children đó', () => {
    const than = { ...p('Thân'), children: [p('con')] };
    const ra = foldDirectiveBlocks([p(':::callout', 'm1'), than, p(':::')] as unknown as Blocks);
    expect(ra[0]).toMatchObject({ type: 'callout', children: [p('con')] });
  });
});

function inlineTextOf(b: unknown): string {
  return ((b as { content: { text: string }[] }).content).map((x) => x.text).join('');
}

describe('importMarkdownToBlocks với directive', () => {
  it('markdown đúng hợp đồng → ba block đúng loại, không còn paragraph :::', () => {
    const md = ':::callout{tone=warn}\nCẩn thận **nhé**\n:::\n\n:::toggle[Xem thêm]\ncon 1\n\n* con 2\n:::\n\n::::columns\n:::column\nTrái\n:::\n:::column\n## Phải\n:::\n::::\n';
    const ra = importMarkdownToBlocks(md);
    expect(ra.map((b) => b.type)).toEqual(['callout', 'toggleListItem', 'columnList']);
    expect(ra[0]).toMatchObject({ props: { tone: 'warn' }, content: [{ text: 'Cẩn thận ' }, { text: 'nhé', styles: { bold: true } }] });
    expect(JSON.stringify(ra)).not.toContain(':::');
  });

  it('tiêu đề toggle có ngoặc vuông đi qua vòng xuất → nhập không đổi', () => {
    type Blocks2 = Parameters<typeof exportBlocksToMarkdown>[0];
    const vao = [{
      type: 'toggleListItem', content: [{ type: 'text', text: 'Ghi chú [nháp]', styles: {} }],
      children: [{ type: 'paragraph', content: [{ type: 'text', text: 'c', styles: {} }] }],
    }] as unknown as Blocks2;
    const md = exportBlocksToMarkdown(vao);
    expect(md).toBe(':::toggle[Ghi chú \\[nháp\\]]\n\nc\n\n:::\n');
    const ra = importMarkdownToBlocks(md);
    expect(ra[0]).toMatchObject({
      type: 'toggleListItem', content: [{ type: 'text', text: 'Ghi chú [nháp]' }],
    });
  });

  // Nhãn kết thúc bằng dấu chéo ngược (đường dẫn Windows là ca thật) — nếu
  // `escapeLabel` không escape chính dấu chéo thì `C:\` xuất ra `[C:\]`, parser markdown
  // đọc `\]` là ngoặc ĐƯỢC escape nên nhãn mất ký tự cuối (đã đo: nhập lại ra `C:`), và
  // blog cũng cắt nhãn sai vì thiếu `]` đóng.
  it('tiêu đề toggle kết thúc bằng dấu chéo ngược đi qua vòng xuất → nhập không mất ký tự', () => {
    type Blocks3 = Parameters<typeof exportBlocksToMarkdown>[0];
    const bs = String.fromCharCode(92);
    for (const title of ['C:' + bs, 'D:' + bs + 'tmp' + bs, 'a' + bs + 'b', 'a]b']) {
      const md = exportBlocksToMarkdown([{
        type: 'toggleListItem', content: [{ type: 'text', text: title, styles: {} }],
        children: [{ type: 'paragraph', content: [{ type: 'text', text: 'c', styles: {} }] }],
      }] as unknown as Blocks3);
      expect(inlineTextOf(importMarkdownToBlocks(md)[0])).toBe(title);
    }
  });

  it('::: trong code fence là chữ của code, không bị gấp', () => {
    const ra = importMarkdownToBlocks('```txt\n:::callout\n```\n');
    expect(ra).toHaveLength(1);
    expect(ra[0].type).toBe('codeBlock');
  });
});
