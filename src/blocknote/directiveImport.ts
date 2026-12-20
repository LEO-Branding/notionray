//
// Chiều NHẬP của hợp đồng directive (`directiveMarker.ts`), hai bước:
// 1. `isolateDirectiveLines` — TRƯỚC `tryParseMarkdownToBlocks`: chèn dòng trống
//    quanh mọi dòng `:::` ngoài code fence. Bắt buộc, không phải phòng xa: parser
//    markdown của @blocknote/core 0.52.1 gộp dòng liền kề thành MỘT đoạn (đã đo:
//    ":::callout{tone=warn}\nCẩn thận" → một paragraph text
//    ":::callout{tone=warn}\n Cẩn thận"), nên dòng đánh dấu phải đứng riêng mới
//    thành paragraph riêng cho bước 2 nhận ra.
// 2. `foldDirectiveBlocks` — SAU parse: gấp các paragraph đánh dấu về block thật.
//
// Vì sao không dùng hook `parse`/`runsBefore` như mermaid/chart: directive là chữ
// trong đoạn văn, không phải thẻ HTML riêng để hook bắt; và `callout` cố ý không
// khai `parse` (tranh chấp `<blockquote>` với `quote`, xem `schema.ts`).
import type { PartialBlock } from './schema';
import {
  parseDirectiveMarker, toneFromAttrs, widthFromAttrs, TOGGLE_DEFAULT_TITLE,
  type BlockLike, type DirectiveMarker,
} from './directiveMarker';
import { inlineText } from './directiveExport';

// Dòng MỞ fence được mang info-string (```json); dòng ĐÓNG thì không — CommonMark
// chỉ nhận dấu fence + khoảng trắng. Dùng chung một regex cho cả hai là để ```json
// bên trong một fence ``` đang mở đóng nhầm fence đó, và mọi dòng `:::` sau nó bị
// tách như văn bản thường.
const FENCE_MO_RE = /^ {0,3}(`{3,}|~{3,})/;
const FENCE_DONG_RE = /^ {0,3}(`{3,}|~{3,})\s*$/;

/** Chèn dòng trống quanh dòng `:::` ngoài code fence. Không có dòng nào như vậy → trả nguyên chuỗi. */
export function isolateDirectiveLines(markdown: string): string {
  const out: string[] = [];
  let fence: { char: string; len: number } | null = null;
  let pendingBlank = false;

  for (const line of markdown.split('\n')) {
    if (fence !== null) {
      out.push(line);
      const d = FENCE_DONG_RE.exec(line);
      if (d !== null && d[1][0] === fence.char && d[1].length >= fence.len) {
        fence = null;
      }
      pendingBlank = false;
      continue;
    }

    const f = FENCE_MO_RE.exec(line);
    if (f !== null) {
      fence = { char: f[1][0], len: f[1].length };
      out.push(line);
      pendingBlank = false;
      continue;
    }

    // Chỉ dòng mà bước 2 THẬT SỰ gấp mới được tách. Kiểm theo `:{3,}` là quá rộng:
    // `::: note` (pandoc), `:::danger` (Docusaurus) hay chữ của người dùng cũng khớp,
    // và tách chúng ra là đổi bố cục đoạn ở nội dung ngoài hợp đồng — parser gộp dòng
    // liền kề thành một đoạn, nên một dòng `:::` lạc giữa đoạn cắt đoạn đó làm ba.
    if (parseDirectiveMarker(line) !== null) {
      if (out.length > 0 && out[out.length - 1] !== '') out.push('');
      out.push(line);
      pendingBlank = true;
      continue;
    }

    // Dòng trống: đẩy nguyên, KHÔNG tiêu `pendingBlank` (nó đã tự làm xong việc).
    if (line === '') {
      out.push(line);
      continue;
    }

    // Dòng có chữ, không phải directive cũng không phải fence: tiêu `pendingBlank`.
    if (pendingBlank && (out.length === 0 || out[out.length - 1] !== '')) {
      out.push('');
    }
    pendingBlank = false;

    out.push(line);
  }

  return out.join('\n');
}

type OpenMarker = Extract<DirectiveMarker, { kind: 'open' }>;

function markerOf(block: PartialBlock): DirectiveMarker | null {
  const b = block as BlockLike;
  if (b.type !== 'paragraph' || !Array.isArray(b.content)) return null;
  return parseDirectiveMarker(inlineText(b.content));
}

