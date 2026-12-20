import { describe, expect, it, vi } from 'vitest';
import { BlockNoteEditor } from '@blocknote/core';
import { schema } from './schema';
import { DIAGRAM_TEMPLATES, getCustomSlashMenuItems, withContiguousGroups } from './slashMenuItems';
import { laBlockVuaChen, xoaBlockVuaChen } from './blockVuaChen';
import { TEMPLATES } from '../templates/registry';

// Mock `insertOrUpdateBlockForSlashMenu` để tách biệt unit test khỏi cơ chế
// chèn block thật của BlockNote (vốn cần editor được mount vào DOM thật để
// `getTextCursorPosition()` hoạt động). Giữ nguyên các export khác của
// module qua `vi.importActual`. `vi.mock` được hoist lên trên mọi import
// (kể cả import tĩnh phía trên) nên `getCustomSlashMenuItems` vẫn nhận
// đúng bản mock — không cần dynamic import.
const insertOrUpdateBlockForSlashMenuMock = vi.hoisted(() => vi.fn());

vi.mock('@blocknote/core/extensions', async () => {
  const actual = await vi.importActual<typeof import('@blocknote/core/extensions')>(
    '@blocknote/core/extensions',
  );
  return {
    ...actual,
    insertOrUpdateBlockForSlashMenu: insertOrUpdateBlockForSlashMenuMock,
  };
});

describe('con trỏ sau khi chèn block trình bày', () => {
  // Đo trên production: chèn `callout` rồi gõ ngay thì chữ rơi xuống
  // đoạn văn BÊN DƯỚI, còn chèn `docTag` rồi gõ thì chữ MẤT HẲN — không block
  // nào chứa chuỗi vừa gõ. `insertOrUpdateBlockForSlashMenu` chèn block nhưng
  // không đưa chỗ gõ về cho người dùng.
  const editor = BlockNoteEditor.create({ schema });

  function chen(title: string) {
    insertOrUpdateBlockForSlashMenuMock.mockClear();
    insertOrUpdateBlockForSlashMenuMock.mockReturnValue({ id: 'block-moi' });
    xoaBlockVuaChen();
    const datConTro = vi.spyOn(editor, 'setTextCursorPosition').mockImplementation(() => {});
    getCustomSlashMenuItems(editor)
      .find((i) => i.title === title)
      ?.onItemClick();
    return { datConTro };
  }

  it('callout: đặt con trỏ vào chính block vừa chèn', () => {
    // `content: 'inline'` nên có vùng văn bản thật để ProseMirror trỏ vào.
    const { datConTro } = chen('Khối nhấn mạnh');
    expect(datConTro).toHaveBeenCalledWith({ id: 'block-moi' }, 'end');
    datConTro.mockRestore();
  });

  it.each([
    ['Nhãn mục', 'docTag'],
    ['Phần mở đầu', 'docHero'],
  ])('%s: đánh dấu block để component tự focus ô nhập', (title) => {
    // `content: 'none'` — không có vùng văn bản nào để trỏ vào, thứ cần nhận
    // focus là một `<input>` của React chưa mount lúc này.
    const { datConTro } = chen(title);
    expect(laBlockVuaChen('block-moi')).toBe(true);
    expect(datConTro).not.toHaveBeenCalled();
    datConTro.mockRestore();
  });
});

