import type { Block, Page } from '../models/types';
import { createId } from '../utils/id';
// type-only: bị erase lúc build, không kéo yjs vào graph runtime của persistence.
import type { CategoryMeta } from '../collab/workspace';
// Giá trị thật (không type-only): `cotModel.ts` có 0 dòng import nên không kéo
// theo gì nặng — khác `DANG_ACCENT_IMPORT` bên dưới, ở đây KHÔNG chép lại logic
// vì `parseCauHinhCot`/`serializeCauHinhCot` không hề đụng tầng collab/yjs.
import { parseCauHinhCot, serializeCauHinhCot } from '../blocknote/cot/cotModel';
// Giá trị thật (không type-only), cùng lý do cotModel.ts ngay trên:
// `collab/baiBlog.ts` không hề đụng tầng collab/yjs (0 dòng import), nên an
// toàn để storage.ts value-import. Ràng buộc đó được canh bằng gate riêng
// "baiBlog.ts phải giữ 0 phụ thuộc" trong storage.test.ts — gate song sinh của
// gate cotModel.ts, KHÔNG phải cùng một gate (mỗi describe đọc đúng một file).
import {
  laTrangThaiBai, chuanHoaSeoNhap, serializeSeoBai,
  chuanHoaDichPhatHanh, chuanHoaGhiChuPhatHanh, laHenDang,
} from '../collab/baiBlog';
import { chuanHoaNhan } from '../collab/nhan';
import { t } from '../i18n';
import { chuanHoaTomTat } from '../collab/tomTat';
// Chốt allowlist scheme dùng chung với thẻ `prompt` — xem src/lib/safeUrl.ts.
import { isSafeBlockUrl } from '../lib/safeUrl';

export interface AppState {
  version: number;
  pages: Page[];
  activePageId: string | null;
  /** Danh sách nhóm trang (tab sidebar) — vắng mặt ở bản export cũ (hợp lệ:
   * mọi trang coi là chưa phân loại). */
  categories?: CategoryMeta[];
}

/**
 * Kết quả của `loadState`: `readOnly` CHỈ có mặt khi bản gốc trên đĩa KHÔNG
 * sao lưu được — khi đó App không được phép auto-save, vì state rỗng ghi đè
 * lên key chính đồng nghĩa mất vĩnh viễn thứ duy nhất còn cứu được. Dùng
 * optional-chỉ-khi-true thay vì boolean bắt buộc để mọi đường bình thường
 * giữ nguyên shape `AppState` (và các `toEqual` trong test cũ không vỡ).
 */
export type LoadedAppState = AppState & {
  readOnly?: true
  /**
   * Số URL bị chốt an toàn ép về rỗng trong lần load này (vắng mặt khi = 0).
   *
   * Cùng lý do optional-chỉ-khi-có với `readOnly`: đường bình thường phải giữ
   * nguyên shape `AppState`. Bên gọi dùng con số này để NÓI RA việc đã lược —
   * bản gốc lúc đó đã nằm ở khoá `:corrupt` (xem `backupBeforeStrip`).
   */
  urlBiChan?: number
}

export const STORAGE_KEY = 'notion-test:app-state';

/**
 * Nơi cất nguyên văn payload KHÔNG đọc nổi, trước khi app ghi state mặc định đè
 * lên khoá chính. Không có khoá này thì `loadState` trả state rỗng →
 * `useEffect` của `App.tsx` `saveState` sau cửa sổ debounce 400ms đầu tiên → ghi chú của người dùng
 * biến mất vĩnh viễn, im lặng, chỉ vì một field vỏ ngoài bị sai kiểu.
 */
export const STORAGE_BACKUP_KEY = `${STORAGE_KEY}:corrupt`;

export const CURRENT_VERSION = 2;

export function createDefaultState(): AppState {
  return { version: CURRENT_VERSION, pages: [], activePageId: null };
}

// ---------------------------------------------------------------------------
// Định dạng block CŨ (version 1) — union 8 loại tự chế, đã bị xóa khỏi
// `src/models/types.ts` khi chuyển sang BlockNote. Khai lại ở đây (và CHỈ ở đây)
// vì migration là nơi duy nhất còn cần biết shape cũ; không khôi phục union này
// vào models/types.ts để phần còn lại của app chỉ thấy đúng một định dạng block.
// ---------------------------------------------------------------------------
type BlockV1 =
  | { id: string; type: 'paragraph'; text: string }
  | { id: string; type: 'heading'; level: 1 | 2 | 3; text: string }
  | { id: string; type: 'todo'; text: string; checked: boolean }
  | { id: string; type: 'bulleted-list-item'; text: string }
  | { id: string; type: 'quote'; text: string }
  | { id: string; type: 'divider' }
  | { id: string; type: 'code'; code: string; language?: string }
  | { id: string; type: 'markdown'; text: string };

/** Inline content của BlockNote cho một đoạn text thuần, không style. */
function inlineText(text: string) {
  return [{ type: 'text' as const, text, styles: {} }];
}

const DEFAULT_TEXT_PROPS = {
  backgroundColor: 'default',
  textColor: 'default',
  textAlignment: 'left',
} as const;

/**
 * Các loại block v1 mang nội dung ở top-level `text`.
 * `satisfies` để nếu union `BlockV1` đổi tên type thì tsc báo ngay tại đây;
 * kiểu `ReadonlySet<string>` để `.has()` nhận được một `string` bất kỳ từ JSON.
 */
const V1_TEXT_TYPES: ReadonlySet<string> = new Set([
  'paragraph',
  'heading',
  'todo',
  'bulleted-list-item',
  'quote',
  'markdown',
] as const satisfies readonly BlockV1['type'][]);