function withId(id: string | undefined, block: BlockLike): PartialBlock {
  return (id === undefined ? block : { id, ...block }) as PartialBlock;
}

/** `column` không nằm trong `columnList` không tồn tại được — trải phẳng children ra. */
function unwrapColumns(blocks: PartialBlock[]): PartialBlock[] {
  return blocks.flatMap((b) => {
    const x = b as BlockLike;
    return x.type === 'column' && Array.isArray(x.children) ? (x.children as PartialBlock[]) : [b];
  });
}

function build(m: OpenMarker, id: string | undefined, body: PartialBlock[]): PartialBlock[] {
  switch (m.name) {
    case 'callout': {
      // ĐỐI XỨNG với chiều xuất, đây là điều kiện để `matMat` nói thật: xuất phát
      // `:::callout{…}` + ĐOẠN THÂN + children + `:::`, nên nhập lại phải gom đúng
      // ngần ấy vào một callout. Mở/đóng đã khớp thì LUÔN dựng callout — trả thân ra
      // ngoài (bản cũ, khi thân không có đoạn nào) là mất kiểu khối im lặng.
      //
      // Thân là đoạn văn ĐỨNG NGAY ĐẦU, không phải đoạn văn đầu tiên tìm thấy ở bất kỳ
      // đâu: chiều xuất luôn đặt đoạn thân ngay sau dòng mở, nên chỉ vị trí 0 mới là
      // thân. Bản cũ dùng `findIndex` nên với markdown agent hay viết (`## Tiêu đề` rồi
      // mới đến chữ) nó nhặt đoạn ở GIỮA làm `content` → chữ nhảy lên TRƯỚC tiêu đề,
      // `PUT` rồi `GET` trả về khác thứ tự đã gửi mà `matMat` vẫn báo "không mất gì".
      const dauThan = body[0] as BlockLike | undefined;
      const doan = dauThan !== undefined && dauThan.type === 'paragraph' ? dauThan : null;
      // Con của chính đoạn thân (khối lồng dưới nó trước khi gấp) đứng TRƯỚC: chúng
      // vốn nằm ngay sau đoạn thân trong tài liệu gốc.
      const conCuaDoan = doan !== null && Array.isArray(doan.children) ? (doan.children as PartialBlock[]) : [];
      const con = unwrapColumns([...conCuaDoan, ...body.slice(doan === null ? 0 : 1)]);
      const calloutBlock: BlockLike = { type: 'callout', props: { tone: toneFromAttrs(m.attrs) }, content: doan?.content ?? [] };
      if (con.length > 0) calloutBlock.children = con;
      return [withId(id, calloutBlock)];
    }
    case 'toggle': {
      const title = m.label?.trim() || TOGGLE_DEFAULT_TITLE;
      return [withId(id, {
        type: 'toggleListItem',
        content: [{ type: 'text', text: title, styles: {} }],
        children: unwrapColumns(body),
      })];
    }
    case 'column': {
      const kids = unwrapColumns(body);
      return [withId(id, { type: 'column', props: { width: widthFromAttrs(m.attrs) }, children: kids.length > 0 ? kids : [{ type: 'paragraph', content: [] }] })];
    }
    case 'columns': {
      const cols = body.filter((b) => (b as BlockLike).type === 'column');
      const rest = body.filter((b) => (b as BlockLike).type !== 'column');
      if (cols.length >= 2) return [withId(id, { type: 'columnList', children: cols }), ...rest];
      return [...unwrapColumns(cols), ...rest];
    }
  }
}

type Seq = { items: PartialBlock[]; next: number; closed: boolean };

/**
 * Trần độ lồng directive. Vượt trần thì marker mở được coi là CHỮ (cùng đường với
 * "mở mà không có đóng"), không đệ quy thêm.
 *
 * Vì sao cần: `parseSeq` đệ quy theo từng marker MỞ, nên 6000 dòng `:::column` liên
 * tiếp làm tràn stack (`RangeError`) — 60 KB (`:::column\n` là 10 byte), lọt thoải mái
 * dưới trần thân 1 MB của `PUT /api/agent/pages/:id/content`, và route trả 500. Tài
 * liệu thật không lồng quá vài cấp; 64 là rộng rãi gấp nhiều lần mà vẫn cách xa giới
 * hạn stack.
 */