describe('getCustomSlashMenuItems', () => {
  const editor = BlockNoteEditor.create({ schema });

  it('trả về đúng 21 item slash menu', () => {
    const items = getCustomSlashMenuItems(editor);
    expect(items).toHaveLength(21);
  });

  // Chưa kết nối đồng bộ = chưa có khoá API = AI không gọi được. Hai
  // mục AI vẫn hiện trong menu, bấm vào thì `coTheMoAi` chặn ở tầng logic nên
  // KHÔNG có phản ứng gì — ngõ cụt câm, đúng lớp lỗi vừa vá ở `onGuiNen`.
  // Chọn "ẩn thay vì nút chết", giống `hienNutAiSua` đã làm với nút
  // AI trên thanh định dạng.
  it('chưa có khoá AI → hai mục AI biến mất khỏi menu', () => {
    const items = getCustomSlashMenuItems(editor, false);
    expect(items).toHaveLength(19);
    expect(items.filter((i) => i.group === 'AI')).toEqual([]);
  });

  it('có khoá AI → hai mục AI trở lại', () => {
    const items = getCustomSlashMenuItems(editor, true);
    expect(items.filter((i) => i.group === 'AI').map((i) => i.title)).toEqual([
      'AI',
      'AI viết bài (chạy nền)',
    ]);
  });

  // Bỏ tham số = giữ nguyên hành vi cũ. Editor.tsx là nơi duy nhất gọi thật và
  // nó LUÔN truyền, nhưng test cũ (và mọi caller lỡ quên) không được im lặng
  // mất hai mục.
  it('không truyền tham số → mặc định vẫn đủ 21 item', () => {
    expect(getCustomSlashMenuItems(editor)).toHaveLength(21);
  });

  it('mỗi template trong registry đều có một item slash menu', () => {
    // Danh sách item được `TEMPLATES.map` sinh ra, nên vế này luôn đúng theo cấu
    // trúc — thứ nó thật sự canh là ai đó đổi sang liệt kê tay và bỏ sót một mẫu.
    const titles = new Set(getCustomSlashMenuItems(editor).map((i) => i.title));
    for (const t of TEMPLATES) expect(titles, t.id).toContain(t.name);
  });

  it('có item "Nhãn mục" chèn block docTag rỗng', () => {
    insertOrUpdateBlockForSlashMenuMock.mockClear();
    const item = getCustomSlashMenuItems(editor).find((i) => i.title === 'Nhãn mục');

    expect(item).toBeDefined();
    item?.onItemClick();

    expect(insertOrUpdateBlockForSlashMenuMock).toHaveBeenCalledWith(editor, {
      type: 'docTag',
      props: { text: '' },
    });
  });

  it('ba block trình bày dùng ba icon KHÁC nhau', () => {
    // Ba mục nằm cạnh nhau trong cùng một nhóm; trùng icon là ba dòng trông y
    // hệt nhau và người dùng phải đọc chữ mới phân biệt được.
    const d = ['Khối nhấn mạnh', 'Phần mở đầu', 'Nhãn mục'].map(
      (title) =>
        getCustomSlashMenuItems(editor).find((i) => i.title === title)?.icon?.props.children.props
          .d as string,
    );

    expect(d.every((s) => typeof s === 'string')).toBe(true);
    expect(new Set(d).size).toBe(3);
  });

  it('có item "Phần mở đầu" chèn block docHero rỗng', () => {
    insertOrUpdateBlockForSlashMenuMock.mockClear();
    const item = getCustomSlashMenuItems(editor).find((i) => i.title === 'Phần mở đầu');

    expect(item).toBeDefined();
    item?.onItemClick();

    expect(insertOrUpdateBlockForSlashMenuMock).toHaveBeenCalledWith(editor, {
      type: 'docHero',
      props: { data: '' },
    });
  });

  it('có item "Khối nhấn mạnh" chèn block callout sắc thái mặc định', () => {
    insertOrUpdateBlockForSlashMenuMock.mockClear();
    // Phải chặn `setTextCursorPosition`: nó chạy NGAY sau lượt chèn và ném
    // "Block with ID … not found" vì block ở đây là giá trị mock, không có thật
    // trong tài liệu. Ném ở đó là hành vi ĐÚNG của BlockNote, không phải chỗ để
    // bọc try/catch — trong runtime thật block vừa chèn luôn tồn tại.
    const datConTro = vi.spyOn(editor, 'setTextCursorPosition').mockImplementation(() => {});
    const item = getCustomSlashMenuItems(editor).find((i) => i.title === 'Khối nhấn mạnh');

    expect(item).toBeDefined();
    item?.onItemClick();
    datConTro.mockRestore();

    expect(insertOrUpdateBlockForSlashMenuMock).toHaveBeenCalledWith(editor, {
      type: 'callout',
      props: { tone: 'info' },
    });
  });

  it('block trình bày nằm ở nhóm RIÊNG, không trộn vào "Nâng cao"', () => {
    // Nhóm 'Nâng cao' đang gom Bảng/Sơ đồ/Biểu đồ/Trường nhập — bốn thứ tạo ra một
    // KHỐI DỮ LIỆU. Block trình bày là chuyện khác: chúng định hình bố cục của
    // một tài liệu. Trộn chung thì danh sách dài và khó lướt.
    const item = getCustomSlashMenuItems(editor).find((i) => i.title === 'Khối nhấn mạnh');
    expect(item?.group).toBe('Trình bày');
  });

  it('có item "Sơ đồ Mermaid"', () => {
    const items = getCustomSlashMenuItems(editor);
    expect(items.some((item) => item.title === 'Sơ đồ Mermaid')).toBe(true);
  });

  it('có item "Biểu đồ"', () => {
    const items = getCustomSlashMenuItems(editor);
    expect(items.some((item) => item.title === 'Biểu đồ')).toBe(true);
  });

  it('cả 2 item đều có icon riêng, và 2 icon khác nhau', () => {
    const items = getCustomSlashMenuItems(editor);
    const mermaidItem = items.find((item) => item.title === 'Sơ đồ Mermaid');
    const chartItem = items.find((item) => item.title === 'Biểu đồ');

    expect(mermaidItem?.icon).toBeDefined();
    expect(chartItem?.icon).toBeDefined();

    const mermaidPath = mermaidItem?.icon?.props.children.props.d as string;
    const chartPath = chartItem?.icon?.props.children.props.d as string;

    expect(typeof mermaidPath).toBe('string');
    expect(typeof chartPath).toBe('string');
    expect(mermaidPath).not.toBe(chartPath);
  });

  it('onItemClick của item mermaid chèn block type "mermaid" với props.source rỗng', () => {
    insertOrUpdateBlockForSlashMenuMock.mockClear();
    const items = getCustomSlashMenuItems(editor);
    const mermaidItem = items.find((item) => item.title === 'Sơ đồ Mermaid');

    mermaidItem?.onItemClick();

    expect(insertOrUpdateBlockForSlashMenuMock).toHaveBeenCalledWith(editor, {
      type: 'mermaid',
      props: { source: '' },
    });
  });

  it('onItemClick của item chart chèn block type "chart" với props.source rỗng', () => {
    insertOrUpdateBlockForSlashMenuMock.mockClear();
    const items = getCustomSlashMenuItems(editor);
    const chartItem = items.find((item) => item.title === 'Biểu đồ');

    chartItem?.onItemClick();

    expect(insertOrUpdateBlockForSlashMenuMock).toHaveBeenCalledWith(editor, {
      type: 'chart',
      props: { source: '' },
    });
  });

  it('4 item template chèn block mermaid với source mẫu bắt đầu bằng đúng từ khóa', () => {
    const items = getCustomSlashMenuItems(editor)
    const mongDoi: Array<[string, string]> = [
      ['Mẫu: Flowchart', 'flowchart'],
      ['Mẫu: Sequence', 'sequenceDiagram'],
      ['Mẫu: Gantt', 'gantt'],
      ['Mẫu: Pie', 'pie'],
    ]
    for (const [title, keyword] of mongDoi) {
      insertOrUpdateBlockForSlashMenuMock.mockClear()
      const item = items.find((i) => i.title === title)
      expect(item, title).toBeDefined()
      expect(item?.group).toBe('Mẫu sơ đồ')
      item?.onItemClick()
      const [, blockArg] = insertOrUpdateBlockForSlashMenuMock.mock.calls[0]
      expect(blockArg.type).toBe('mermaid')
      expect((blockArg.props.source as string).startsWith(keyword)).toBe(true)
    }
  })

  it('source của 4 template đôi một khác nhau (không copy-paste sót)', () => {
    const nguon = new Set(DIAGRAM_TEMPLATES.map((t) => t.source))
    expect(nguon.size).toBe(4)
  })

  it('có item "Trường nhập" chèn block formQuestion rỗng', () => {
    insertOrUpdateBlockForSlashMenuMock.mockClear()
    const items = getCustomSlashMenuItems(editor)
    const item = items.find((i) => i.title === 'Trường nhập')

    expect(item).toBeDefined()
    item?.onItemClick()

    expect(insertOrUpdateBlockForSlashMenuMock).toHaveBeenCalledWith(editor, {
      type: 'formQuestion',
      props: { data: '' },
    })
  })

  it('có đúng ba item template tài liệu, cùng nhóm "Mẫu tài liệu"', () => {
    const items = getCustomSlashMenuItems(editor)
    const mau = items.filter((i) => i.group === 'Mẫu tài liệu')
    expect(mau.map((i) => i.title)).toEqual(TEMPLATES.map((t) => t.name))
  })

  it('nhóm "Mẫu tài liệu" TÁCH khỏi nhóm "Mẫu sơ đồ" của mermaid', () => {
    const items = getCustomSlashMenuItems(editor)
    expect(items.some((i) => i.group === 'Mẫu sơ đồ')).toBe(true)
    expect(items.some((i) => i.group === 'Mẫu tài liệu')).toBe(true)
  })

  it('item template chèn NHIỀU block chứ không phải một', () => {
    const items = getCustomSlashMenuItems(editor)
    const item = items.find((i) => i.title === 'Báo giá chi tiết')

    // Template không đi qua `insertOrUpdateBlockForSlashMenu` (hàm đó chèn đúng
    // một block); nó gọi thẳng `editor.insertBlocks`.
    //
    // PHẢI mock CẢ `getTextCursorPosition`: editor ở đây không được mount vào
    // DOM thật nên hàm đó ném — đúng lý do mà `insertOrUpdateBlockForSlashMenu`
    // được mock ở đầu file này.
    const viTri = vi
      .spyOn(editor, 'getTextCursorPosition')
      .mockReturnValue({ block: { id: 'b-hien-tai' } } as never)
    const insertBlocks = vi.spyOn(editor, 'insertBlocks').mockReturnValue([])

    item?.onItemClick()

    expect(insertBlocks).toHaveBeenCalledTimes(1)
    const [blocks, , placement] = insertBlocks.mock.calls[0]
    expect(blocks.length).toBeGreaterThan(1)
    expect(blocks.some((b) => b.type === 'table')).toBe(true)
    expect(placement).toBe('after')

    insertBlocks.mockRestore()
    viTri.mockRestore()
  })

  it('có item "AI" mở card AI chế độ sinh', async () => {
    const { onMoAi } = await import('../ai/aiBus')
    const goi: string[] = []
    const huy = onMoAi((cheDo) => goi.push(cheDo))
    const item = getCustomSlashMenuItems(editor).find((i) => i.title === 'AI')
    expect(item).toBeDefined()
    expect(item?.group).toBe('AI')
    item?.onItemClick()
    expect(goi).toEqual(['sinh'])
    huy()
  })

  it('có item "AI viết bài (chạy nền)" mở card AI chế độ nền', async () => {
    const { onMoAi } = await import('../ai/aiBus')
    const goi: string[] = []
    const huy = onMoAi((cheDo) => goi.push(cheDo))
    const item = getCustomSlashMenuItems(editor).find((i) => i.title === 'AI viết bài (chạy nền)')
    expect(item).toBeDefined()
    expect(item?.group).toBe('AI')
    expect(item?.subtext).toBe('Gửi Agent viết, bài thay nội dung trang (bản cũ giữ ở trang con)')
    expect(item?.aliases).toEqual(expect.arrayContaining(['agent', 'flywheel']))
    item?.onItemClick()
    expect(goi).toEqual(['nen'])
    huy()
  })

  it('has an item "Prompt" that inserts an empty prompt block', () => {
    const item = getCustomSlashMenuItems(editor).find((i) => i.title === 'Prompt')
    expect(item).toMatchObject({ group: 'Nâng cao' })
    expect(item?.aliases).toEqual(expect.arrayContaining(['prompt', 'kho prompt']))
    insertOrUpdateBlockForSlashMenuMock.mockClear()
    item?.onItemClick()
    // `source: ''` is the "just inserted" state the card treats as editable,
    // as opposed to a non-empty string it cannot parse (shown raw, locked).
    expect(insertOrUpdateBlockForSlashMenuMock).toHaveBeenCalledWith(editor, { type: 'prompt', props: { source: '' } })
  })

  it('has an item "Lưới kho prompt" that inserts an empty promptluoi block', () => {
    const item = getCustomSlashMenuItems(editor).find((i) => i.title === 'Lưới kho prompt')
    expect(item).toMatchObject({ group: 'Nâng cao' })
    insertOrUpdateBlockForSlashMenuMock.mockClear()
    item?.onItemClick()
    expect(insertOrUpdateBlockForSlashMenuMock).toHaveBeenCalledWith(editor, { type: 'promptluoi', props: { source: '' } })
  })
});

