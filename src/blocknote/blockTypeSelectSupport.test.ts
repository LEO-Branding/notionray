import { describe, expect, it } from 'vitest';
import { BlockNoteEditor } from '@blocknote/core';
import { blockTypeSelectItems } from '@blocknote/react';
import { schema } from './schema';

// Characterization test cho giới hạn của Block Type Select (dropdown đổi loại
// block trong Formatting Toolbar khi bôi đen text) ở phiên bản @blocknote/react
// đang cài: `blockTypeSelectItems` là danh sách HARDCODE các loại block chuẩn
// (paragraph, heading, quote, list...), không derive từ schema của app, nên
// custom block "mermaid"/"chart" không bao giờ xuất hiện trong dropdown này dù
// đã đăng ký trong BlockNoteSchema (xem `src/blocknote/schema.ts`).
//
// Test này KHÔNG khẳng định đây là hành vi mong muốn — nó ghi nhận hành vi
// THẬT của thư viện đang cài. Nếu BlockNote nâng cấp lên version hỗ trợ custom
// block trong Block Type Select, test sẽ đỏ và nhắc review lại giới hạn này.
describe('BlockTypeSelect — blockTypeSelectItems() hardcode, không derive từ schema', () => {
  it('blockTypeSelectItems() không liệt kê type "mermaid" hay "chart"', () => {
    const editor = BlockNoteEditor.create({ schema });

    const items = blockTypeSelectItems(editor.dictionary);

    expect(items.length).toBeGreaterThan(0);
    expect(items.every((item) => item.type !== 'mermaid' && item.type !== 'chart')).toBe(true);
  });
});
