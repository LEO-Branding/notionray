//
// Chiều XUẤT của hợp đồng directive (`directiveMarker.ts`): thay `callout`,
// `toggleListItem`, `columnList`/`column` bằng các ĐOẠN VĂN đánh dấu bao quanh
// thân, rồi để serializer chuẩn của BlockNote làm phần còn lại.
//
// Vì sao ở tầng block chứ không ở `toExternalHTML` + hậu xử lý HTML:
// `htmlToMarkdown.ts` của @blocknote/core 0.52.1 (case "div") chỉ
// `serializeChildren` — mọi `data-*` trên div mất trước khi có chỗ nào chen vào,
// và giữa HTML với markdown không có hook. Đã đo: serializer KHÔNG escape `:`,
// `[`, `]`, `{`, `}` trong đoạn văn, nên đoạn `:::callout{tone=warn}` ra nguyên
// văn. `toExternalHTML` của ba block giữ nguyên: sao chép sang ứng dụng ngoài vẫn
// là blockquote/details như trước.
//
// Các đoạn đánh dấu KHÔNG mang `id`: `blocksToMarkdownLossy` không ghi id ra markdown
// (khoá bằng test), nên id truyền lên chúng không bao giờ tới được chiều nhập — chiều
// nhập dùng id do parser cấp.
import type { PartialBlock } from './schema';
import { escapeLabel, toneHopLe, type BlockLike, type CalloutTone } from './directiveMarker';

function marker(text: string): PartialBlock {
  return { type: 'paragraph', content: [{ type: 'text', text, styles: {} }] } as PartialBlock;
}

/** Chữ thuần của inline content: chuỗi, mảng text, hoặc mẩu có `content` lồng (link). `pageLink` không chữ → ''. */
export function inlineText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((piece) => {
      if (piece === null || typeof piece !== 'object') return '';
      const p = piece as { text?: unknown; content?: unknown };
      if (typeof p.text === 'string') return p.text;
      return inlineText(p.content);
    })
    .join('');
}

/** Inline content có chữ thật hay không (`''`, `[]`, `undefined` đều là không). */
function coChu(content: unknown): boolean {
  return inlineText(content) !== '' || (Array.isArray(content) && content.length > 0);
}

/** Số dấu `:` ít nhất của một dòng đánh dấu — directive LÁ (không chứa directive nào). */
const DAU_TOI_THIEU = 3;

/**
 * `doSau` = độ lồng directive SÂU NHẤT chứa trong `blocks` (0 = không có directive
 * nào). Nhờ nó, số dấu của một directive tính TỪ DƯỚI LÊN: `DAU_TOI_THIEU + doSau
 * của thân`, nên vỏ ngoài luôn nhiều hơn ruột đúng một dấu.
 *
 * Vì sao bắt buộc chứ không phải làm đẹp: `remark-directive` phía blog đóng một
 * container ở dòng đóng ĐẦU TIÊN CÙNG ĐỘ DÀI, và chỉ coi là lồng khi vỏ ngoài nhiều
 * dấu hơn. Phát cả loạt `:::` thì blog cắt sai ngay ở ruột rồi in nguyên
 * văn phần còn lại — bài lên web lộ chữ `:::`, không có triệu chứng nào ở notion-test.
 */
type MoRong = { blocks: PartialBlock[]; doSau: number };

function daU(soDau: number): string {
  return ':'.repeat(soDau);
}

/** Một `column` con của `columnList`: số dấu của nó do THÂN của chính nó quyết định. */
function moRongCot(col: unknown): MoRong {
  const c = (col ?? {}) as BlockLike;
  const than = moRong(Array.isArray(c.children) ? (c.children as PartialBlock[]) : []);
  const d = daU(DAU_TOI_THIEU + than.doSau);
  // `width` chỉ phát khi khác 1: cột đều nhau là mặc định của xl-multi-column, phát
  // `{width=1}` cho mọi cột chỉ làm markdown ồn. Khác 1 mà không phát là mất bố cục
  // im lặng — đúng thứ gate `matMat` được dựng ra để chặn.
  const rong = typeof c.props?.width === 'number' ? c.props.width : 1;
  const thuocTinh = rong === 1 ? '' : `{width=${rong}}`;
  return { blocks: [marker(`${d}column${thuocTinh}`), ...than.blocks, marker(d)], doSau: than.doSau + 1 };
}

