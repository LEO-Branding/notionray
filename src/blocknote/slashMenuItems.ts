import { createElement } from 'react';
import { insertOrUpdateBlockForSlashMenu } from '@blocknote/core/extensions';
import type { DefaultReactSuggestionItem } from '@blocknote/react';
import type { schema } from './schema';
import { TEMPLATES } from '../templates/registry';
import { danhDauBlockVuaChen } from './blockVuaChen';
import { moAi } from '../ai/aiBus';
import { t, ngonNguHienTai } from '../i18n/dich';
import { layTuDien } from './dictionary';

// File này giữ đuôi .ts (không phải .tsx) theo acceptance criteria của F005.
// `icon` cần là JSX.Element nhưng cú pháp JSX không parse được trong file .ts,
// nên phải dựng bằng `createElement` — cùng pattern đã dùng trong schema.ts (F002).

// Icon "sơ đồ Mermaid": gợi hình node graph — 3 node tròn nối bằng đường thẳng.
const mermaidIcon = createElement(
  'svg',
  { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2 },
  createElement('path', {
    d: 'M5 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM19 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM12 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM6.5 8.5 11 13M17.5 8.5 13 13',
  }),
);

// Icon "biểu đồ": gợi hình bar chart — 3 cột cao thấp khác nhau.
const chartIcon = createElement(
  'svg',
  { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2 },
  createElement('path', {
    d: 'M4 20V10M12 20V4M20 20v-7M2 20h20',
  }),
);

// Icon "YouTube": nút play ▶ trong khung chữ nhật bo góc, gợi hình logo YouTube.
const youtubeIcon = createElement(
  'svg',
  { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2 },
  createElement('path', {
    d: 'M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7zM10 9l6 3-6 3V9z',
  }),
);