// Custom block của app, khai TẠI CHỖ thay vì import `src/blocknote/schema.ts`:
// file schema đó kéo theo React + mermaid + chart.js, không được phép lọt vào
// tầng persistence. Đổi lại, `storage.test.ts` có một test khoá đồng bộ, đối chiếu
// tập type dưới đây với `Object.keys(schema.blockSchema)` của schema thật.
// `satisfies readonly Block['type'][]` là chốt chặn COMPILE-TIME, chi phí runtime
// bằng 0: `Block` được import dạng `import type` nên bị xoá hoàn toàn lúc compile,
// không kéo React/mermaid/chart.js vào tầng này. Gõ nhầm tên ('charrt') hay đổi
// tên custom block trong schema mà quên sửa ở đây sẽ đỏ ngay tại dòng này, thay
// vì tới lúc chạy mới bị bọc nhầm thành paragraph trên máy người dùng.
const APP_CUSTOM_BLOCK_TYPES = [
  'mermaid',
  'chart',
  'youtube',
  'dubtrack',
  'prompt',
  'promptluoi',
  'formQuestion',
  'formSummary',
  'quoteTable',
  'progressTable',
  // Block của kiểu trình bày tài liệu. KHÔNG có prop `source` nên chúng
  // cố ý đứng ngoài `SOURCE_BLOCK_TYPES` bên dưới.
  'callout',
  'docHero',
  'docTag',
  // Hai block của gói `@blocknote/xl-multi-column` (qua `withMultiColumn` trong
  // schema.ts). Chúng KHÔNG phải block tự viết, nhưng vẫn phải có mặt ở đây:
  // `isKnownV2BlockType` là danh sách trắng theo TÊN, nó không biết block đến từ
  // đâu. Thiếu chúng thì nhập một file backup có bố cục hai cột sẽ bọc cả lưới
  // thành paragraph — mất sạch nội dung hai cột, im lặng.
  'columnList',
  'column',
] as const satisfies readonly Block['type'][];

/**
 * Block MẶC ĐỊNH của BlockNote, liệt kê TAY.
 *
 * Vì sao không `Object.keys(defaultBlockSpecs)`: đó là import GIÁ TRỊ, và
 * `storage.ts` nằm trên đồ thị import TĨNH của entry (qua `DataSection` ←
 * `App`) — một lời gọi `Object.keys` như vậy kéo trọn @blocknote/core +
 * prosemirror vào đường tải đầu tiên của app, thứ mà toàn bộ cơ chế lazy của
 * Editor sinh ra để tránh. Ở đây chỉ cần cái TÊN, mà tên thì không cần code.
 *
 * `storage.test.ts` khoá danh sách này khớp `Object.keys(defaultBlockSpecs)`
 * thật — file test import thoải mái vì test không đi vào bundle. Nâng cấp
 * BlockNote mà bộ block đổi thì gate đó đỏ, không phải im lặng lệch.
 */
export const DEFAULT_BLOCK_TYPES = [
  'audio',
  'bulletListItem',
  'checkListItem',
  'codeBlock',
  'divider',
  'file',
  'heading',
  'image',
  'numberedListItem',
  'paragraph',
  'quote',
  'table',
  'toggleListItem',
  'video',
] as const;

const V2_BLOCK_TYPES: ReadonlySet<string> = new Set<string>([
  ...DEFAULT_BLOCK_TYPES,
  ...APP_CUSTOM_BLOCK_TYPES,
]);

// Tập con của `APP_CUSTOM_BLOCK_TYPES`: chỉ những block có prop `source`.
//
// Tách riêng CÓ CHỦ ĐÍCH, đừng gộp lại. Dùng chung danh sách kia thì mỗi custom
// block mới thêm vào schema sẽ TỰ ĐỘNG rơi vào `normalizeCustomSourceProps` và
// bị tiêm `source: ''` — một prop không tồn tại trong propSchema của nó. Đúng
// điều đã xảy ra khi bốn block template (dùng prop `data`) được thêm vào danh
// sách kia để phục vụ `isKnownV2BlockType`. `storage.test.ts` ghim ca này bằng
// test reference-identity.
const SOURCE_BLOCK_TYPES: ReadonlySet<string> = new Set(
  ['mermaid', 'chart', 'youtube', 'dubtrack', 'prompt', 'promptluoi'] as const satisfies readonly Block['type'][],
);

/** `type` này có phải một block mà editor BlockNote của app dựng được không? */
export function isKnownV2BlockType(type: string): boolean {
  return V2_BLOCK_TYPES.has(type);
}

/**
 * Ép `props.source` của block mermaid/chart về string, hoặc `undefined` nếu vốn
 * đã đúng kiểu (để bên gọi giữ nguyên reference cũ).
 *
 * BlockNote SUY RA kiểu `string` cho prop này từ `propSchema.source.default`,
 * nhưng KHÔNG kiểm chứng giá trị nạp vào từ `initialContent`. Một `source` là
 * object (localStorage bị sửa tay, dữ liệu từ bản khác) đi thẳng vào JSX của
 * `MermaidBlock` → React ném "Objects are not valid as a React child" → sập cả
 * cây, đúng lớp lỗi màn-hình-trắng. `chart` may mắn hơn vì `parseChartSpec` là
 * validator thật, nhưng chuẩn hoá ở ranh giới dữ liệu là chỗ đúng cho cả hai.
 *
 * Dùng `JSON.stringify` thay vì `String()`: `String({a:1})` cho ra
 * "[object Object]" — mất sạch nội dung; chuỗi JSON thì người dùng còn đọc và
 * sửa lại được.
 */
function normalizeCustomSourceProps(
  candidate: Record<string, unknown>,
): Record<string, unknown> | undefined {
  if (typeof candidate.type !== 'string' || !SOURCE_BLOCK_TYPES.has(candidate.type)) {
    return undefined;
  }

  const props = (
    typeof candidate.props === 'object' && candidate.props !== null ? candidate.props : {}
  ) as Record<string, unknown>;
  if (typeof props.source === 'string') return undefined;

  const source =
    props.source === undefined || props.source === null
      ? ''
      : (JSON.stringify(props.source) ?? String(props.source));
  return { ...props, source };
}

/**
 * Đếm số `props.url` bị ép về rỗng trong lần `normalizeState` GẦN NHẤT.
 *
 * WHY biến ở cấp module thay vì tham số truyền tay: đường đi từ `normalizeState`
 * xuống `normalizeUrlProp` chạy qua `migratePage` → `migrateBlockV1ToV2` (đệ quy
 * theo `children`) → `normalizeUntrustedProps`. Luồn một accumulator qua cả bốn
 * chữ ký chỉ để đếm sẽ làm hỏng giao kèo "trả `undefined` khi không có gì phải
 * sửa" ở từng tầng.
 *
 * An toàn vì `normalizeState` đồng bộ và KHÔNG đệ quy vào chính nó (bốn điểm gọi:
 * `migrate`, `parseImportedState`, `normalizeImportedBlocks`, `loadState` — không
 * cái nào lồng trong cái nào), còn JS thì đơn luồng: không có cửa sổ nào để hai
 * lần đếm chồng lên nhau.
 */
