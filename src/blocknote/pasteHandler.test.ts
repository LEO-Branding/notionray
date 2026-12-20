import { describe, expect, it, vi } from 'vitest';
import { BlockNoteEditor } from '@blocknote/core';
import { schema } from './schema';
import { normalizeHeadingLevels, normalizeNewlines, pasteHandler } from './pasteHandler';
import { NOTION_CLIPBOARD_HTML, NOTION_CLIPBOARD_TEXT } from '../test/notionClipboardFixture';
import type { PartialBlock } from './schema';

const parseEditor = BlockNoteEditor.create({ schema });

function typesOf(blocks: PartialBlock[]): string[] {
  return blocks.map((block) => block.type ?? 'paragraph');
}

function textOf(block: PartialBlock): string {
  const content = block.content;
  if (!Array.isArray(content)) return '';
  return (content as Array<{ text?: string }>).map((node) => node.text ?? '').join('');
}

describe('[characterization] CRLF làm hỏng parser markdown của BlockNote', () => {
  // Ghim GỐC RỄ, không phải triệu chứng. `markdownToHtml.ts` cắt dòng bằng
  // `split("\n")` và không gỡ `\r`, nên mỗi dòng còn `\r` ở đuôi. Trong regex JS,
  // `\r` LÀ line terminator: `.` không khớp nó và `$` (không cờ `m`) chỉ khớp cuối
  // chuỗi — nên mọi luật block-level neo bằng `(.*)$` (mở code fence, list item)
  // đều trượt. Dòng CUỐI là dòng duy nhất không có `\r` nên là dòng duy nhất đúng.
  //
  // Test này CỐ Ý khẳng định hành vi SAI của thư viện: nếu upstream vá CRLF thì nó
  // đỏ, và đó là tín hiệu đúng để bỏ lớp chuẩn hoá của ta đi.
  it('fence và mọi list item TRỪ dòng cuối đều rơi về paragraph', () => {
    const blocks = parseEditor.tryParseMarkdownToBlocks(NOTION_CLIPBOARD_TEXT);

    expect(typesOf(blocks)).not.toContain('codeBlock');
    // "- RDP ❌" (có `\r` ở đuôi) thành paragraph giữ nguyên dấu gạch đầu dòng...
    expect(blocks.some((b) => b.type !== 'bulletListItem' && textOf(b).includes('- RDP'))).toBe(
      true,
    );
    // ...trong khi "- noVNC ❌" (dòng cuối, KHÔNG có `\r`) lại thành bullet đúng.
    expect(
      blocks.some((b) => b.type === 'bulletListItem' && textOf(b).includes('noVNC')),
    ).toBe(true);
  });
});
// GHI CHÚ (không test được vì `isMarkdown` không nằm trong export công khai của
// @blocknote/core): `detectMarkdown.ts` CÓ dùng `\r?` trong các regex nên nó
// KHÔNG gãy vì CRLF — `isMarkdown(NOTION_CLIPBOARD_TEXT)` trả `true`. Hệ quả là
// `defaultPasteHandler` vẫn ưu tiên `text/plain` và BỎ QUA `text/html` sạch của
// Notion, nên bug này không thể tự khỏi bằng đường HTML.

describe('normalizeNewlines', () => {
  it('đưa CRLF và CR đơn lẻ về LF, giữ nguyên LF sẵn có', () => {
    expect(normalizeNewlines('a\r\nb\rc\nd')).toBe('a\nb\nc\nd');
  });

  it('sau khi chuẩn hoá, đúng payload Notion ra heading + codeBlock + 2 bullet', () => {
    const blocks = parseEditor.tryParseMarkdownToBlocks(normalizeNewlines(NOTION_CLIPBOARD_TEXT));

    expect(typesOf(blocks)).toEqual([
      'heading',
      'codeBlock',
      'paragraph',
      'bulletListItem',
      'bulletListItem',
    ]);
    const codeBlock = blocks[1];
    expect((codeBlock.props as { language?: string }).language).toBe('powershell');
    expect(textOf(codeBlock)).toBe('The referenced account is currently locked out');
    expect(textOf(blocks[3])).toBe('RDP ❌');
    expect(textOf(blocks[4])).toBe('noVNC ❌');
  });
});