// ---------------------------------------------------------------------------
// Hợp đồng của `withContiguousGroups`.
//
// Hàm này tồn tại để chữa một bug THẬT (React cảnh báo trùng key khi nhóm
// 'Nâng cao' bị tách làm hai run rời nhau trong slash menu — xem docstring của
// nó). `finalRegression.test.tsx` phủ KẾT QUẢ trên UI thật; nhóm test dưới đây
// phủ HỢP ĐỒNG của hàm, thứ mà test UI không phân biệt được.
//
// VÌ SAO CẦN CẢ HAI: một bản cài đặt `items.sort((a, b) => ...)` theo alphabet
// cũng gom được nhóm liền nhau, nên nó qua được test UI — nhưng nó ĐẢO thứ tự
// mà người dùng thấy (mục "Tiêu đề H1" không còn đứng đầu slash menu). Ba tính
// chất dưới đây là thứ phân biệt hai bản cài đặt đó.
//
// Test thuần, không dựng editor: mỗi ca < 1ms.
// ---------------------------------------------------------------------------
describe('withContiguousGroups', () => {
  it('giữ THỨ TỰ XUẤT HIỆN LẦN ĐẦU của các nhóm (không sắp xếp lại theo alphabet)', () => {
    // 'Zulu' xuất hiện trước 'Alpha' — bản `sort()` alphabet sẽ đảo ngược.
    const items = [
      { id: 'z1', group: 'Zulu' },
      { id: 'a1', group: 'Alpha' },
      { id: 'z2', group: 'Zulu' },
    ];

    expect(withContiguousGroups(items).map((item) => item.group)).toEqual([
      'Zulu',
      'Zulu',
      'Alpha',
    ]);
  });

  it('giữ THỨ TỰ TƯƠNG ĐỐI của các item trong cùng một nhóm', () => {
    // Cùng group nhưng id giảm dần: bản `sort()` theo id sẽ đảo lại.
    const items = [
      { id: 'c', group: 'G' },
      { id: 'b', group: 'G' },
      { id: 'a', group: 'G' },
    ];

    expect(withContiguousGroups(items).map((item) => item.id)).toEqual(['c', 'b', 'a']);
  });

  it('`group: undefined` là bucket RIÊNG, không trộn vào nhóm tên "undefined"', () => {
    // Bẫy mà docstring của hàm nêu đích danh: cài đặt bằng object literal thay vì
    // `Map` sẽ ép khoá `undefined` thành chuỗi "undefined" và gộp nhầm hai item
    // này làm một nhóm.
    const items = [
      { id: 'khong-nhom', group: undefined },
      { id: 'nhom-that', group: 'undefined' },
      { id: 'khong-nhom-2', group: undefined },
    ];

    const result = withContiguousGroups(items);

    // Hai item không-nhóm phải đứng liền nhau và TÁCH khỏi item thuộc nhóm
    // mang đúng tên "undefined".
    expect(result.map((item) => item.id)).toEqual(['khong-nhom', 'khong-nhom-2', 'nhom-that']);
    expect(result.map((item) => item.group)).toEqual([undefined, undefined, 'undefined']);
  });
});
