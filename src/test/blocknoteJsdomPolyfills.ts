// ---------------------------------------------------------------------------
// Polyfill jsdom tối thiểu để ProseMirror (lõi của BlockNoteView) mount và đo vị
// trí DOM mà không throw. jsdom mặc định thiếu hẳn các API này.
//
// CỐ Ý KHÔNG đặt trong `src/test/setup.ts`: setup.ts áp cho TẤT CẢ file test của
// dự án, mà việc vá `Element.prototype.getBoundingClientRect` (xem bên dưới) đổi
// hành vi đo đạc DOM của mọi test — kể cả những test không liên quan gì tới
// BlockNote. Chỉ file test nào thật sự mount BlockNote mới gọi hàm này.
//
// CẢNH BÁO — đây là vá TOÀN CỤC, không phải vá cục bộ theo từng test:
// `Element.prototype.getBoundingClientRect`, `Range.prototype.getBoundingClientRect`,
// `Range.prototype.getClientRects` và `document.elementsFromPoint` bị ghi đè trên
// chính prototype dùng chung của jsdom, nên có hiệu lực với MỌI element/range trong
// file test đã gọi hàm này và KHÔNG được khôi phục sau đó. Chấp nhận được vì mỗi
// file test chạy trong một môi trường jsdom riêng của Vitest, nhưng hệ quả là: mọi
// phép đo hình học trong file đó đều trả về rect toàn số 0. Đừng viết assertion
// dựa trên kích thước / toạ độ thật trong các file có gọi hàm này.
// (scrollIntoView được vá global trong src/test/setup.ts)
// ---------------------------------------------------------------------------

let installed = false;

/**
 * Cài đặt polyfill jsdom cần thiết để mount BlockNote/ProseMirror.
 *
 * IDEMPOTENT: gọi nhiều lần cũng chỉ vá đúng một lần, nên có thể gọi an toàn ở
 * top-level của module test (khuyến nghị) hoặc trong `beforeAll`. Không cần và
 * không nên gọi trong `beforeEach` — các bản vá là toàn cục và không bị
 * `cleanup()` của Testing Library gỡ đi giữa các test.
 */
export function installBlocknotePolyfills(): void {
  if (installed) return;
  installed = true;

  // ResizeObserver: KHÔNG polyfill ở đây nữa. `src/test/setup.ts` cài bản giả
  // (resizeObserverGia.ts) vô điều kiện trước khi bất kỳ file test nào chạy,
  // nên nhánh `if (!globalThis.ResizeObserver)` từng nằm chỗ này là code chết —
  // và tệ hơn, bản polyfill cũ có `observe(){}` rỗng, tức nếu nó thắng thì mọi
  // test resize lại không thể fail.

  const zeroRect = () =>
    ({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      toJSON() {},
    }) as DOMRect;

  Range.prototype.getBoundingClientRect = zeroRect;
  Range.prototype.getClientRects = () =>
    ({
      length: 0,
      item: () => null,
      [Symbol.iterator]: function* () {},
    }) as unknown as DOMRectList;

  // jsdom trả về getBoundingClientRect() thiếu method toJSON() — floating-ui và
  // ProseMirror bên trong BlockNote gọi .toJSON() trên kết quả này để tính vị trí
  // menu/decoration.
  Element.prototype.getBoundingClientRect = zeroRect;

  if (!document.elementFromPoint) {
    document.elementFromPoint = () => null;
  }
  document.elementsFromPoint = () => [];

  // jsdom KHÔNG cài đặt `ClipboardEvent` (đã đo: `typeof ClipboardEvent ===
  // 'undefined'`). `EditorView.pasteHTML` của prosemirror-view tự dựng một sự
  // kiện giả bằng `new ClipboardEvent("paste")` khi caller không truyền event
  // vào — và đường dán markdown của BlockNote đi qua đúng chỗ đó
  // (`pasteMarkdown` -> `pasteHTML` -> `view.pasteHTML`). Thiếu polyfill này thì
  // mọi test dán nội dung sẽ chết bằng ReferenceError NGOÀI stack của test (bên
  // trong ProseMirror), báo lỗi rất khó lần.
  //
  // Kế thừa `Event` là đủ: prosemirror-view chỉ cần một object sự kiện hợp lệ để
  // truyền tiếp, nó KHÔNG đọc `clipboardData` của sự kiện tự dựng này (dữ liệu
  // HTML được truyền thẳng qua tham số). `clipboardData` vẫn khai là `null` cho
  // đúng hình dạng thật của interface.
  if (typeof (globalThis as typeof globalThis & { ClipboardEvent?: unknown }).ClipboardEvent ===
    'undefined') {
    class ClipboardEventPolyfill extends Event {
      readonly clipboardData: DataTransfer | null = null;
    }
    (globalThis as typeof globalThis & { ClipboardEvent: unknown }).ClipboardEvent =
      ClipboardEventPolyfill;
  }
}

/**
 * Cài `window.matchMedia` mặc định (luôn `matches: false`, listener no-op) cho
 * các test chỉ cần Editor.tsx mount được mà KHÔNG quan tâm tới theme.
 *
 * Tách riêng khỏi `installBlocknotePolyfills()` vì `Editor.test.tsx` cần một bản
 * mock matchMedia GIÀU TÍNH NĂNG hơn hẳn (bắn được sự kiện 'change', ghi lại
 * listener để kiểm tra cleanup) và tự cài bản của nó — gộp chung sẽ khiến hai
 * nhu cầu xung khắc nhau.
 *
 * Chỉ cài khi `window.matchMedia` chưa tồn tại, nên không bao giờ giẫm lên mock
 * do test tự dựng.
 */
export function installDefaultMatchMedia(): void {
  // Dùng `typeof ... === 'function'` chứ không phải `if (window.matchMedia)`:
  // lib.dom.d.ts khai báo matchMedia là method LUÔN tồn tại nên TypeScript báo
  // TS2774 cho phép kiểm tra truthiness. Nhưng jsdom KHÔNG cài đặt API này
  // (đã đo: `typeof window.matchMedia === 'undefined'`), nên kiểm tra runtime là
  // thật sự cần thiết — chính vì thế mới có hàm polyfill này.
  if (typeof window.matchMedia === 'function') return;

  window.matchMedia = ((query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList) as typeof window.matchMedia;
}