const DO_SAU_TOI_DA = 64;

/**
 * Đọc từ `start` tới khi gặp `:::` đóng (nếu `inside`) hoặc hết mảng. Mở lồng → đệ quy.
 * Mở mà không tìm được đóng: giữ đoạn đánh dấu làm chữ, phần đuôi đã đọc trong lượt
 * đệ quy đó dùng lại luôn — nó chính là kết quả của việc đọc tiếp ở cấp hiện tại
 * (lượt kia không gặp dòng đóng lạc nào, nếu gặp thì nó đã `closed`), nên directive
 * lồng bên trong vẫn gấp đúng mà không phải quét lại. ĐÂY là chỗ chặn chi phí bậc hai
 * cũ (n marker mở không đóng → n lượt quét dài O(n)), không phải cache nào cả: bản đầu
 * có thêm một `Map` nhớ kết quả theo `start` + `doSau`, nhưng `i` chỉ tăng trong mỗi
 * lượt và các lượt cùng độ sâu đọc những khoảng RỜI NHAU, nên không cặp `(start, doSau)`
 * nào bị hỏi hai lần — đã đo: ném lỗi ngay tại chỗ tra bảng thì 2652 test toàn repo vẫn
 * xanh. Cache đó đã gỡ; đừng thêm lại mà không có ca đo được nó chạm.
 */
function parseSeq(blocks: PartialBlock[], start: number, inside: boolean, doSau: number): Seq {
  const items: PartialBlock[] = [];
  let i = start;
  while (i < blocks.length) {
    const block = blocks[i];
    const m = markerOf(block);
    if (m === null) { items.push(block); i += 1; continue; }
    if (m.kind === 'close') {
      if (inside) return { items, next: i + 1, closed: true };
      items.push(block); i += 1; continue; // `:::` lạc → giữ chữ
    }
    if (doSau >= DO_SAU_TOI_DA) { items.push(block); i += 1; continue; }
    const inner = parseSeq(blocks, i + 1, true, doSau + 1);
    if (!inner.closed) {
      // Không dùng spread: `inner.items` có thể dài hàng nghìn phần tử, vượt trần số
      // đối số của một lời gọi hàm.
      items.push(block);
      for (const it of inner.items) items.push(it);
      i = inner.next;
      continue;
    }
    items.push(...build(m, (block as BlockLike).id, inner.items));
    i = inner.next;
  }
  return { items, next: i, closed: false };
}

/**
 * Gấp paragraph đánh dấu `:::` về block thật ở MỘT cấp mảng phẳng, rồi đệ quy vào
 * `children` mọi block trước khi khớp marker ở cấp này.
 *
 * `unwrap`: có trải phẳng `column` mồ côi (không nằm trong `columnList`) ở KẾT QUẢ
 * cấp này hay không. `false` chỉ dùng khi mảng đang đệ quy CHÍNH LÀ `children` của
 * một `columnList` THẬT (đã có sẵn, không phải vừa `build()` từ directive): các
 * phần tử `column` ở đó thuộc về columnList, `unwrapColumns` sẽ trải phẳng chúng
 * thành đoạn văn rời — phá hình mà xl-multi-column đòi hỏi (cột phải là `column`
 * con trực tiếp của `columnList`). Case `build()` cho `columns`/`column` tự lo
 * đúng hình của MÌNH, không phụ thuộc cờ này; cờ này chỉ chặn việc trải phẳng
 * `column` đã đúng chỗ.
 */
function foldInner(blocks: PartialBlock[], unwrap: boolean): PartialBlock[] {
  const sau = blocks.map((block) => {
    const b = block as BlockLike;
    if (!Array.isArray(b.children) || b.children.length === 0) return block;
    const laChildrenCuaColumnListThat = b.type === 'columnList';
    return { ...block, children: foldInner(b.children as PartialBlock[], !laChildrenCuaColumnListThat) } as PartialBlock;
  });
  const items = parseSeq(sau, 0, false, 0).items;
  return unwrap ? unwrapColumns(items) : items;
}

/** Gấp paragraph đánh dấu `:::` về block thật. Trả mảng MỚI; đệ quy vào `children` mọi block trước. */
export function foldDirectiveBlocks(blocks: PartialBlock[]): PartialBlock[] {
  return foldInner(blocks, true);
}
