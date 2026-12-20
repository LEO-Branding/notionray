import { describe, it, expect } from 'vitest'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// ---------------------------------------------------------------------------
// Khoá lại việc gỡ bỏ lõi editor tự chế cũ (component danh sách block +
// test của nó + test CSS đi kèm): BlockNote (<Editor/>) thay thế hoàn toàn.
//
// WHY file test này tồn tại: `src/App.css.test.ts` (file từng khoá các rule
// CSS đó) đã bị xoá. Nếu không có test này, rule CSS chết và tham chiếu chết sẽ
// không còn cơ chế tự động nào canh giữ và chúng có thể lặng lẽ quay lại.
//
// WHY đọc file bằng `node:fs` chứ không `import ... ?raw`: Vitest mặc định
// mock MỌI import `.css` (css: false) thành nội dung rỗng, bất kể query string
// — nên `?raw` trả về chuỗi rỗng và mọi assert sẽ xanh giả. Đọc thẳng bằng fs
// mới lấy đúng nội dung thô của file.
//
// WHY không viết nguyên vẹn tên component cũ ở bất cứ đâu trong file này: test
// cuối quét ĐỆ QUY toàn bộ `src/`, kể cả chính file này. Ghép chuỗi từ hai mảnh
// để không phải tự loại trừ mình khỏi phạm vi quét — loại trừ là kẽ hở khiến
// test dễ xanh giả.
// ---------------------------------------------------------------------------
const LEGACY_COMPONENT_NAME = 'Block' + 'List'

const SRC_DIR = path.dirname(fileURLToPath(import.meta.url))
const appCss = readFileSync(path.join(SRC_DIR, 'App.css'), 'utf-8')

/** Liệt kê đệ quy mọi file thường trong một thư mục (mọi phần mở rộng). */
function listFilesRecursively(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    return entry.isDirectory() ? listFilesRecursively(full) : [full]
  })
}

/** Mọi class selector xuất hiện trong một file CSS, không trùng lặp. */
function classSelectorsIn(css: string): string[] {
  // Bỏ comment trước khi quét: comment trong App.css có nhắc tên class dạng
  // văn xuôi, không phải selector thật.
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '')
  // Chỉ lấy phần selector (trước `{`), tránh nhặt nhầm giá trị khai báo.
  const selectorText = withoutComments.replace(/\{[^}]*\}/g, '\n')
  const names = Array.from(selectorText.matchAll(/\.([a-zA-Z][\w-]*)/g)).map((m) => m[1])
  return Array.from(new Set(names)).sort()
}

/**
 * Tập class THỰC SỰ được gắn qua thuộc tính `className` trong mã JSX.
 *
 * WHY không chỉ tìm chuỗi con trong toàn file: tên class hay trùng với giá trị
 * `data-testid`, tên biến hay văn xuôi trong comment. Ví dụ đã thử: đổi
 * `className="sidebar"` thành `"sidebar-heading"` khiến class `.sidebar` chết
 * thật, nhưng `data-testid="sidebar"` ngay cạnh đó vẫn khiến phép tìm chuỗi
 * con báo "còn dùng" — kẽ hở xanh giả. So khớp theo TẬP token lấy từ đúng
 * thuộc tính className loại bỏ hẳn loại nhiễu này (và cũng không cần regex
 * ranh giới nữa vì so khớp là bằng-đúng).
 */