describe('normalizeHeadingLevels', () => {
  /** Lấy danh sách thẻ heading theo đúng thứ tự xuất hiện. */
  function headingTags(html: string): string[] {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return Array.from(doc.body.querySelectorAll('h1,h2,h3,h4,h5,h6')).map((el) =>
      el.tagName.toLowerCase(),
    );
  }

  it('neo cấp nông nhất về h2 để h1 luôn thuộc về tiêu đề trang', () => {
    expect(headingTags(normalizeHeadingLevels('<h1>một</h1>'))).toEqual(['h2']);
  });

  it('giữ nguyên thứ bậc tương đối khi dịch xuống', () => {
    const html = '<h1>a</h1><h2>b</h2><h3>c</h3>';

    expect(headingTags(normalizeHeadingLevels(html))).toEqual(['h2', 'h3', 'h4']);
  });

  it('nén khoảng trống giữa các cấp có mặt', () => {
    // Nguồn nhảy cóc h1 -> h4 (không có h2/h3) thì hai cấp đó phải thành liền kề.
    const html = '<h1>a</h1><h4>b</h4>';

    expect(headingTags(normalizeHeadingLevels(html))).toEqual(['h2', 'h3']);
  });

  it('trả về NGUYÊN VĂN khi ánh xạ không đổi gì', () => {
    // Quan trọng: không round-trip qua DOMParser ở ca này, vì mọi lần serialize
    // lại đều có thể đổi HTML (thứ tự attribute, thẻ tự đóng) mà không đem lại
    // lợi ích nào — nội dung dán phải tới BlockNote càng nguyên vẹn càng tốt.
    const html = '<h2>a</h2><p>x</p><h3>b</h3>';

    expect(normalizeHeadingLevels(html)).toBe(html);
  });

  it('HTML không có heading nào thì trả nguyên văn', () => {
    const html = '<p>chỉ có đoạn văn</p>';

    expect(normalizeHeadingLevels(html)).toBe(html);
  });

  it('đủ 6 cấp thì neo về h1 thay vì đẩy tràn quá h6', () => {
    const html = '<h1>1</h1><h2>2</h2><h3>3</h3><h4>4</h4><h5>5</h5><h6>6</h6>';

    // Neo về 2 sẽ cần tới cấp 7 — không tồn tại. Giữ nguyên còn hơn gộp hai cấp
    // sâu nhất làm một (mất thông tin thứ bậc).
    expect(headingTags(normalizeHeadingLevels(html))).toEqual([
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
    ]);
  });

  it('giữ nguyên thuộc tính và inline content của heading', () => {
    const html = '<h1 data-section-id="eco5ec">Khả năng 1 — <code>TermService</code></h1>';

    const out = normalizeHeadingLevels(html);

    expect(out).toContain('data-section-id="eco5ec"');
    expect(out).toContain('<code>TermService</code>');
    expect(headingTags(out)).toEqual(['h2']);
  });

  it('đổi cả heading LỒNG bên trong heading khác', () => {
    // Parser KHÔNG tự đóng <h1> khi gặp heading khác nếu current node là <div>,
    // nên cây này dựng được từ HTML thật. Cấp lồng vẫn được tính vào tập cấp có
    // mặt (chiếm một thứ hạng), nên nó BẮT BUỘC phải được áp ánh xạ — nếu không
    // tài liệu ra vừa sai cấp vừa không nén.
    const html = '<h1>A<div><h5>B</h5></div></h1><h3>C</h3>';

    // Tập cấp {1,3,5} -> {2,3,4}: h1->h2, h5->h4, h3->h3.
    expect(headingTags(normalizeHeadingLevels(html))).toEqual(['h2', 'h4', 'h3']);
  });

  it('giữ nguyên comment đứng TRƯỚC nội dung', () => {
    // `isNotionHTML()` của BlockNote nhận diện Notion bằng comment
    // `<!-- notionvc: ... -->` để KHÔNG gộp whitespace (Notion dùng `\n` trong
    // text node làm hard break). Nuốt mất comment đó là mất sạch hard break của
    // cú dán, im lặng — đúng lớp bug mà file này sinh ra để chữa.
    const html = '<!-- notionvc: abc --><h1>A</h1><h3>B</h3>';

    expect(normalizeHeadingLevels(html)).toContain('notionvc: abc');
  });

  it('không nuốt nội dung Notion thật khi chuẩn hoá', () => {
    const out = normalizeHeadingLevels(NOTION_CLIPBOARD_HTML);

    expect(out).toContain('notionvc');
    expect(out).toContain('The referenced account is currently locked out');
  });

  it('không đụng tới phần còn lại của tài liệu', () => {
    const html = '<h1>a</h1><pre><code>giữ nguyên</code></pre><ul><li>x</li></ul>';

    const doc = new DOMParser().parseFromString(normalizeHeadingLevels(html), 'text/html');

    expect(doc.querySelector('pre code')?.textContent).toBe('giữ nguyên');
    expect(doc.querySelectorAll('ul li')).toHaveLength(1);
  });
});