function moRong(blocks: PartialBlock[]): MoRong {
  const ra: PartialBlock[] = [];
  let doSau = 0;

  for (const block of blocks) {
    const b = block as BlockLike;
    const con = () => moRong(Array.isArray(b.children) ? (b.children as PartialBlock[]) : []);

    switch (b.type) {
      case 'callout': {
        const kids = con();
        const d = daU(DAU_TOI_THIEU + kids.doSau);
        const tone: CalloutTone = toneHopLe(b.props?.tone);
        // Callout không có chữ thì KHÔNG phát đoạn thân: một paragraph rỗng chỉ ra thêm
        // dòng trống rồi bốc hơi lúc parse, nên phát nó làm chuỗi xuất khác chuỗi nhập
        // ở chính ca chiều nhập đọc lại được (`::: callout` mở đầu bằng heading).
        const than = coChu(b.content) ? [{ type: 'paragraph', content: b.content } as PartialBlock] : [];
        ra.push(marker(`${d}callout{tone=${tone}}`), ...than, ...kids.blocks, marker(d));
        doSau = Math.max(doSau, kids.doSau + 1);
        break;
      }
      case 'toggleListItem': {
        const kids = con();
        const d = daU(DAU_TOI_THIEU + kids.doSau);
        ra.push(marker(`${d}toggle[${escapeLabel(inlineText(b.content))}]`), ...kids.blocks, marker(d));
        doSau = Math.max(doSau, kids.doSau + 1);
        break;
      }
      case 'columnList': {
        const conCua = Array.isArray(b.children) ? b.children : [];
        // MỘT cột duy nhất không phải bố cục cột — phát thẳng thân nó, không vỏ.
        // Chiều nhập cố ý trải phẳng ca này (`cols.length >= 2` mới dựng `columnList`,
        // cùng điều `fixColumnList` của xl-multi-column làm ở editor sống), nên phát vỏ
        // ra là dựng một chuỗi mà chính chiều nhập của mình đọc lại thành khác: bố cục
        // thành đoạn văn phẳng, `matMat` im lặng vì callout/cột không nằm trong
        // `LOAI_MAT_MAT`. Không phát thì vòng xuất → nhập khép.
        //
        // Bỏ vỏ là bỏ một cấp lồng thật, nên `doSau` lấy nguyên của thân: directive bên
        // trong phải tụt về đúng số dấu của chính nó, không giữ số dấu của vỏ đã mất.
        const cotDon = conCua.length === 1 ? ((conCua[0] ?? {}) as BlockLike) : null;
        if (cotDon !== null && cotDon.type === 'column') {
          const than = moRong(Array.isArray(cotDon.children) ? (cotDon.children as PartialBlock[]) : []);
          ra.push(...than.blocks);
          doSau = Math.max(doSau, than.doSau);
          break;
        }
        // Con KHÔNG phải `column` (dữ liệu hỏng) đi thẳng, không bọc marker cột: bọc
        // vào là dựng ra một cột không có trong tài liệu gốc.
        const phan = conCua.map((child) =>
          ((child ?? {}) as BlockLike).type === 'column' ? moRongCot(child) : moRong([child as PartialBlock]),
        );
        // `columnList` luôn từ 4 dấu trở lên: ruột ít nhất là các `column` 3 dấu.
        const trong = Math.max(1, ...phan.map((x) => x.doSau));
        const d = daU(DAU_TOI_THIEU + trong);
        ra.push(marker(`${d}columns`), ...phan.flatMap((x) => x.blocks), marker(d));
        doSau = Math.max(doSau, trong + 1);
        break;
      }
      default: {
        const kids = con();
        ra.push(kids.blocks.length > 0 ? ({ ...block, children: kids.blocks } as PartialBlock) : block);
        doSau = Math.max(doSau, kids.doSau);
      }
    }
  }

  return { blocks: ra, doSau };
}

/** Trả mảng MỚI; không sửa mảng vào. Đệ quy vào `children` của mọi block. */
export function expandDirectiveBlocks(blocks: PartialBlock[]): PartialBlock[] {
  return moRong(blocks).blocks;
}
