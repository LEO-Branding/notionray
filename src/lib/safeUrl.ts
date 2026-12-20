// Pure module (no React, no DOM, no storage/collab imports) on purpose: both
// `persistence/storage.ts` (imported data) and the `prompt` block model
// (`blocknote/blocks/prompt/promptModel.ts`, which the PUBLIC bundle pulls in
// through the schema) need the same allowlist. Living under `src/lib/` keeps
// `src/publicBundleIsolation.test.ts` happy — a copy of the rule in a second
// file is how the two drift apart.

/**
 * Bỏ mọi ký tự điều khiển + khoảng trắng ASCII (≤ 0x20) và DEL (0x7F) khỏi chuỗi.
 *
 * Chỉ dùng để SOI scheme, không dùng làm giá trị trả về: trình duyệt tự lược
 * tab/CR/LF/NUL khi phân giải `href`, nên `"java<TAB>script:alert(1)"` chạy y
 * hệt `"javascript:alert(1)"`. Xét scheme trên chuỗi thô sẽ bỏ lọt đúng biến
 * thể đó. Duyệt theo `charCodeAt` thay vì regex có escape `\u….` để file này
 * không bao giờ chứa ký tự điều khiển thật trong source.
 */
function stripControlChars(value: string): string {
  let out = '';
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code > 0x20 && code !== 0x7f) out += char;
  }
  return out;
}

/** Scheme theo RFC 3986: ALPHA *( ALPHA / DIGIT / "+" / "-" / "." ) ":" */
const URL_SCHEME_RE = /^[a-z][a-z0-9+.-]*:/;

const SAFE_URL_SCHEMES: ReadonlySet<string> = new Set(['http:', 'https:', 'mailto:']);

/**
 * `props.url` có an toàn để BlockNote đưa thẳng vào `href`/`src` không?
 *
 * BẮT BUỘC vì Phase 3 mở đường NHẬP: bốn block `file`/`image`/`video`/`audio`
 * thuộc `defaultBlockSpecs` nên `isKnownV2BlockType` cho `true` và
 * `passThroughV2Block` cho chúng đi qua nguyên vẹn, còn
 * `@blocknote/react` đặt `href: block.props.url` thẳng vào `<a>` KHÔNG kiểm
 * scheme (package có `sanitizeUrl` nhưng chỉ dùng cho đường `window.open`).
 * Một file `.json` "backup" ai đó gửi tới, chứa
 * `{"type":"file","props":{"url":"javascript:…","name":"Mở tài liệu"}}`, sẽ
 * render một link trông vô hại; bấm vào là chạy script CÙNG ORIGIN — đọc/ghi/
 * gửi đi toàn bộ ghi chú.
 *
 * Allowlist chứ không blocklist: `javascript:`/`vbscript:`/`data:text/html` chỉ
 * là ba cái tên dễ nghĩ ra nhất, danh sách cấm luôn thiếu. Chấp nhận
 * `http`/`https`/`mailto`, URL tương đối, và `data:image/*` TRỪ mọi subtype bắt
 * đầu bằng `svg` (BlockNote dùng `data:image/*` cho ảnh dán trực tiếp — chặn nó
 * sẽ làm mất ảnh của người dùng; nhưng SVG là tài liệu XML chạy được script nên
 * không được coi là ảnh, xem giải thích ở điều kiện bên dưới).
 */
export function isSafeBlockUrl(url: string): boolean {
  const probe = stripControlChars(url).toLowerCase();
  const scheme = URL_SCHEME_RE.exec(probe)?.[0];
  // Không có scheme = URL tương đối ('' là sentinel "chưa gắn file" của
  // BlockNote, cũng rơi vào nhánh này). Lưu ý `'thu-muc/ten:la.pdf'` cũng ở đây
  // vì phần trước dấu ':' không phải một scheme token hợp lệ.
  if (scheme === undefined) return true;
  if (SAFE_URL_SCHEMES.has(scheme)) return true;
  // `data:image/*` được giữ vì BlockNote dùng dạng này cho ảnh dán trực tiếp —
  // TRỪ svg: SVG là tài liệu XML chạy được `<script>`/`onload`, và URL này đi
  // thẳng vào `href`, nên nó là đường chạy script cùng origin chứ không phải
  // một tấm ảnh. So khớp theo PREFIX `data:image/svg` chứ không phải đúng
  // chuỗi `data:image/svg+xml`: so đúng chuỗi là blocklist quá hẹp — đúng
  // nhược điểm mà chính docblock hàm này cảnh báo (`+` percent-encode thành
  // `data:image/svg%2bxml`, hoặc mediatype `image/svg` trần không có hậu tố
  // `+xml`, đều phải rơi vào cùng một chốt vì trình duyệt vẫn hiểu là SVG).
  // Giới hạn còn lại một cách trung thực: alias hiếm như `image/x-svg+xml` về
  // lý thuyết vẫn lọt qua prefix này, nhưng không có đường khai thác trên
  // trình duyệt hiện đại (không engine nào còn nhận dạng alias đó là SVG).
  // Đánh đổi đã chốt: SVG inline có sẵn trong tài liệu sẽ bị ép về sentinel
  // rỗng khi load, IM LẶNG — cùng cách mọi URL bị lọc khác đang hành xử (xem
  // normalizeUrlProp).
  return (
    scheme === 'data:' &&
    probe.startsWith('data:image/') &&
    !probe.startsWith('data:image/svg')
  );
}