let soUrlBiChan = 0;

/** Số URL bị chặn trong lần `normalizeState` gần nhất. */
function docSoUrlBiChan(): number {
  return soUrlBiChan;
}

/**
 * Ép `props.url` không an toàn về chuỗi rỗng, hoặc `undefined` nếu không có gì
 * phải sửa (để bên gọi giữ nguyên reference cũ).
 *
 * Chuỗi rỗng chứ không phải xoá hẳn prop: '' là giá trị mặc định của
 * `propSchema.url` trong BlockNote và cả 4 block đều render placeholder
 * ("Add file"/"Add image"…) khi gặp nó — người dùng thấy ngay là có gì đó bị
 * chặn thay vì gặp một block vỡ.
 *
 * KHÔNG cất URL gốc sang một prop khác của chính block: ĐÃ ĐO trên
 * @blocknote/core 0.52.1 rằng editor lược sạch prop nằm ngoài `propSchema`
 * (`{url:'', urlBiChan:'data:image/svg+xml;…'}` đi vào, `editor.document` trả ra
 * chỉ còn textAlignment/backgroundColor/name/url/caption/showPreview). Bytes gốc
 * vì vậy chỉ sống tới lần người dùng MỞ trang đó — không phải một đường cứu dữ
 * liệu. Đường cứu thật nằm ở `loadState`: sao lưu nguyên văn bytes trên đĩa
 * TRƯỚC khi bản đã lược được ghi đè (xem `backupBeforeStrip`).
 */
function normalizeUrlProp(props: Record<string, unknown>): Record<string, unknown> | undefined {
  if (typeof props.url !== 'string' || isSafeBlockUrl(props.url)) return undefined;
  soUrlBiChan += 1;
  return { ...props, url: '' };
}

/**
 * Chuẩn hoá `props` KHÔNG TIN CẬY của một block v2 có `type` hợp lệ. Trả
 * `undefined` khi không có gì phải sửa. Hai luật chạy nối tiếp nhau để một
 * block vừa hỏng `source` vừa có `url` độc không lọt luật thứ hai.
 */
function normalizeUntrustedProps(
  candidate: Record<string, unknown>,
): Record<string, unknown> | undefined {
  const sourceFixed = normalizeCustomSourceProps(candidate);
  const props =
    sourceFixed ??
    ((typeof candidate.props === 'object' && candidate.props !== null
      ? candidate.props
      : {}) as Record<string, unknown>);
  return normalizeUrlProp(props) ?? sourceFixed;
}

/**
 * Nhận diện block CÒN Ở ĐỊNH DẠNG v1 — guard BẮT BUỘC, không phải phòng thủ thừa.
 *
 * Bối cảnh: trong cửa sổ các feature F006–F015, app đã ghi block ở định dạng
 * BlockNote NHƯNG state vẫn mang `version: 1` (vì `CURRENT_VERSION` lúc đó chưa
 * được bump). Sau khi bump lên 2, `loadState` sẽ chạy migrate lên chính những
 * block đã là v2 đó. Không có guard này thì: `paragraph`/`quote` bị đọc
 * `oldBlock.text` (undefined) → xoá trắng nội dung; `heading` mất `props.level`;
 * `bulletListItem`/`checkListItem`/`codeBlock`/`mermaid`/`chart` rơi vào nhánh
 * mặc định → mất trắng cả `props.source` của mermaid/chart. Đây là dữ liệu có
 * thật trên máy người dùng.
 *
 * Nhận diện dựa trên ĐẶC TRƯNG SHAPE v1 (positive detection) thay vì chỉ kiểm tra
 * `'props' in block`, vì bốn tên type `paragraph`/`heading`/`quote`/`divider` tồn
 * tại ở CẢ hai định dạng, còn custom block `mermaid`/`chart` thì không thuộc v1:
 *   - v1 để nội dung ở top-level `text` (v2 luôn để trong `content`);
 *   - v1 dùng type `'code'` với field `code` (v2 dùng `'codeBlock'` + `content`);
 *   - v1 `divider` là block trần, không có `props`/`children` (v2 luôn có cả hai).
 * Mọi shape không khớp đều được coi là "không phải v1" và đi tiếp qua
 * `passThroughV2Block` — chọn giữ dữ liệu thay vì đoán và làm hỏng nó.
 */
function isBlockV1(block: unknown): block is BlockV1 {
  if (typeof block !== 'object' || block === null) return false;
  const candidate = block as Record<string, unknown>;

  if (typeof candidate.type !== 'string') return false;
  if (V1_TEXT_TYPES.has(candidate.type) && typeof candidate.text === 'string') return true;
  if (candidate.type === 'code' && typeof candidate.code === 'string') return true;
  // Hai điều kiện `props`/`children` KHÔNG thay đổi hành vi (map lại một divider v2
  // cho ra đúng chính nó — thao tác idempotent). Giữ lại thuần tuý để mệnh đề này
  // đọc lên đúng nghĩa "divider v1 là block trần", không phải vì nó bảo vệ điều gì.
  if (
    candidate.type === 'divider' &&
    candidate.props === undefined &&
    candidate.children === undefined
  ) {
    return true;
  }
  return false;
}

