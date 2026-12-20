//
// Hợp đồng directive `:::` giữa app và blog nhận bài xuất
// (đọc bằng `remark-directive`).
//
// File này là NGUỒN DUY NHẤT cho cú pháp DÒNG đánh dấu: chiều xuất
// (`directiveExport.ts`) phát dòng, chiều nhập (`directiveImport.ts`) đọc dòng —
// cả hai cùng đọc hằng ở đây nên không thể lệch nhau, cùng lý do
// `CUSTOM_FENCE_LANGUAGES` là nguồn duy nhất cho fence mermaid/chart.
//
// Không import gì từ schema: file này nằm dưới `markdownExport.ts` trên đồ thị
// public bundle và phải giữ mình thuần (test `CALLOUT_TONES` khớp schema đứng ở
// file test, không ở đây).

export const DIRECTIVE_NAMES = ['callout', 'toggle', 'columns', 'column'] as const;
export type DirectiveName = (typeof DIRECTIVE_NAMES)[number];

/** Phải khớp `calloutConfig.propSchema.tone.values` trong `schema.ts` — test khoá. */
export const CALLOUT_TONES = ['info', 'ok', 'warn'] as const;
export type CalloutTone = (typeof CALLOUT_TONES)[number];

/** `:::toggle` không nhãn → tiêu đề này. Cùng chuỗi với `TOGGLE_DEFAULT_TITLE` phía blog. */
export const TOGGLE_DEFAULT_TITLE = 'Chi tiết';

/**
 * Hình tối thiểu của một block mà hai chiều cần đọc qua `unknown` (không dùng
 * `PartialBlock` được: file này phải thuần, không import schema).
 *
 * Khai MỘT lần ở đây vì TS so cấu trúc chứ không so tên: hai bản khai riêng ở hai file
 * cùng shape thì một bên nới thêm trường vẫn gán qua lại được, không có gì báo lệch.
 */
export type BlockLike = {
  id?: string;
  type?: string;
  props?: Record<string, unknown>;
  content?: unknown;
  children?: unknown[];
};

export type DirectiveMarker =
  | { kind: 'open'; name: DirectiveName; label: string | undefined; attrs: Record<string, string> }
  | { kind: 'close' };

// ≤3 khoảng trắng đầu dòng như CommonMark; `:{3,}` để nhận cả `::::columns` bốn dấu.
// Tên ngay sau dấu, không khoảng trắng (đúng `remark-directive`).
//
// Regex CHỈ tách dấu + tên, phần đuôi (`[nhãn]`, `{thuộc tính}`) cắt bằng chỉ số
// chuỗi ở `tachDuoi`. Bản đầu gộp cả đuôi vào một regex hai nhóm tuỳ chọn nối nhau
// (`(?:\[(.*)\])?(?:\{([^}]*)\})?\s*$`); với dòng như `:::toggle[` + `]{`× n, engine
// thử mọi cách chia đuôi trước khi bỏ cuộc → O(n²). Đã đo trên chính hàm này: 64 KB
// mất 1,1 s, 200 KB mất ~11 s cho MỘT dòng. Kích thước đó vào được qua
// `PUT /api/agent/pages/:id/content` (trần thân 1 MB), tức treo được request.
const MO_RE = /^ {0,3}:{3,}([a-z]+)(.*)$/;
const CLOSE_RE = /^ {0,3}:{3,}\s*$/;

type Duoi = { label: string | undefined; attrs: string | undefined };

/**
 * Đuôi sau tên directive: `[nhãn]`, `{thuộc tính}`, cả hai theo thứ tự đó, hoặc rỗng.
 * Thừa bất cứ thứ gì khác → `null` (không phải dòng đánh dấu, giữ nguyên chữ).
 * Cắt từ PHẢI sang: `}` cuối cùng chốt khối thuộc tính, phần còn lại phải là `[…]`
 * trọn vẹn — nhờ vậy nhãn vẫn tham lam tới `]` cuối cùng (tiêu đề có ngoặc lồng
 * nguyên vẹn) mà không phải quay lui.
 */
function tachDuoi(raw: string): Duoi | null {
  let con = raw.trimEnd();
  let attrs: string | undefined;

  if (con.endsWith('}')) {
    const i = con.lastIndexOf('{');
    if (i < 0) return null;
    attrs = con.slice(i + 1, -1);
    con = con.slice(0, i);
  }

  if (con === '') return { label: undefined, attrs };
  if (con.length >= 2 && con.startsWith('[') && con.endsWith(']')) {
    return { label: unescapeLabel(con.slice(1, -1)), attrs };
  }
  return null;
}