describe('pasteHandler', () => {
  // Editor giả: chỉ cần đúng bề mặt mà pasteHandler chạm tới. Dùng object thật
  // (không mock cả BlockNoteEditor) để kiểm được cả việc KHÔI PHỤC method.
  function fakeEditor() {
    const calls: string[] = [];
    const proto = {
      pasteMarkdown(markdown: string) {
        calls.push(markdown);
      },
      pasteText(text: string) {
        calls.push(`pasteText:${text}`);
        return true;
      },
      pasteHTML(html: string, raw = false) {
        calls.push(`pasteHTML${raw ? ':raw' : ''}:${html}`);
      },
    };
    // `doc` là một object bất kỳ so sánh bằng THAM CHIẾU, đúng như ProseMirror:
    // doc là immutable, mỗi transaction sinh doc mới, nên "cùng tham chiếu" là
    // định nghĩa chính xác của "tài liệu không đổi".
    let doc: object = {};
    const editor = Object.create(proto) as {
      pasteMarkdown(md: string): void;
      pasteHTML(html: string, raw?: boolean): void;
      __setDoc(next: object): void;
    };
    Object.defineProperty(editor, 'prosemirrorView', {
      get: () => ({ state: { doc } }),
    });
    editor.__setDoc = (next: object) => {
      doc = next;
    };
    return { editor, calls, proto };
  }

  /** ClipboardEvent tối giản chạy được trong jsdom (constructor thật cần DataTransfer). */
  function clipboardEvent(data: Record<string, string>): ClipboardEvent {
    const event = new Event('paste') as ClipboardEvent;
    Object.defineProperty(event, 'clipboardData', {
      value: { getData: (type: string) => data[type] ?? '' },
    });
    return event;
  }

  it('markdown CRLF đi qua defaultPasteHandler được chuẩn hoá trước khi parse', () => {
    const { editor, calls } = fakeEditor();

    const handled = pasteHandler({
      event: new Event('paste') as ClipboardEvent,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      editor: editor as any,
      defaultPasteHandler: () => {
        editor.pasteMarkdown(NOTION_CLIPBOARD_TEXT);
        return true;
      },
    });

    expect(handled).toBe(true);
    expect(calls).toEqual([normalizeNewlines(NOTION_CLIPBOARD_TEXT)]);
    expect(calls[0]).not.toContain('\r');
  });

  it('trả method gốc về sau khi xử lý xong — không rò rỉ bản vá ra ngoài lần dán', () => {
    const { editor, calls, proto } = fakeEditor();

    pasteHandler({
      event: new Event('paste') as ClipboardEvent,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      editor: editor as any,
      defaultPasteHandler: () => true,
    });

    // Gọi NGOÀI phạm vi paste: phải là hành vi gốc, không còn chuẩn hoá.
    editor.pasteMarkdown('a\r\nb');
    expect(calls).toEqual(['a\r\nb']);
    expect(editor.pasteMarkdown).toBe(proto.pasteMarkdown);
  });

  it('defaultPasteHandler ném lỗi thì method gốc VẪN được trả về', () => {
    // Không có `finally` thì một lần dán lỗi sẽ để lại bản vá vĩnh viễn trên
    // editor — loại rò rỉ chỉ lộ ra ở lần dán sau, rất khó truy.
    const { editor, proto } = fakeEditor();
    const boom = new Error('vỡ giữa chừng');

    expect(() =>
      pasteHandler({
        event: new Event('paste') as ClipboardEvent,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        editor: editor as any,
        defaultPasteHandler: () => {
          throw boom;
        },
      }),
    ).toThrow(boom);

    expect(editor.pasteMarkdown).toBe(proto.pasteMarkdown);
    // CẢ HAI bản vá phải được gỡ, không chỉ bản vá đầu — `finally` phủ sẵn cả
    // hai nhưng không có assertion nào canh bản vá thứ hai ở ca ném lỗi.
    expect(editor.pasteHTML).toBe(proto.pasteHTML);
  });

  it('tắt ưu tiên markdown để text/html của nguồn giàu cấu trúc được dùng', () => {
    // Ghim đúng tham số truyền xuống thư viện. Đây là chỗ DUY NHẤT trong app
    // quyết định markdown hay HTML thắng, nên đảo cờ này mà không ai biết là đổi
    // hành vi dán của toàn bộ ứng dụng.
    const { editor } = fakeEditor();
    const defaultPasteHandler = vi.fn(() => true);

    pasteHandler({
      event: new Event('paste') as ClipboardEvent,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      editor: editor as any,
      defaultPasteHandler,
    });

    expect(defaultPasteHandler).toHaveBeenCalledWith({ prioritizeMarkdownOverHTML: false });
  });

  it('thư viện báo ĐÃ XỬ LÝ mà tài liệu không đổi thì dán lại bằng text thô', () => {
    // `ExportManager.pasteHTML` kết thúc bằng `n && view?.pasteHTML(n)`: HTML
    // parse ra rỗng thì KHÔNG LÀM GÌ, không lỗi, không fallback — mà
    // `handleDOMEvents.paste` đã `preventDefault()` từ đầu nên trình duyệt cũng
    // không dán hộ. Người dùng bấm Ctrl+V và không có gì xuất hiện.
    // Đảo `prioritizeMarkdownOverHTML: false` đưa PHẦN LỚN cú dán vào đúng nhánh
    // đó, nên lớp này là chỗ duy nhất bịt được.
    const { editor, calls } = fakeEditor();

    const handled = pasteHandler({
      event: clipboardEvent({ 'text/plain': 'nội dung cần giữ' }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      editor: editor as any,
      defaultPasteHandler: () => true,
    });

    expect(handled).toBe(true);
    expect(calls).toEqual(['pasteText:nội dung cần giữ']);
  });

  it('tài liệu CÓ đổi thì không dán chồng thêm lần nữa', () => {
    // Lưới an toàn phải im lặng tuyệt đối ở đường thành công, nếu không mỗi cú
    // dán sẽ ra nội dung hai lần.
    const { editor, calls } = fakeEditor();

    pasteHandler({
      event: clipboardEvent({ 'text/plain': 'không được dùng tới' }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      editor: editor as any,
      defaultPasteHandler: () => {
        editor.__setDoc({});
        return true;
      },
    });

    expect(calls).toEqual([]);
  });

  it('thư viện trả false (chưa xử lý) thì KHÔNG can thiệp, để handler khác lo', () => {
    const { editor, calls } = fakeEditor();

    const handled = pasteHandler({
      event: clipboardEvent({ 'text/plain': 'để dành' }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      editor: editor as any,
      defaultPasteHandler: () => false,
    });

    expect(handled).toBe(false);
    expect(calls).toEqual([]);
  });

  it('HTML từ nguồn ngoài được chuẩn hoá cấp heading trước khi vào thư viện', () => {
    const { editor, calls } = fakeEditor();

    pasteHandler({
      event: new Event('paste') as ClipboardEvent,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      editor: editor as any,
      defaultPasteHandler: () => {
        editor.pasteHTML('<h1>Khả năng 2</h1><h3>Khả năng 1</h3>');
        return true;
      },
    });

    // h1/h3 là hai cấp có mặt -> dịch xuống thành hai cấp liền kề neo từ h2.
    expect(calls).toEqual(['pasteHTML:<h2>Khả năng 2</h2><h3>Khả năng 1</h3>']);
  });

  it('HTML nội bộ của app (raw) KHÔNG bị chuẩn hoá', () => {
    // Nhánh `blocknote/html` của defaultPasteHandler gọi `pasteHTML(data, true)`.
    // Đây là chính HTML mà app vừa sinh ra khi copy, nên chuẩn hoá nó là làm tụt
    // cấp heading thêm một bậc SAU MỖI LẦN copy-paste trong chính app.
    const { editor, calls } = fakeEditor();
    const internalHtml = '<div data-content-type="heading"><h1>tiêu đề</h1></div>';

    pasteHandler({
      event: new Event('paste') as ClipboardEvent,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      editor: editor as any,
      defaultPasteHandler: () => {
        editor.pasteHTML(internalHtml, true);
        return true;
      },
    });

    expect(calls).toEqual([`pasteHTML:raw:${internalHtml}`]);
  });

  it('trả method pasteHTML gốc về sau khi dán xong', () => {
    const { editor, calls, proto } = fakeEditor();

    pasteHandler({
      event: new Event('paste') as ClipboardEvent,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      editor: editor as any,
      defaultPasteHandler: () => true,
    });

    editor.pasteHTML('<h1>ngoài phạm vi dán</h1>');
    expect(calls).toEqual(['pasteHTML:<h1>ngoài phạm vi dán</h1>']);
    expect(editor.pasteHTML).toBe(proto.pasteHTML);
  });

  it('không tự dán gì khi thư viện không gọi pasteMarkdown/pasteHTML', () => {
    // pasteHandler CHỈ bọc `pasteMarkdown` và `pasteHTML` — mọi quyết định CHỌN
    // NHÁNH vẫn hoàn toàn của thư viện. Ghim bằng việc defaultPasteHandler
    // không gọi method nào thì không có gì xảy ra và giá trị trả về đi thẳng ra
    // ngoài (nhánh `Files`/`pasteText` rơi vào đúng ca này).
    const { editor, calls } = fakeEditor();
    const defaultPasteHandler = vi.fn(() => false);

    const handled = pasteHandler({
      event: new Event('paste') as ClipboardEvent,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      editor: editor as any,
      defaultPasteHandler,
    });

    expect(defaultPasteHandler).toHaveBeenCalledTimes(1);
    expect(handled).toBe(false);
    expect(calls).toEqual([]);
  });
});