/**
 * Xử lý block KHÔNG phải v1. Ba khả năng, hàm này lọc theo `type`:
 *   1. block v2 hợp lệ → đi qua nguyên vẹn, CHỈ cấp `id` mới khi thiếu (xem
 *      `missingId` trong thân hàm — nguồn nhập từ ngoài như markdown import đưa
 *      vào block chưa từng qua editor nên chưa có id, không phải rác);
 *   2. `type` không có trong schema → bọc lại (xem dưới);
 *   3. `type` HỢP LỆ nhưng shape rác → vẫn đi qua ở nhánh 1. Chấp nhận có ý thức:
 *      trong 16 type của schema chỉ `table` còn ném khi shape hỏng (`{type:'table'}`
 *      không có `content`, hoặc `content` không phải mảng). Không lọc nhánh này vì
 *      `table` không thuộc union v1 — nó chỉ có thể do chính BlockNote ghi ra, tức
 *      shape đã hợp lệ; kiểm shape đầy đủ cho mọi type sẽ phải chép lại toàn bộ
 *      schema của BlockNote vào đây để đổi lấy một ca xác suất ~0.
 *
 * Không thể cho rác đi qua nguyên vẹn: `BlockNoteEditor.create({ initialContent })`
 * NÉM khi gặp một block type không có trong schema, mà `Editor.tsx` gọi
 * `useCreateBlockNote` ngay trong thân render và app không có ErrorBoundary → màn
 * hình trắng; reload cũng trắng vì localStorage vẫn còn dữ liệu xấu, tức người dùng
 * bị khoá ngoài TOÀN BỘ ghi chú của mình. Cũng không thể vứt block đi (mất dữ liệu).
 * Lối thoát giữ được cả hai: bọc nguyên JSON gốc vào một paragraph — app vẫn mở
 * được và người dùng vẫn đọc/copy lại được nội dung.
 */
function passThroughV2Block(block: unknown): Block {
  const candidate = (typeof block === 'object' && block !== null ? block : {}) as Record<
    string,
    unknown
  >;

  if (typeof candidate.type === 'string' && isKnownV2BlockType(candidate.type)) {
    // `type` hợp lệ Ở CẤP NÀY vẫn chưa đủ để cho đi thẳng: BlockNote dựng CẢ CÂY
    // tài liệu, nên một block type lạ nằm trong `children` (người dùng thụt lề
    // bằng Tab là ra block lồng) ném đúng cùng lỗi và cũng cho ra màn hình trắng.
    // Đệ quy qua `migrateBlockV1ToV2` để mọi tầng đều được lọc cùng một luật.
    const children = candidate.children;
    const hasChildren = Array.isArray(children) && children.length > 0;
    const normalizedProps = normalizeUntrustedProps(candidate);
    // Block v2 "lành lặn" trong dữ liệu localStorage LUÔN có id (BlockNote tự gán
    // lúc tạo). Nhưng nguồn nhập từ ngoài (markdown import qua `normalizeImportedBlocks`)
    // đưa vào block chưa từng đi qua editor — thiếu id là hợp lệ, không phải rác.
    const missingId = typeof candidate.id !== 'string' || candidate.id === '';

    // Không có gì cần sửa thì trả về ĐÚNG reference cũ — rẻ hơn, và giữ nguyên
    // giao kèo "block v2 lành lặn không hề bị đụng vào".
    if (!hasChildren && normalizedProps === undefined && !missingId) return block as Block;

    return {
      ...candidate,
      ...(missingId ? { id: createId() } : {}),
      ...(normalizedProps === undefined ? {} : { props: normalizedProps }),
      ...(hasChildren ? { children: (children as unknown[]).map(migrateBlockV1ToV2) } : {}),
    } as Block;
  }

  return {
    id: typeof candidate.id === 'string' && candidate.id !== '' ? candidate.id : createId(),
    type: 'paragraph',
    props: { ...DEFAULT_TEXT_PROPS },
    // `JSON.stringify` trả `undefined` với `undefined`/hàm — `?? String(block)` để
    // `inlineText` luôn nhận một string.
    content: inlineText(JSON.stringify(block) ?? String(block)),
    children: [],
  };
}

function normalizeHeadingLevel(level: unknown): 1 | 2 | 3 {
  return level === 2 || level === 3 ? level : 1;
}

/**
 * Một paragraph rỗng dựng bằng LITERAL, không qua `models/factory.ts`: factory
 * dựng một `BlockNoteEditor` ở module scope để lấy shape mẫu, và tầng
 * persistence không được kéo theo chi phí đó. Shape dưới đây trùng với literal
 * mà `passThroughV2Block` vẫn trả về và đã được chứng minh là editor dựng được.
 */
function emptyParagraphBlock(): Block {
  return {
    id: createId(),
    type: 'paragraph',
    props: { ...DEFAULT_TEXT_PROPS },
    content: [],
    children: [],
  };
}

/**
 * Map MỘT block v1 sang block BlockNote (v2).
 *
 * Ghi chú về hai trường hợp không map 1-1 được:
 *
 * - `markdown`: BlockNote không có block "markdown". Cách đúng nhất về mặt hiển
 *   thị là `editor.tryParseMarkdownToBlocks`, nhưng hàm đó BẤT ĐỒNG BỘ và cần
 *   một editor instance — dùng nó sẽ kéo theo async hoá cả `migrate` →
 *   `loadState` → `App`. Trade-off đã chốt: giữ SYNC, đổ nguyên văn text thô vào
 *   MỘT paragraph. Mất phần render markdown (dấu `#`, `-`... hiện dạng chữ), đổi
 *   lại KHÔNG mất một ký tự nào của người dùng. Ký tự `\n` là an toàn: BlockNote
 *   tự tách text theo `\n` và chèn node `hardBreak`, nên xuống dòng vẫn giữ được.
 *
 * - `divider`: BlockNote 0.52 CÓ sẵn block `divider` trong `defaultBlockSpecs`,
 *   nên map thẳng 1-1, không cần fallback.
 *
 * Tham số là `unknown` chứ không phải `BlockV1`: đầu vào thật đến từ
 * `JSON.parse(localStorage)` nên chưa được kiểm chứng, và với kiểu `BlockV1` thì
 * TypeScript thu hẹp nhánh `!isBlockV1(...)` về `never` — biến nhánh quan trọng
 * nhất (cho block v2 đi qua) thành code chết về mặt kiểu và buộc phải `as` để bịt
 * miệng compiler đang nói đúng.
 */
