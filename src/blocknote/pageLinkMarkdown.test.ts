import { afterEach, describe, expect, it } from 'vitest';
import { exportBlocksToMarkdown } from './markdownExport';
import { importMarkdownToBlocks } from './markdownImport';
import { hrefTrang, pageIdTuHref } from './pageLinkMarkdown';
import { clearPageLinkContext, setPageLinkContext } from './pageLinkBridge';
import type { PartialBlock } from './schema';

// Vì sao file này tồn tại: thiếu bridge thì inline `@trang` (pageLink) đi qua
// export markdown thành NGUYÊN VĂN chữ "Trang đã xoá" (component render headless
// không có bridge → nhánh "không tra được"), `timLoaiMatMat` lại trả rỗng nên
// PUT replace không 409 — agent GET thấy chữ đó, bài lên blog qua dispatcher
// cũng dính, và vòng GET→PUT xoá link im lặng.
//
// Cú pháp chốt: `[Tên trang](?page=<id>)`. Đã đo parser của BlockNote 0.52.1
// TƯỚC BỎ link có scheme tự chế (`page:`, `notion://`, `page://` → chỉ còn chữ)
// nhưng GIỮ link tương đối; `?page=<id>` lại đúng là cách App phản chiếu trang
// đang mở lên URL (`src/App.tsx`, `url.searchParams.set('page', id)`), nên link
// này mở được thật trong app chứ không phải mã hoá bịa.

afterEach(() => clearPageLinkContext());

const bridge = (pages: { id: string; title: string; icon?: string }[]) =>
  setPageLinkContext({ getPages: () => pages, subscribe: () => () => {}, navigate: () => {} });

const doanCoLink = (pageId: string): PartialBlock[] => [
  {
    type: 'paragraph',
    content: [
      { type: 'text', text: 'Xem thêm ', styles: {} },
      { type: 'pageLink', props: { pageId } },
      { type: 'text', text: ' để rõ.', styles: {} },
    ],
  },
];

function inlineCua(block: PartialBlock): unknown[] {
  return block.content as unknown[];
}

describe('hrefTrang / pageIdTuHref — cú pháp ?page=<id>', () => {
  it('hrefTrang sinh đúng ?page=<id>', () => {
    expect(hrefTrang('abc-123')).toBe('?page=abc-123');
  });

  it('pageIdTuHref nhận dạng tương đối cả có lẫn không có dấu / đầu', () => {
    expect(pageIdTuHref('?page=abc-123')).toBe('abc-123');
    expect(pageIdTuHref('/?page=abc-123')).toBe('abc-123');
  });

  it('pageIdTuHref từ chối link ngoài, id rỗng, và href có thêm tham số lạ', () => {
    expect(pageIdTuHref('https://example.com/?page=abc')).toBeNull();
    expect(pageIdTuHref('?page=')).toBeNull();
    expect(pageIdTuHref('?page=abc&x=1')).toBeNull();
    expect(pageIdTuHref('?pages=abc')).toBeNull();
    expect(pageIdTuHref('mailto:a@b.c')).toBeNull();
  });
});

describe('export @trang ra markdown', () => {
  it('có bridge: xuất [Tên trang](?page=<id>), KHÔNG kèm icon', () => {
    bridge([{ id: 'p1', title: 'Trang Một', icon: '🚀' }]);
    expect(exportBlocksToMarkdown(doanCoLink('p1'))).toBe(
      'Xem thêm [Trang Một](?page=p1) để rõ.\n',
    );
  });

  it('không có bridge (headless không workspace): xuất [<id>](?page=<id>), không bao giờ "Trang đã xoá"', () => {
    const md = exportBlocksToMarkdown(doanCoLink('p9'));
    expect(md).toBe('Xem thêm [p9](?page=p9) để rõ.\n');
    expect(md).not.toContain('Trang đã xoá');
  });

  it('có bridge nhưng id không tra được (trang đã xoá): vẫn giữ link theo id để round-trip không mất', () => {
    bridge([{ id: 'p1', title: 'Trang Một' }]);
    const md = exportBlocksToMarkdown(doanCoLink('da-xoa'));
    expect(md).toBe('Xem thêm [da-xoa](?page=da-xoa) để rõ.\n');
    expect(md).not.toContain('Trang đã xoá');
  });

  it('trang không tên: dùng nhãn "Trang không tên" đúng như màn hình', () => {
    bridge([{ id: 'p1', title: '' }]);
    expect(exportBlocksToMarkdown(doanCoLink('p1'))).toBe(
      'Xem thêm [Trang không tên](?page=p1) để rõ.\n',
    );
  });
});

describe('import [..](?page=<id>) thành @trang', () => {
  it('link ?page= trong đoạn văn thành inline pageLink mang đúng pageId, chữ hiển thị bị bỏ', () => {
    const [b] = importMarkdownToBlocks('Xem [Trang Một](?page=p1) đi.');
    expect(inlineCua(b)).toEqual([
      { type: 'text', text: 'Xem ', styles: {} },
      { type: 'pageLink', props: { pageId: 'p1' } },
      { type: 'text', text: ' đi.', styles: {} },
    ]);
  });

  it('link ngoài (https) giữ nguyên là link thường', () => {
    const [b] = importMarkdownToBlocks('Xem [web](https://x.y) đi.');
    expect(inlineCua(b)[1]).toMatchObject({ type: 'link', href: 'https://x.y' });
  });

  it('link ?page= nằm trong ô bảng cũng được chuyển', () => {
    const md = '| a | b |\n| --- | --- |\n| [T](?page=zz) | 1 |\n';
    const [table] = importMarkdownToBlocks(md);
    const content = table.content as { rows: { cells: { content: unknown[] }[] }[] };
    expect(content.rows[1].cells[0].content).toEqual([{ type: 'pageLink', props: { pageId: 'zz' } }]);
  });

  it('link ?page= trong block con (list lồng) cũng được chuyển', () => {
    const [li] = importMarkdownToBlocks('- ngoài\n  - trong [T](?page=k1)\n');
    const con = (li.children as PartialBlock[])[0];
    expect(inlineCua(con)).toContainEqual({ type: 'pageLink', props: { pageId: 'k1' } });
  });
});

describe('round-trip @trang qua markdown', () => {
  it('export rồi import giữ nguyên pageId dù có hay không có bridge', () => {
    for (const coBridge of [true, false]) {
      clearPageLinkContext();
      if (coBridge) bridge([{ id: 'p1', title: 'Trang Một' }]);
      const md = exportBlocksToMarkdown(doanCoLink('p1'));
      const [b] = importMarkdownToBlocks(md);
      expect(inlineCua(b)).toContainEqual({ type: 'pageLink', props: { pageId: 'p1' } });
    }
  });
});