function classNamesAppliedIn(tsx: string): Set<string> {
  const applied = new Set<string>()
  // Hai dạng: className="a b" và className={<biểu thức>} (ternary, template
  // literal...). Với dạng biểu thức, chỉ lấy nội dung các string literal bên
  // trong — phần động không thể suy ra tĩnh và cũng không nên đoán.
  for (const attr of tsx.matchAll(/className\s*=\s*(?:"([^"]*)"|\{([^}]*)\})/g)) {
    const [, doubleQuoted, expression] = attr
    const literals =
      doubleQuoted !== undefined
        ? [doubleQuoted]
        : Array.from((expression ?? '').matchAll(/['"`]([^'"`]*)['"`]/g)).map((m) => m[1])
    for (const literal of literals) {
      for (const token of literal.split(/\s+/)) {
        if (token) applied.add(token)
      }
    }
  }
  return applied
}

describe('file của lõi editor tự chế cũ không còn tồn tại', () => {
  const removedFiles = [
    `components/${LEGACY_COMPONENT_NAME}.tsx`,
    `components/${LEGACY_COMPONENT_NAME}.test.tsx`,
    'App.css.test.ts',
  ]

  it.each(removedFiles)('src/%s đã bị xoá khỏi repo', (relativePath) => {
    expect(existsSync(path.join(SRC_DIR, relativePath))).toBe(false)
  })
})

describe('App.css không còn rule chết', () => {
  // BẤT BIẾN thay cho deny-list các tên class cũ. Deny-list có kẽ hở hiển
  // nhiên: rút một tên khỏi danh sách rồi thêm lại selector đó vào CSS thì test
  // vẫn xanh. Bất biến dưới đây không quan tâm tên gì, nó bắt MỌI class selector
  // không còn ai dùng — kể cả class chết phát sinh trong tương lai.
  //
  // WHY đối chiếu với `src/**/*.tsx`: `App.css` là stylesheet thủ công của app,
  // mọi class trong đó phải do chính JSX của ta gắn qua `className`. Class do
  // thư viện sinh ra (`bn-*` của BlockNote, mantine) nằm ở file khác
  // (`blocknote/blocknote-overrides.css`) nên không lọt vào phạm vi này và
  // không gây false positive.
  it('mọi class selector trong App.css đều còn được gắn qua className trong ít nhất một src/**/*.tsx', () => {
    const tsxSources = listFilesRecursively(SRC_DIR)
      // Loại file test: một class chỉ được gắn từ `*.test.tsx` vẫn là class
      // CHẾT với app thật, nhưng sẽ được tính là "còn dùng" nếu quét cả test —
      // kẽ hở xanh giả đã tái hiện được bằng thực nghiệm.
      .filter((filePath) => filePath.endsWith('.tsx') && !filePath.endsWith('.test.tsx'))
      .map((filePath) => readFileSync(filePath, 'utf-8'))
      .join('\n')

    const declared = classSelectorsIn(appCss)
    expect(declared.length).toBeGreaterThan(0)

    const used = classNamesAppliedIn(tsxSources)
    const unusedClasses = declared.filter((className) => !used.has(className))

    expect(unusedClasses).toEqual([])
  })

  it('không còn placeholder :empty::before của lõi cũ', () => {
    expect(appCss).not.toMatch(/:empty::before/)
  })
})

describe('App.css (chiều dương) — vẫn giữ nguyên rule Sidebar/Main đang dùng', () => {
  // Chốt chặn "xoá quá tay": nếu ai đó dọn nhầm một rule vẫn còn được dùng,
  // test này phải đỏ ngay.
  const keptSelectors = [
    'app-shell',
    'sidebar',
    'sidebar-heading',
    'main-content',
    'create-page-button',
    'page-list',
    'page-item',
    'page-drag-handle',
    'page-button',
    'page-delete-button',
    'page-title-input',
  ]

  it.each(keptSelectors)('vẫn còn rule .%s { ... }', (className) => {
    expect(appCss).toMatch(new RegExp(String.raw`(?<![\w-])\.${className}\s*\{`))
  })

  // BlockNote render block `checkListItem` bằng `<input type="checkbox">` THẬT
  // (`@blocknote/core` tạo phần tử input và gán `type = "checkbox"`), nên nhóm
  // rule global này vẫn còn tác dụng và KHÔNG được xoá cùng lõi cũ.
  it("vẫn còn nhóm rule global input[type='checkbox'] (checkbox của BlockNote checkListItem)", () => {
    expect(appCss).toMatch(/input\[type=['"]checkbox['"]\]\s*\{/)
    expect(appCss).toMatch(/accent-color:\s*var\(--accent\)/)
  })
})

describe('không còn tham chiếu nào tới tên component cũ trong src/', () => {
  it('không file nào trong src/ (mọi phần mở rộng, kể cả .css) nhắc tới tên component cũ', () => {
    const offenders = listFilesRecursively(SRC_DIR).filter((filePath) =>
      readFileSync(filePath, 'utf-8').includes(LEGACY_COMPONENT_NAME),
    )
    expect(offenders).toEqual([])
  })
})