export function migrateBlockV1ToV2(oldBlock: unknown): Block {
  if (!isBlockV1(oldBlock)) return passThroughV2Block(oldBlock);

  switch (oldBlock.type) {
    case 'paragraph':
      return {
        id: oldBlock.id,
        type: 'paragraph',
        props: { ...DEFAULT_TEXT_PROPS },
        content: inlineText(oldBlock.text),
        children: [],
      };

    case 'heading':
      return {
        id: oldBlock.id,
        type: 'heading',
        // `isBlockV1` nhận diện heading chỉ qua `type` + `text`, nên `level` tới
        // đây vẫn là giá trị chưa kiểm chứng từ JSON. BlockNote chỉ chấp nhận
        // 1|2|3; `level: 7` hay `level` thiếu hẳn làm `BlockNoteEditor.create`
        // ném → màn hình trắng. Ép về 1 (mặc định của BlockNote) thay vì để lọt.
        props: { ...DEFAULT_TEXT_PROPS, level: normalizeHeadingLevel(oldBlock.level) },
        content: inlineText(oldBlock.text),
        children: [],
      };

    case 'todo':
      return {
        id: oldBlock.id,
        type: 'checkListItem',
        // `checked` cũng chưa được kiểm chứng (xem ghi chú ở `heading`): schema
        // của BlockNote khai boolean, một chuỗi "yes" lọt qua sẽ làm editor ném.
        props: { ...DEFAULT_TEXT_PROPS, checked: oldBlock.checked === true },
        content: inlineText(oldBlock.text),
        children: [],
      };

    case 'bulleted-list-item':
      return {
        id: oldBlock.id,
        type: 'bulletListItem',
        props: { ...DEFAULT_TEXT_PROPS },
        content: inlineText(oldBlock.text),
        children: [],
      };

    case 'quote':
      // `quote` của BlockNote KHÔNG có prop `textAlignment` (khác các block text
      // còn lại), nên không trải DEFAULT_TEXT_PROPS vào đây.
      return {
        id: oldBlock.id,
        type: 'quote',
        props: { backgroundColor: 'default', textColor: 'default' },
        content: inlineText(oldBlock.text),
        children: [],
      };

    case 'divider':
      return {
        id: oldBlock.id,
        type: 'divider',
        props: {},
        content: undefined,
        children: [],
      };

    case 'code':
      return {
        id: oldBlock.id,
        type: 'codeBlock',
        props: { language: oldBlock.language ?? 'text' },
        content: inlineText(oldBlock.code),
        children: [],
      };

    case 'markdown':
      return {
        id: oldBlock.id,
        type: 'paragraph',
        props: { ...DEFAULT_TEXT_PROPS },
        content: inlineText(oldBlock.text),
        children: [],
      };
  }
}

// Khai TẠI CHỖ chứ không import từ `src/collab/workspace.ts`: `storage.ts` là
// tầng persistence, nó không được phụ thuộc ngược lên tầng collab — đường import
// đó kéo yjs vào mọi chỗ chỉ cần parse một file JSON. Bản sao có gate canh ở
// `storage.test.ts` ("hai bản DANG_ACCENT không trôi lệch").
const DANG_ACCENT_IMPORT = /^#[0-9a-f]{6}$/i;

/**
 * Chuẩn hoá `cauHinhCot` của một trang trong file import.
 *
 * KHÔNG truyền thẳng chuỗi thô như `layout`/`accent`: file import không đi qua
 * `setCauHinhCot` (cửa duy nhất kiểm trần byte 4096 lúc GHI ở `collab/workspace.ts`),
 * nên một file chỉnh tay/hỏng có thể nhét một `cauHinhCot` khổng lồ thẳng vào
 * Y.Doc rồi đi ra route công khai không auth — đúng thứ trần byte đó được sinh
 * ra để chặn. Đi qua `parseCauHinhCot` (khoan dung, tự bỏ luật hỏng) rồi
 * `serializeCauHinhCot` (ép lại trần) vừa chuẩn hoá cấu trúc vừa đóng đường vượt
 * trần qua import — cùng tinh thần "khoan dung" của `docLuat`/`docLuaChon`.
 *
 * Trả `undefined` khi rỗng/hỏng/vượt trần: cấu hình rỗng không được PHÉP mọc
 * field (cùng lý do `setCauHinhCot` xoá field khi rỗng), và garbage/vượt trần
 * bị lặng lẽ bỏ — trang vẫn nhập được bình thường, chỉ mất mỗi luật tô màu.
 */
function normalizeImportedCauHinhCot(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cauHinh = parseCauHinhCot(raw);
  if (cauHinh.luat.length === 0 && cauHinh.luaChon.length === 0) return undefined;
  return serializeCauHinhCot(cauHinh) ?? undefined;
}