function parseAttrs(raw: string | undefined): Record<string, string> {
  const attrs: Record<string, string> = {};
  if (raw === undefined) return attrs;
  for (const phan of raw.trim().split(/\s+/)) {
    const i = phan.indexOf('=');
    if (i <= 0) continue;
    attrs[phan.slice(0, i)] = phan.slice(i + 1).replace(/^["']|["']$/g, '');
  }
  return attrs;
}

/** `null` = không phải dòng đánh dấu của hợp đồng (tên lạ cũng là `null` → giữ chữ). */
export function parseDirectiveMarker(line: string): DirectiveMarker | null {
  if (CLOSE_RE.test(line)) return { kind: 'close' };
  const m = MO_RE.exec(line);
  if (m === null) return null;
  const name = m[1];
  if (!(DIRECTIVE_NAMES as readonly string[]).includes(name)) return null;
  const duoi = tachDuoi(m[2]);
  if (duoi === null) return null;
  return { kind: 'open', name: name as DirectiveName, label: duoi.label, attrs: parseAttrs(duoi.attrs) };
}

/**
 * `{width=…}` của `:::column` → `props.width` của block `column`. Số không đọc được,
 * âm hoặc bằng 0 → `1` (mặc định của xl-multi-column): thà cột đều nhau còn hơn đẩy
 * một `width` vô nghĩa vào schema rồi vỡ lúc render.
 */
export function widthFromAttrs(attrs: Record<string, string>): number {
  const n = Number(attrs.width);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

/**
 * Whitelist tone dùng chung CHO CẢ HAI CHIỀU: chiều nhập lọc `{tone=…}` đọc từ dòng
 * đánh dấu, chiều xuất lọc `props.tone` đọc từ block. Chiều xuất từng chỉ kiểm
 * `typeof === 'string'`, nên một tone rác trong dữ liệu đi thẳng ra markdown rồi nhập
 * lại về `info` — cùng một tài liệu render khác nhau ở notion và ở blog.
 */
export function toneHopLe(tone: unknown): CalloutTone {
  return (CALLOUT_TONES as readonly unknown[]).includes(tone) ? (tone as CalloutTone) : 'info';
}

export function toneFromAttrs(attrs: Record<string, string>): CalloutTone {
  return toneHopLe(attrs.tone);
}

/**
 * Nhãn đưa vào `[...]` của `:::toggle`: một dòng, ngoặc vuông escape thành `\[` `\]`
 * — `remark-directive` đọc ngoặc CÂN, một `]` lẻ trong tiêu đề làm blog cắt nhãn sai,
 * còn escape thì blog nhận đúng. Bản đầu đổi `[` `]` thành `(` `)`: sửa tiêu đề của
 * người dùng trong im lặng, không có đường về.
 *
 * Dấu chéo ngược phải nhân đôi TRƯỚC, nếu không nó ăn mất ngoặc đóng của chính dòng
 * đánh dấu: tiêu đề `C:\` (đường dẫn Windows là ca thật) ra `[C:\]`, tức `\]` — parser
 * markdown lẫn `remark-directive` đều đọc đó là ngoặc ĐƯỢC escape nên nhãn không còn
 * ngoặc đóng. Đã đo trước bản vá: nhập lại ra `C:`, mất hẳn ký tự cuối.
 *
 * Xuống dòng vẫn thành dấu cách (dòng đánh dấu chỉ có một dòng) và định dạng inline
 * của tiêu đề vẫn phẳng thành chữ — hai thứ đó là giới hạn đã biết.
 */
export function escapeLabel(title: string): string {
  return title.replace(/\s+/g, ' ').trim().replace(/[\\[\]]/g, (c) => `\\${c}`);
}

/**
 * Chiều ngược của `escapeLabel` cho phần nhãn đọc ra từ dòng đánh dấu. MỘT lượt quét
 * để `\\]` không bị đọc thành `\` + `]` đã escape.
 *
 * Còn một ca chưa khép (giới hạn đã biết): trên đường đi qua parser
 * markdown, parser tự gỡ escape MỘT lần trước khi hàm này chạy, nên tiêu đề có dấu chéo
 * ngược đứng NGAY TRƯỚC ngoặc vuông (`a\]b`) về thành `a]b`. Dấu chéo ngược ở mọi vị trí
 * khác, kể cả cuối nhãn, đều nguyên vẹn.
 */
function unescapeLabel(label: string): string {
  return label.replace(/\\([\\[\]])/g, '$1');
}