// Icon "Prompt": a sparkle — the same glyph the template uses (✨) drawn as strokes.
const promptIcon = createElement(
  'svg',
  { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinejoin: 'round' },
  createElement('path', { d: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3zM5 17l.9 2.1L8 20l-2.1.9L5 23l-.9-2.1L2 20l2.1-.9L5 17z' }),
);

// Lấy thẳng từ từ điển BlockNote chứ không từ catalog của app: nhóm của "Bảng" mặc định
// (`slash_menu.table.group`) phải trùng từng chữ với nhóm của hai custom block, ở cả en
// ('Advanced') lẫn vi ('Nâng cao'), nếu không slash menu tách thành hai nhóm gần như
// trùng nghĩa. Hai custom block của dự án thuộc về đúng nhóm đó, không tạo nhóm mới.
//
// Hệ quả BẮT BUỘC phải xử lý: xem `withContiguousGroups` bên dưới.
const nhomNangCao = () => layTuDien(ngonNguHienTai()).slash_menu.table.group;

// Nhóm RIÊNG cho template (không nhét vào nhóm "Nâng cao"): 4 mục mẫu đứng cạnh
// nhau dễ lướt hơn trộn lẫn với Bảng/Sơ đồ trống. Liền mạch nhóm do
// `withContiguousGroups` lo — Editor.tsx gọi nó trên danh sách GỘP
// (default + custom) trước khi filter, nên nhóm mới tự liền và assertion
// "mỗi tên nhóm xuất hiện đúng một lần" của finalRegression vẫn xanh.
const nhomMauSoDo = () => t('editor.slash.nhom.mauSoDo');

// Nhóm RIÊNG cho template tài liệu, TÁCH khỏi nhóm mẫu sơ đồ: hai loại mẫu khác hẳn
// nhau về mục đích (một cái chèn cú pháp vào block sơ đồ, một cái dựng cả cụm
// block cho một tài liệu). Trộn chung thì danh sách dài và khó lướt.
const nhomMauTaiLieu = () => t('editor.slash.nhom.mauTaiLieu');

// Nhóm RIÊNG cho các block trình bày, TÁCH khỏi nhóm "Nâng cao": chúng là thành phần
// TRÌNH BÀY của một tài liệu (khối nhấn mạnh, phần mở đầu, nhãn mục), không cùng
// loại việc với Bảng/Sơ đồ/Biểu đồ. Liền mạch nhóm do `withContiguousGroups` lo.
const nhomTrinhBay = () => t('editor.slash.nhom.trinhBay');

// Icon "khối nhấn mạnh": khung chữ có một vạch dày ở lề trái.
// Hai dạng bí danh (Anh và Việt không dấu) cho mẫu tài liệu, bất kể UI đang ở ngôn ngữ nào.
// Là hằng chuỗi thuần, không qua t(), nên an toàn ở cấp module.
const BI_DANH_MAU: Readonly<Record<string, readonly string[]>> = {
  'kien-truc': ['architecture', 'research', 'decide', 'kien truc', 'kientruc', 'tim hieu'],
  'bao-gia': ['quote', 'quotation', 'bao gia', 'baogia', 'estimate'],
  'tien-do': ['progress', 'tracker', 'tien do', 'tiendo', 'theo doi'],
  'dac-ta-tinh-nang': ['spec', 'feature spec', 'dac ta', 'dactatinhnang', 'tinh nang'],
  learn: ['learn', 'youtube', 'video', 'dubbing', 'long tieng'],
  'kho-prompt': ['prompt library', 'prompt', 'kho prompt', 'khoprompt'],
};

const calloutIcon = createElement(
  'svg',
  { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2 },
  createElement('path', {
    d: 'M4 4v16M9 7h11M9 12h11M9 17h6',
  }),
);

// Icon "phần mở đầu": một dòng tiêu đề dày và ba viên nhỏ bên dưới.
const heroIcon = createElement(
  'svg',
  { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2 },
  createElement('path', {
    d: 'M4 6h16M4 10h10M4 16h3M10 16h3M16 16h4',
  }),
);

// Icon "nhãn mục": viên nhãn có lỗ xâu, dạng price tag.
const tagIcon = createElement(
  'svg',
  { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2 },
  createElement('path', {
    d: 'M3 12V4h8l9 9-8 8zM7.5 7.5v.01',
  }),
);

// Icon "câu hỏi": khung hội thoại có dấu chấm hỏi.
const questionIcon = createElement(
  'svg',
  { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2 },
  createElement('path', {
    d: 'M21 15a2 2 0 0 1-2 2H8l-4 4V5a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2zM9.5 9a2.5 2.5 0 1 1 3 2.5v1.5M12.5 15.5v.01',
  }),
);

// Icon "mẫu tài liệu": trang giấy có các dòng chữ.
const docTemplateIcon = createElement(
  'svg',
  { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2 },
  createElement('path', {
    d: 'M6 2h8l4 4v16H6zM14 2v4h4M9 12h6M9 16h6',
  }),
);

// Icon "AI": bốn tia lấp lánh (sparkles).
const aiIcon = createElement(
  'svg',
  { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2 },
  createElement('path', {
    d: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18',
  }),
);

/**
 * Template mermaid dựng sẵn. Chữ đọc bằng getter, lúc dựng item hoặc lúc chèn: file này
 * được nạp trước khi catalog sẵn sàng nên không thể tra `t()` ở cấp module, và source
 * chèn vào tài liệu theo ngôn ngữ UI tại thời điểm người dùng bấm.
 */
export const DIAGRAM_TEMPLATES: ReadonlyArray<{
  readonly title: string;
  readonly subtext: string;
  readonly aliases: readonly string[];
  readonly source: string;
}> = [
  {
    get title() {
      return t('editor.slash.mauSoDo.flowchart.tieuDe');
    },
    get subtext() {
      return t('editor.slash.mauSoDo.flowchart.moTa');
    },
    aliases: ['flowchart', 'luu do', 'so do khoi', 'mau'],
    get source() {
      return t('editor.slash.mauSoDo.flowchart.nguon');
    },
  },
  {
    get title() {
      return t('editor.slash.mauSoDo.sequence.tieuDe');
    },
    get subtext() {
      return t('editor.slash.mauSoDo.sequence.moTa');
    },
    aliases: ['sequence', 'trinh tu', 'tuan tu', 'mau'],
    get source() {
      return t('editor.slash.mauSoDo.sequence.nguon');
    },
  },
  {
    get title() {
      return t('editor.slash.mauSoDo.gantt.tieuDe');
    },
    get subtext() {
      return t('editor.slash.mauSoDo.gantt.moTa');
    },
    aliases: ['gantt', 'tien do', 'ke hoach', 'mau'],
    get source() {
      return t('editor.slash.mauSoDo.gantt.nguon');
    },
  },
  {
    get title() {
      return t('editor.slash.mauSoDo.pie.tieuDe');
    },
    get subtext() {
      return t('editor.slash.mauSoDo.pie.moTa');
    },
    aliases: ['pie', 'tron', 'ty le', 'mau'],
    get source() {
      return t('editor.slash.mauSoDo.pie.nguon');
    },
  },
];

/**
 * Sắp xếp lại danh sách item slash menu sao cho mọi item CÙNG `group` nằm LIỀN
 * NHAU, giữ nguyên thứ tự xuất hiện lần đầu của từng nhóm và thứ tự tương đối
 * của item trong cùng nhóm.
 *
 * VÌ SAO CẦN — đây là bug thật, đã tái hiện, không phải dọn dẹp cho đẹp:
 * `SuggestionMenu` của @blocknote/react gom nhóm theo RUN LIÊN TIẾP, không theo
 * Map — nó chỉ sinh một `<Label key={group}>` mới khi `item.group` khác group của
 * item NGAY TRƯỚC (`@blocknote/react/src/components/SuggestionMenu/SuggestionMenu.tsx`,
 * vòng `for` dựng `renderedItems`). Danh sách gộp của app là
 * `[...mặc định, ...custom]`, mà nhóm 'Nâng cao' của item mặc định ("Bảng") nằm ở
 * GIỮA danh sách còn 2 item custom nằm ở CUỐI — nên có HAI run 'Nâng cao' rời
 * nhau, tức hai `<Label>` cùng key trong cùng một danh sách con.
 *
 * ĐÃ ĐO: React ghi "Warning: Encountered two children with the same key,
 * `Nâng cao`" ra console.error mỗi lần mở slash menu. Trước khi bật locale `vi`
 * lỗi này KHÔNG tồn tại, vì nhóm mặc định của "Table" khi đó là 'Advanced' (tiếng
 * Anh) nên không đụng tên với 'Nâng cao'.
 *
 * VÌ SAO SỬA Ở ĐÂY chứ không đổi tên nhóm custom thành thứ khác: gộp chung nhóm
 * mới là hành vi ĐÚNG với người dùng (một mục "Nâng cao" chứa Bảng + Sơ đồ
 * Mermaid + Biểu đồ), còn đổi tên chỉ né va chạm bằng cách tạo ra một nhóm thứ hai
 * gần như trùng nghĩa.
 *
 * An toàn khi đặt TRƯỚC `filterSuggestionItems`: hàm lọc đó là `items.filter(...)`
 * thuần (`@blocknote/core/src/extensions/SuggestionMenu/getDefaultSlashMenuItems.ts`)
 * nên giữ nguyên thứ tự tương đối — đã liền nhau thì lọc xong vẫn liền nhau.
 */
export function withContiguousGroups<T extends { group?: string }>(items: readonly T[]): T[] {
  // `Map` chứ không phải object: `group` có thể là `undefined` (item không thuộc
  // nhóm nào) và object literal sẽ biến khoá đó thành chuỗi "undefined", đụng với
  // một nhóm thật lỡ mang đúng tên đó.
  const buckets = new Map<string | undefined, T[]>();

  for (const item of items) {
    const bucket = buckets.get(item.group);
    if (bucket) bucket.push(item);
    // Map giữ thứ tự chèn khoá, nên không cần mảng `order` riêng để nhớ thứ tự
    // xuất hiện lần đầu của các nhóm.
    else buckets.set(item.group, [item]);
  }

  return Array.from(buckets.values()).flat();
}

/**
 * Trả về danh sách slash-menu item tiếng Việt: 2 custom block trống "mermaid"
 * và "chart", 1 custom block trống "youtube" ("dubtrack" KHÔNG có mục riêng,
 * worker-only), 1 custom block trống "prompt" (thẻ prompt AI), 1 custom block
 * trống "promptluoi" (lưới + tab cho các thẻ prompt của trang), 4 template
 * mermaid dựng sẵn, item "Câu hỏi" chèn block `formQuestion` rỗng, 3 block
 * trình bày (callout/hero/tag), 6 template tài liệu ở nhóm "Mẫu tài liệu"
 * (`TEMPLATES`, mỗi mẫu một item — gồm "Kho prompt"), item "AI" mở card AI chế
 * độ sinh, và item "AI viết bài (chạy nền)" mở card AI chế độ nền — gửi task
 * cho worker, bài viết thay nội dung trang — tổng 21 item.
 */
export function getCustomSlashMenuItems(
  editor: typeof schema.BlockNoteEditor,
  coTheDungAi = true,
): DefaultReactSuggestionItem[] {
  return [
    {
      title: t('editor.slash.mermaid.tieuDe'),
      subtext: t('editor.slash.mermaid.moTa'),
      aliases: ['mermaid', 'sơ đồ', 'so do', 'diagram'],
      group: nhomNangCao(),
      icon: mermaidIcon,
      onItemClick: () => {
        insertOrUpdateBlockForSlashMenu(editor, {
          type: 'mermaid',
          props: { source: '' },
        });
      },
    },
    {
      title: t('editor.slash.bieuDo.tieuDe'),
      subtext: t('editor.slash.bieuDo.moTa'),
      aliases: ['chart', 'biểu đồ', 'bieu do', 'đồ thị'],
      group: nhomNangCao(),
      icon: chartIcon,
      onItemClick: () => {
        insertOrUpdateBlockForSlashMenu(editor, {
          type: 'chart',
          props: { source: '' },
        });
      },
    },
    {
      title: t('editor.slash.youtube.tieuDe'),
      subtext: t('editor.slash.youtube.moTa'),
      aliases: ['youtube', 'video', 'learn', 'phụ đề', 'phu de', 'lồng tiếng'],
      group: nhomNangCao(),
      icon: youtubeIcon,
      onItemClick: () => {
        insertOrUpdateBlockForSlashMenu(editor, { type: 'youtube', props: { source: '' } });
      },
    },
    {
      title: t('editor.slash.prompt.tieuDe'),
      subtext: t('editor.slash.prompt.moTa'),
      aliases: ['prompt', 'kho prompt', 'ai prompt'],
      group: nhomNangCao(),
      icon: promptIcon,
      onItemClick: () => {
        insertOrUpdateBlockForSlashMenu(editor, { type: 'prompt', props: { source: '' } });
      },
    },
    {
      title: t('editor.slash.promptLuoi.tieuDe'),
      subtext: t('editor.slash.promptLuoi.moTa'),
      aliases: ['luoi', 'lưới prompt', 'tab prompt', 'grid'],
      group: nhomNangCao(),
      icon: promptIcon,
      onItemClick: () => {
        insertOrUpdateBlockForSlashMenu(editor, { type: 'promptluoi', props: { source: '' } });
      },
    },
    ...DIAGRAM_TEMPLATES.map((template) => ({
      title: template.title,
      subtext: template.subtext,
      aliases: [...template.aliases],
      group: nhomMauSoDo(),
      icon: mermaidIcon,
      onItemClick: () => {
        insertOrUpdateBlockForSlashMenu(editor, {
          type: 'mermaid',
          props: { source: template.source },
        });
      },
    })),
    {
      title: t('editor.slash.truongNhap.tieuDe'),
      // Mô tả phải kể đủ tám kiểu (không chỉ 2/8): người gõ "/" tìm ô ngày hay
      // thang điểm phải nhận ra đây là mục cần tìm.
      subtext: t('editor.slash.truongNhap.moTa'),
      aliases: ['cau hoi', 'câu hỏi', 'form', 'question', 'khảo sát', 'khao sat', 'truong nhap', 'trường nhập'],
      group: nhomNangCao(),
      icon: questionIcon,
      onItemClick: () => {
        insertOrUpdateBlockForSlashMenu(editor, {
          type: 'formQuestion',
          props: { data: '' },
        });
      },
    },
    {
      title: t('editor.slash.callout.tieuDe'),
      subtext: t('editor.slash.callout.moTa'),
      aliases: ['callout', 'khoi nhan manh', 'nhấn mạnh', 'luu y', 'lưu ý', 'ghi chu'],
      group: nhomTrinhBay(),
      icon: calloutIcon,
      onItemClick: () => {
        const block = insertOrUpdateBlockForSlashMenu(editor, {
          type: 'callout',
          props: { tone: 'info' },
        });
        // `insertOrUpdateBlockForSlashMenu` chèn block nhưng KHÔNG trả chỗ gõ về
        // cho người dùng. Đo trên production: gõ ngay sau khi chèn
        // thì chữ rơi xuống đoạn văn bên dưới, callout ở lại rỗng. `callout` là
        // `content: 'inline'` nên có vùng văn bản thật để trỏ vào.
        editor.setTextCursorPosition(block, 'end');
      },
    },
    {
      title: t('editor.slash.hero.tieuDe'),
      subtext: t('editor.slash.hero.moTa'),
      aliases: ['hero', 'phan mo dau', 'mở đầu', 'badge', 'nhan tron', 'mo ta'],
      group: nhomTrinhBay(),
      icon: heroIcon,
      onItemClick: () => {
        const block = insertOrUpdateBlockForSlashMenu(editor, {
          type: 'docHero',
          // `data: ''` chứ không phải JSON của hero rỗng: default của propSchema
          // đã là chuỗi rỗng và `parseHero('')` trả đúng hero mặc định.
          props: { data: '' },
        });
        // KHÔNG `setTextCursorPosition`: `content: 'none'` nên không có vùng văn
        // bản nào để trỏ vào. Thứ cần nhận focus là `<input>` của React, mà lúc
        // này nó chưa mount — xem `blockVuaChen.ts`.
        danhDauBlockVuaChen(block.id);
      },
    },
    {
      title: t('editor.slash.nhanMuc.tieuDe'),
      subtext: t('editor.slash.nhanMuc.moTa'),
      aliases: ['tag', 'nhan muc', 'nhãn', 'label', 'chip'],
      group: nhomTrinhBay(),
      icon: tagIcon,
      onItemClick: () => {
        const block = insertOrUpdateBlockForSlashMenu(editor, {
          type: 'docTag',
          props: { text: '' },
        });
        // Cùng lý do với "Phần mở đầu" ngay trên — xem `blockVuaChen.ts`.
        danhDauBlockVuaChen(block.id);
      },
    },
    ...TEMPLATES.map((template) => ({
      title: template.name,
      subtext: template.description,
      aliases: ['mau', 'mẫu', 'template', template.id, ...(BI_DANH_MAU[template.id] ?? [])],
      group: nhomMauTaiLieu(),
      icon: docTemplateIcon,
      onItemClick: () => {
        // KHÔNG dùng `insertOrUpdateBlockForSlashMenu`: hàm đó chèn đúng MỘT
        // block, còn template là cả một cụm. Chèn sau block đang đứng để phần
        // nội dung người dùng đã gõ không bị đẩy đi đâu.
        const current = editor.getTextCursorPosition().block;
        editor.insertBlocks(template.build(), current, 'after');
      },
    })),
    // Hai mục AI chỉ tồn tại khi AI thật sự gọi được. Chưa kết nối đồng bộ =
    // chưa có khoá API, và `coTheMoAi` sẽ chặn ở tầng logic — mục vẫn hiện thì
    // bấm vào không có phản ứng nào, người dùng không biết mình thiếu gì. Ẩn
    // đi là lựa chọn có chủ ý, cùng cách `hienNutAiSua` xử lý nút AI trên
    // thanh định dạng.
    ...(coTheDungAi
      ? [
          {
            title: t('editor.slash.ai.tieuDe'),
            subtext: t('editor.slash.ai.moTa'),
            aliases: ['ai', 'tro ly', 'trợ lý', 'sinh noi dung'],
            group: 'AI',
            icon: aiIcon,
            onItemClick: () => {
              moAi('sinh');
            },
          },
          {
            title: t('editor.slash.aiNen.tieuDe'),
            subtext: t('editor.slash.aiNen.moTa'),
            aliases: ['ai viet bai', 'viết bài', 'agent', 'flywheel'],
            group: 'AI',
            icon: aiIcon,
            onItemClick: () => {
              moAi('nen');
            },
          },
        ]
      : []),
  ];
}