function migratePage(page: unknown): Page {
  const source = (typeof page === 'object' && page !== null ? page : {}) as Record<string, unknown>;
  const blocks = Array.isArray(source.blocks) ? source.blocks.map(migrateBlockV1ToV2) : [];
  const cauHinhCot = normalizeImportedCauHinhCot(source.cauHinhCot);
  // Khoan dung y hệt cauHinhCot ngay trên: parse rồi ghi lại chuẩn hoá thay vì
  // truyền thẳng chuỗi thô, đóng đường một file chỉnh tay nhét rác/JSON hỏng
  // thẳng vào Y.Doc. `chuanHoaSeoNhap` (không phải `parseSeoBai` trần) vì nó ÉP
  // TRẦN luôn — `parseSeoBai` cố tình không cắt, và một title quá khổ lọt được
  // vào Y.Doc sẽ khoá cứng panel SEO ở mọi lượt ghi sau đó.
  const seoNhap = chuanHoaSeoNhap(source.seo);
  // Đích là danh sách TÊN cấu hình → mục hỏng BỎ chứ không cắt (cắt tên là
  // đổi địa chỉ); ghi chú là chữ hiển thị → cắt 500. Cùng vai trò hai dòng trên.
  const dichNhap = chuanHoaDichPhatHanh(source.dichPhatHanh);
  const ghiChuNhap = chuanHoaGhiChuPhatHanh(source.ghiChuPhatHanh);
  // W3: tóm tắt là một dòng chữ hiển thị cho agent → gộp khoảng trắng + cắt 200.
  const tomTatNhap = chuanHoaTomTat(source.tomTat);
  // A2: nhãn cũng là danh sách chữ tự do → mục hỏng BỎ, trùng GỘP (chuanHoaNhan).
  const nhanNhap = chuanHoaNhan(source.nhan);

  return {
    // Page hỏng/thiếu id được GIỮ LẠI (không loại bỏ — sẽ mất nội dung của người
    // dùng) và cấp một id mới thay vì fallback chuỗi rỗng: nhiều page cùng id ''
    // sẽ đụng nhau ở key React và ở logic chọn/xoá page theo id.
    id: typeof source.id === 'string' && source.id !== '' ? source.id : createId(),
    title: typeof source.title === 'string' ? source.title : '',
    // Phase 7: cây trang + icon đi qua đường export/import (backup) — giữ lại
    // khi đúng kiểu, để nhập lại không làm phẳng cây. Trỏ tới trang không có
    // trong file thì importIntoWorkspace tự đưa về gốc.
    ...(typeof source.parentId === 'string' && source.parentId !== ''
      ? { parentId: source.parentId }
      : {}),
    ...(typeof source.icon === 'string' && source.icon !== '' ? { icon: source.icon } : {}),
    ...(typeof source.categoryId === 'string' && source.categoryId !== ''
      ? { categoryId: source.categoryId }
      : {}),
    // Kiểu trình bày công khai đi theo bản xuất. Chỉ nhận đúng 'doc': mọi giá
    // trị khác (kể cả chuỗi 'note') về mặc định bằng cách VẮNG MẶT, đúng nếp
    // `docCayTrang` ở server và `listPages` ở workspace.
    ...(source.layout === 'doc' ? { layout: 'doc' as const } : {}),
    ...(typeof source.accent === 'string' && DANG_ACCENT_IMPORT.test(source.accent)
      ? { accent: source.accent }
      : {}),
    // Luật tô màu cũng đi theo bản xuất, cùng lý do layout/accent ngay
    // trên — xem `normalizeImportedCauHinhCot` để biết vì sao nó KHÔNG truyền
    // thẳng chuỗi thô.
    ...(cauHinhCot !== undefined ? { cauHinhCot } : {}),
    // Trạng thái luồng bài blog + khối SEO, cùng khuôn
    // layout/accent/cauHinhCot ngay trên.
    ...(laTrangThaiBai(source.trangThaiBai) ? { trangThaiBai: source.trangThaiBai } : {}),
    ...(seoNhap !== undefined ? { seo: serializeSeoBai(seoNhap) } : {}),
    ...(dichNhap !== undefined ? { dichPhatHanh: dichNhap } : {}),
    ...(ghiChuNhap !== undefined ? { ghiChuPhatHanh: ghiChuNhap } : {}),
    ...(laHenDang(source.henDang) ? { henDang: source.henDang } : {}),
    ...(source.ngonNguGoc === 'vi' || source.ngonNguGoc === 'en' ? { ngonNguGoc: source.ngonNguGoc } : {}),
    ...(tomTatNhap !== undefined ? { tomTat: tomTatNhap } : {}),
    ...(nhanNhap !== undefined ? { nhan: nhanNhap } : {}),
    // INVARIANT: page LUÔN có ít nhất 1 block. `BlockNoteEditor.create` ném với
    // `initialContent: []` ("must be a non-empty array of blocks"), và `[]` là
    // TRUTHY nên default `|| [paragraph]` của BlockNote không cứu được. Lõi editor
    // cũ thì cho phép xoá sạch block — `blocks: []` là trạng thái hợp lệ ở v1 và
    // có thật trên máy người dùng. Không có sàn này thì mở app lên là trắng màn,
    // reload cũng trắng, tức mất quyền truy cập CẢ những trang lành.
    blocks: blocks.length > 0 ? blocks : [emptyParagraphBlock()],
  };
}

/**
 * Kiểm tra tối thiểu để biết payload có ĐÁNG CỨU không: chỉ cần là object và có
 * mảng `pages`.
 *
 * Cố ý LỎNG hơn phiên bản trước (vốn còn đòi `version` là number và
 * `activePageId` đúng kiểu): mọi nhánh `false` ở đây đều dẫn tới state rỗng, mà
 * state rỗng thì bị `App.tsx` ghi đè lên localStorage sau cửa sổ debounce 400ms đầu tiên. Bắt lỗi
 * chặt ở chỗ này không bảo vệ được gì — nó chỉ biến "thiếu một field vỏ ngoài"
 * thành "mất sạch mọi trang". Các field vỏ ngoài được sửa chữa ở `normalizeState`
 * thay vì dùng làm cớ vứt dữ liệu.
 */
function isAppStateEnvelope(
  data: unknown,
): data is { version?: unknown; pages: unknown[]; activePageId?: unknown } {
  if (typeof data !== 'object' || data === null) return false;
  return Array.isArray((data as Record<string, unknown>).pages);
}

/**
 * Vệ sinh phần thân của state — chạy cho MỌI lần load, không riêng lúc nâng
 * version.
 *
 * WHY "mọi lần load": sau lần mở app đầu tiên, tất cả người dùng đều ở
 * `CURRENT_VERSION`, nên nhánh "đã đúng version" mới là đường đi phổ biến nhất.
 * Trước đây nhánh đó `return parsed` thẳng, tức toàn bộ lưới an toàn
 * (`passThroughV2Block`, sàn ≥1 block, ép kiểu `props`) chỉ chắn đúng một lần
 * duy nhất trong đời rồi thôi. An toàn khi chạy lặp: `isBlockV1` nhận diện theo
 * shape v1 nên block đã là v2 đi qua nguyên vẹn (idempotent).
 */
function normalizeState(source: { pages: unknown[]; activePageId?: unknown }): {
  pages: Page[];
  activePageId: string | null;
} {
  // Đặt lại TRƯỚC khi đi qua cây: `docSoUrlBiChan()` chỉ nói về lần chạy này.
  soUrlBiChan = 0;
  const pages = source.pages.map(migratePage);
  const rawActive = typeof source.activePageId === 'string' ? source.activePageId : null;
  return {
    pages,
    // activePageId trỏ trang không tồn tại → về null (bất biến số 2 của
    // invariants.ts). Tự-sửa được vì không mất dữ liệu — khác id trùng (phải
    // TỪ CHỐI ở parseImportedState, vì tự chọn giữ trang nào là đoán ý người
    // dùng). Áp cho MỌI đường load, không riêng import.
    activePageId: rawActive !== null && pages.some((p) => p.id === rawActive) ? rawActive : null,
  };
}

export function migrate(data: unknown, fromVersion: number): AppState {
  if (fromVersion >= CURRENT_VERSION) {
    return data as AppState;
  }

  const source = (typeof data === 'object' && data !== null ? data : {}) as Record<
    string,
    unknown
  >;

  return {
    version: CURRENT_VERSION,
    ...normalizeState({
      pages: Array.isArray(source.pages) ? source.pages : [],
      activePageId: source.activePageId,
    }),
  };
}

export type SaveResult = { ok: true } | { ok: false; reason: 'quota' | 'future-version' };

export function saveState(state: AppState): SaveResult {
  // Dữ liệu trên đĩa do một bản MỚI HƠN ghi ra: bản này không hiểu định dạng đó
  // nên ghi đè sẽ đóng dấu version thấp lên nội dung mới (và lần chạy sau của bản
  // mới sẽ migrate lại lần nữa lên dữ liệu vốn đã đúng). Từ chối ghi, giữ nguyên
  // đĩa. Có log vì im lặng ở đây nghĩa là người dùng gõ cả buổi mà không được lưu.
  if (state.version > CURRENT_VERSION) {
    console.error(
      `[storage] Skipping save: the data on disk is version ${state.version}, newer than the version ${CURRENT_VERSION} this build understands. Changes in this session are NOT saved.`,
    );
    return { ok: false, reason: 'future-version' };
  }

  // `setItem` ném `QuotaExceededError` khi localStorage đầy, và ném ngay từ lần
  // đầu ở Safari private mode. Lời gọi này nằm trong `useEffect` của `App.tsx`,
  // nên một lỗi thoát ra sẽ unmount cả cây React — người dùng đang gõ thì màn
  // hình trắng. Nuốt thành log là đúng ở đây: mất một lần lưu còn hơn mất phiên
  // làm việc, và log để lỗi vẫn nhìn thấy được.
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return { ok: true };
  } catch (error) {
    console.error(
      '[storage] Could not save to localStorage (out of space?) — recent changes are NOT saved.',
      error,
    );
    return { ok: false, reason: 'quota' };
  }
}

/**
 * Cất nguyên văn payload không đọc nổi sang khoá riêng rồi mới trả state mặc
 * định. `App.tsx` sẽ ghi state rỗng đè lên khoá chính sau cửa sổ debounce 400ms đầu tiên, nên đây là
 * cơ hội DUY NHẤT để bản gốc không biến mất vĩnh viễn.
 */
function quarantine(raw: string, reason: string, error?: unknown): LoadedAppState {
  let backupFailed = false;
  try {
    localStorage.setItem(STORAGE_BACKUP_KEY, raw);
  } catch (backupError) {
    backupFailed = true;
    console.error(
      '[storage] Could not back up the corrupt data — switching the session to READ-ONLY so the original is not overwritten.',
      backupError,
    );
  }
  console.error(
    `[storage] ${reason} — ${backupFailed ? 'backup FAILED, the original is still under the main key' : `backed up verbatim to key "${STORAGE_BACKUP_KEY}"`}`,
    error,
  );
  return backupFailed ? { ...createDefaultState(), readOnly: true } : createDefaultState();
}

/**
 * Cất nguyên văn bytes trên đĩa khi `normalizeState` phải LƯỢC nội dung (khác
 * `quarantine`: payload vẫn đọc được, các trang vẫn dùng được, nên KHÔNG vứt
 * state về mặc định và KHÔNG chuyển phiên sang chỉ-đọc).
 *
 * WHY cần tồn tại: chốt chặn URL chạy ở MỌI lần load, còn `App.tsx` thì đặt một
 * timer debounce 400ms vô điều kiện ngay sau mount. Không có hàm này thì bytes
 * gốc bị bản đã lược ghi đè 400ms sau khi người dùng mở app — im lặng, không
 * hoàn tác được, và không backend nào giữ hộ bản khác.
 *
 * KHÔNG ghi đè bản sao đã có: khoá `:corrupt` chỉ có MỘT khe, và bản đang nằm
 * đó (từ một lần `quarantine` trước) là dữ liệu người dùng chưa kịp cứu. Thà
 * bỏ lỡ lần sao lưu này còn hơn xoá mất lần trước.
 *
 * @returns `true` nếu bytes đã nằm an toàn ở khoá backup (kể cả khi khe đã có
 * sẵn bản cũ) — tức có đường cho người dùng lấy lại.
 */
function backupBeforeStrip(raw: string, soUrl: number): boolean {
  try {
    if (localStorage.getItem(STORAGE_BACKUP_KEY) !== null) {
      console.error(
        `[storage] ${soUrl} URLs were blocked on load, but key "${STORAGE_BACKUP_KEY}" already holds another backup — KEEPING the old one, not overwriting.`,
      );
      return true;
    }
    localStorage.setItem(STORAGE_BACKUP_KEY, raw);
    console.error(
      `[storage] ${soUrl} unsafe URLs were forced to empty on load — the original was backed up verbatim to key "${STORAGE_BACKUP_KEY}".`,
    );
    return true;
  } catch (error) {
    console.error(
      '[storage] Could not back up the original before stripping URLs — it will be lost when the next save overwrites it.',
      error,
    );
    return false;
  }
}

/**
 * Bytes NGUYÊN VĂN đang nằm ở khoá chính (`null` nếu chưa có gì).
 *
 * Dành cho "backup trước khi import" — cùng tinh thần với `quarantine()`, vốn
 * cất nguyên văn chứ không cất bản đã hiểu được. State trong bộ nhớ KHÁC bytes
 * trên đĩa bất cứ khi nào `normalizeState` phải sửa gì: block type mà bản này
 * không biết đã bị bọc thành paragraph, field lạ ở vỏ ngoài đã bị bỏ. Sao lưu
 * bản trong bộ nhớ tức là sao lưu đúng cái đã mất mát — vô dụng đúng lúc người
 * dùng cần nó nhất.
 *
 * KHÔNG nuốt lỗi (khác `readCorruptBackup`): `getItem` ném thì bên gọi PHẢI
 * hủy cả thao tác import, chứ không được lặng lẽ rơi về bản trong bộ nhớ rồi
 * ghi đè lên đĩa.
 */
export function readRawState(): string | null {
  return localStorage.getItem(STORAGE_KEY);
}

export function hasCorruptBackup(): boolean {
  try {
    return localStorage.getItem(STORAGE_BACKUP_KEY) !== null;
  } catch {
    return false;
  }
}

export function readCorruptBackup(): string | null {
  try {
    return localStorage.getItem(STORAGE_BACKUP_KEY);
  } catch {
    return null;
  }
}

export function clearCorruptBackup(): void {
  try {
    localStorage.removeItem(STORAGE_BACKUP_KEY);
  } catch {
    // đọc được thì mới có banner; xóa fail chỉ khiến banner còn đó — vô hại
  }
}

/** Vệ sinh mảng categories của file import — entry hỏng bị LOẠI chứ không phải
 * lý do từ chối cả file (mất một nhóm chỉ mất phân loại, không mất nội dung);
 * id trùng giữ entry ĐẦU tiên. Trả undefined khi không có gì giữ được. */
function normalizeCategories(raw: unknown): CategoryMeta[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const out: CategoryMeta[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const c = item as Record<string, unknown>;
    if (typeof c.id !== 'string' || c.id === '' || typeof c.name !== 'string' || seen.has(c.id)) continue;
    seen.add(c.id);
    out.push({ id: c.id, name: c.name, order: typeof c.order === 'number' ? c.order : 0 });
  }
  return out.length > 0 ? out : undefined;
}

export type ParseImportResult = { ok: true; state: AppState } | { ok: false; error: string };

/**
 * Validate + migrate một file import qua ĐÚNG đường của loadState (isAppStateEnvelope
 * + normalizeState) — một nguồn chân lý duy nhất về "state hợp lệ". Khác loadState:
 * version TƯƠNG LAI bị TỪ CHỐI (import là hành động chủ động, từ chối an toàn hơn
 * mang vào một state mà saveState sẽ vĩnh viễn không ghi được).
 */
export function parseImportedState(json: string): ParseImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { ok: false, error: t('khung.duLieu.nhapLoi.khongPhaiJson') };
  }
  if (!isAppStateEnvelope(parsed)) {
    return { ok: false, error: t('khung.duLieu.nhapLoi.thieuPages') };
  }
  const version = typeof parsed.version === 'number' ? parsed.version : 1;
  if (version > CURRENT_VERSION) {
    return {
      ok: false,
      error: t('khung.duLieu.nhapLoi.phienBanMoi', { moi: version, hieu: CURRENT_VERSION }),
    };
  }
  const normalized = normalizeState(parsed);
  const ids = normalized.pages.map((p) => p.id);
  const idTrung = ids.find((id, i) => ids.indexOf(id) !== i);
  if (idTrung !== undefined) {
    // TỪ CHỐI, không tự sửa: file ngoài không đáng tin thì không đoán ý — giữ
    // trang nào bỏ trang nào là quyết định của người dùng, không phải của app.
    return { ok: false, error: t('khung.duLieu.nhapLoi.trungId', { id: idTrung }) };
  }
  const categories = normalizeCategories((parsed as Record<string, unknown>).categories);
  return {
    ok: true,
    state: {
      version: CURRENT_VERSION,
      ...normalized,
      ...(categories !== undefined ? { categories } : {}),
    },
  };
}

/**
 * Chuẩn hoá block nhập từ ngoài (markdown import) qua ĐÚNG đường chuẩn hoá của
 * loadState — một nguồn chân lý duy nhất về "block hợp lệ trong Page".
 */
export function normalizeImportedBlocks(blocks: unknown[]): Block[] {
  return normalizeState({ pages: [{ id: 'import', title: '', blocks }], activePageId: null }).pages[0].blocks;
}

export function loadState(): LoadedAppState {
  // `getItem` CÓ THỂ ném (Safari chặn storage bên thứ ba, iframe sandbox) — và
  // lời gọi này nằm trong `useState(loadState)` của App, tức throw ở đây là chết
  // trước khi render được gì. Đọc không được thì ghi cũng không nên thử → phiên
  // chỉ-đọc, KHÔNG phải state thường.
  let raw: string | null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    console.error('[storage] Could not read localStorage — opening a READ-ONLY session with empty state.', error);
    return { ...createDefaultState(), readOnly: true };
  }
  if (!raw) return createDefaultState();

  // `try` chỉ bọc ĐÚNG `JSON.parse` — ca duy nhất mà "trả state mặc định" là phản
  // ứng đúng. Bọc rộng hơn (kể cả `migrate`) là bẫy mất dữ liệu: `App.tsx` gọi
  // `saveState(...)` qua debounce 400ms sau mount, nên một state rỗng trả về từ
  // đây sẽ được GHI ĐÈ lên localStorage — mất sạch, im lặng, vĩnh viễn. Lỗi bất ngờ
  // trong migration phải nổi lên để còn thấy được, dữ liệu trên đĩa vẫn nguyên.
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    return quarantine(raw, 'localStorage data could not be parsed as JSON', error);
  }

  if (!isAppStateEnvelope(parsed)) {
    return quarantine(raw, 'localStorage data has no `pages` array');
  }

  // `version` thiếu hoặc sai kiểu KHÔNG được phép làm mất trang: coi như bản cũ
  // nhất và cho đi qua đường chuẩn hoá, vốn idempotent với block đã ở v2.
  const version = typeof parsed.version === 'number' ? parsed.version : 1;

  const state = {
    // `Math.max` giữ nguyên version của dữ liệu do bản MỚI HƠN ghi ra, thay vì
    // đóng dấu ngược xuống `CURRENT_VERSION`. `saveState` đọc lại con số này để
    // từ chối ghi đè lên dữ liệu nó không hiểu.
    version: Math.max(version, CURRENT_VERSION),
    // Chuẩn hoá chạy cho MỌI version, kể cả `CURRENT_VERSION` — xem
    // `normalizeState`. Nối dây migration cho dữ liệu v1 cũng nằm trong đây.
    ...normalizeState(parsed),
  };

  // Đọc NGAY sau `normalizeState` — bộ đếm nói về đúng lần chạy vừa rồi.
  const soUrl = docSoUrlBiChan();
  if (soUrl === 0) return state;

  // Sao lưu THẤT BẠI thì không còn đường lấy lại bản gốc; chuyển phiên sang
  // chỉ-đọc để lần lưu kế tiếp không ghi đè, đúng như `quarantine` đang làm khi
  // gặp cùng tình huống.
  return backupBeforeStrip(raw, soUrl)
    ? { ...state, urlBiChan: soUrl }
    : { ...state, urlBiChan: soUrl, readOnly: true };
}
