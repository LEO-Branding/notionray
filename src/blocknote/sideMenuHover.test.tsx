import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import postcss, { type Rule } from 'postcss'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, waitFor } from '@testing-library/react'
import * as Y from 'yjs'
import Editor from '../components/Editor'
import {
  installBlocknotePolyfills,
  installDefaultMatchMedia,
} from '../test/blocknoteJsdomPolyfills'
import { ThemeProvider } from '../theme/ThemeProvider'

// ---------------------------------------------------------------------------
// Side menu (drag-handle + nút "+") chỉ hiện khi hover, ẩn mặc định.
//
// WHY file riêng thay vì nhét vào Editor.test.tsx: Editor.test.tsx mock
// '@blocknote/mantine' để do thám prop `theme`. Ở đây ta cần BlockNoteView THẬT,
// không qua lớp bọc nào, vì đối tượng kiểm chứng chính là chuỗi
// SideMenuController -> BlockPopover -> DragHandleButton của BlockNote. Trộn 2
// mục tiêu vào một file sẽ buộc phải gỡ/khôi phục mock giữa các test.
//
// CƠ CHẾ THẬT (đã đọc source trong node_modules, KHÔNG phải suy đoán) — quan
// trọng để phiên sau không "sửa" bằng CSS chết:
//   * Việc ẩn/hiện side menu là 100% JS-DRIVEN, không có `:hover` nào.
//     `@blocknote/core/src/extensions/SideMenu/SideMenu.ts:177-181` gắn listener
//     'mousemove' (capture) trên `pmView.root` (= document).
//     `updateStateFromMousePos()` (dòng 196-266) đặt `state.show`.
//   * `show === false` -> React UNMOUNT hẳn phần tử, chứ không phải làm mờ:
//     `@blocknote/react/.../SideMenuController.tsx` render
//     `<BlockPopover blockId={show ? block?.id : undefined}>`, và BlockPopover
//     chỉ render children khi `blockId !== undefined` (BlockPopover.tsx:52).
//     Thêm 2 tầng chốt nữa: `DragHandleButton.tsx` và `AddBlockButton.tsx` đều
//     `if (block === undefined) return null`.
//   * CSS của BlockNote KHÔNG có rule nào ẩn `.bn-side-menu`:
//     `@blocknote/react/src/editor/styles.css:259-289` chỉ khai `height`;
//     `@blocknote/mantine/src/blocknoteStyles.css:468-502` chỉ khai màu nền /
//     kích thước / layout. (Có `display: flex` tại blocknoteStyles.css:494 —
//     nhưng đó là layout cho drag handle khi menu ĐÃ hiện, không phải cơ chế
//     ẩn/hiện.) Không có `display:none` / `opacity:0` / `visibility:hidden` nào.
//   => Vì vậy KHÔNG cần thêm CSS override cho việc ẩn/hiện. Test cuối cùng
//      trong file này là chốt chặn cho kết luận đó.
//
// GIỚI HẠN 1 — QUAN TRỌNG NHẤT: các test dưới đây MÙ HOÀN TOÀN với CSS.
// `vite.config.ts` KHÔNG bật `test.css`, nên Vitest stub mọi `import '*.css'`
// và không stylesheet nào được nạp vào jsdom. Hệ quả: `toBeVisible()` ở đây chỉ
// chốt được "phần tử có mặt trong DOM và không bị ẩn bằng inline style / thuộc
// tính `hidden`" — nó KHÔNG thấy bất kỳ rule nào trong blocknote-overrides.css
// hay trong CSS của BlockNote. Một rule như `.bn-editor [draggable='true'] {
// display: none }` sẽ ẩn sạch drag-handle trên trình duyệt thật mà 3 test hành
// vi vẫn xanh. Đó chính là lý do test cuối phải quét file CSS bằng AST: nó là
// lớp phòng thủ DUY NHẤT cho phía CSS, nên guard của nó cố ý phủ cả selector
// con của side menu (`[draggable`, `bn-drag-handle`) chứ không chỉ
// `.bn-side-menu`.
//
// GIỚI HẠN 2 — vế "focus-within" KHÔNG được kiểm chứng: BlockNote không
// hiện side menu theo focus, chỉ theo vị trí chuột (`onKeyDown` của SideMenu.ts
// thậm chí còn ẨN menu đi). Hành vi đó không tồn tại nên không có gì để test.
//
// GIỚI HẠN 3 — không chứng minh được hình học: mọi `getBoundingClientRect` bị
// polyfill về rect toàn số 0, nên test chỉ chốt chuỗi mount/unmount theo
// mousemove, không chốt được vị trí menu trên trình duyệt thật.
// ---------------------------------------------------------------------------

installBlocknotePolyfills()
installDefaultMatchMedia()

const DIR = path.dirname(fileURLToPath(import.meta.url))
const OVERRIDES_CSS_PATH = path.join(DIR, 'blocknote-overrides.css')

// WHY dùng `data-test` chứ KHÔNG dùng aria-label ('Open block menu' / 'Add
// block'): nhãn đi qua dictionary i18n của BlockNote, mà dự án ĐANG trên đường
// chuyển sang tiếng Việt — dự án có thể bật `locales.vi`, vốn
// (`@blocknote/core/src/i18n/locales/vi.ts:203-206`) đã có sẵn "Mở trình đơn
// khối" / "Thêm khối". Bám vào chuỗi tiếng Anh thì ngày bật locale `vi` các
// test này sẽ đỏ với thông báo "không tìm thấy nhãn" — tức ĐỎ SAI NGỮ CẢNH, gợi
// ý side menu hỏng trong khi thực tế chỉ đổi nhãn. `data-test` là quy ước nội
// bộ của BlockNote (chưa document nhưng có trong bản dist và dùng nhất quán ở
// ~20 chỗ), độc lập hoàn toàn với locale.
const DRAG_HANDLE_TEST_ID = 'dragHandle'
const ADD_BLOCK_TEST_ID = 'dragHandleAdd'

// `installBlocknotePolyfills()` gán `document.elementsFromPoint` TOÀN CỤC và
// idempotent (không tự khôi phục). Giữ bản gốc của nó lại để mọi test hover ở
// đây trả nguyên trạng ở afterEach — nếu không, stub sẽ rò sang test kế tiếp
// trong chính file này và làm trạng thái "nghỉ" không còn nghỉ.
const originalElementsFromPoint = document.elementsFromPoint.bind(document)

afterEach(() => {
  document.elementsFromPoint = originalElementsFromPoint
  vi.restoreAllMocks()
})

/** Selector có nhắm tới side menu hoặc phần tử con của nó (drag-handle, nút "+") không. */
function targetsSideMenu(selector: string): boolean {
  return /bn-side-menu|bn-drag-handle|\[draggable/.test(selector)
}

/** Khai báo này có làm phần tử biến mất khỏi màn hình không (chỉ giá trị ẩn, không phải mọi giá trị). */
function isHidingDeclaration(prop: string, value: string): boolean {
  // Chuẩn hoá cả prop lẫn value: CSS không phân biệt hoa/thường ở tên property,
  // nên `DISPLAY: none` phải bị bắt y như `display: none`.
  const property = prop.trim().toLowerCase()
  const normalized = value.trim().toLowerCase().replace(/\s*!important$/, '')
  if (property === 'display') return normalized === 'none'
  if (property === 'visibility') return normalized === 'hidden' || normalized === 'collapse'
  if (property === 'opacity') return Number.parseFloat(normalized) === 0
  return false
}

/**
 * Render Editor thật và đợi ProseMirror mount xong.
 *
 * Đợi `.bn-block-group` là BẮT BUỘC chứ không phải cho chắc:
 * `SideMenu.ts:331` gọi `editor.querySelector('.bn-block-group')!` với non-null
 * assertion, nên bắn 'mousemove' trước khi cây block render xong sẽ THROW.
 *
 * Nội dung đi qua Yjs chứ không qua `page`/`onChangeBlocks` — fragment RỖNG là đủ, BlockNote tự
 * hiện một `blockContainer` placeholder (paragraph rỗng) trong DOM ngay cả khi
 * `Y.XmlFragment` chưa có gì (chỉ ghi vào Yjs khi có edit thật — xem
 * Editor.collab.test.tsx), đúng phần tử mà test hover ở đây cần.
 */
async function renderEditor() {
  const fragment = new Y.Doc().getXmlFragment('document-store')
  const view = render(
    <Editor fragment={fragment} provider={null} userName="Tab test" userColor="#ff0000" />,
    { wrapper: ThemeProvider },
  )
  const blockElement = await waitFor(() => {
    const blockGroup = view.container.querySelector('.bn-editor > .bn-block-group')
    expect(blockGroup, 'BlockNote phải render .bn-block-group bên trong .bn-editor').toBeTruthy()
    const block = view.container.querySelector<HTMLElement>('[data-node-type="blockContainer"]')
    expect(block, 'BlockNote phải render ít nhất 1 block container').toBeTruthy()
    return block as HTMLElement
  })
  return { ...view, blockElement }
}

/**
 * Giả lập con trỏ chuột đang ở trên `target` (hoặc ở ngoài mọi block nếu
 * `target` là null).
 *
 * Phải stub `document.elementsFromPoint`: jsdom không cài đặt API này và bản
 * polyfill dùng chung trả về mảng rỗng, mà `getBlockFromCoords` gọi
 * `view.root.elementsFromPoint(...)` (SideMenu.ts:42 — `view.root` chính là
 * `document`) và hoàn toàn dựa vào nó để biết chuột đang ở block nào. Toạ độ
 * 0/0 là hợp lệ ở đây vì mọi getBoundingClientRect trong jsdom đều đã bị
 * polyfill về rect toàn số 0.
 *
 * BẮN ĐÚNG MỘT LẦN LÀ ĐỦ — ĐỪNG "chữa flaky" bằng cách bắn lại 'mousemove' bên
 * trong callback của `waitFor`. Lý do cơ chế (đã đo, không suy đoán):
 *   * Listener 'mousemove' được gắn trong constructor `SideMenuView`
 *     (SideMenu.ts:177-181), mà constructor đó chạy ĐỒNG BỘ bên trong
 *     `editor.mount()` (BlockNoteEditor.ts:709-722) — đúng lời gọi sinh ra
 *     `.bn-block-group` mà `renderEditor()` ở trên đang đợi. Đợi được block
 *     group tức là listener CHẮC CHẮN đã gắn: không tồn tại cửa sổ nào để sự
 *     kiện bị rơi.
 *   * `fireEvent` bọc trong `act()`, nên React flush ngay: drag-handle có mặt
 *     trong DOM NGAY trong cùng tick. `waitFor` gọi callback đồng bộ một lần
 *     lúc khởi tạo, nên nó đã xanh ở lần kiểm tra đầu tiên — độ tải của máy
 *     không ảnh hưởng.
 *   * Callback của `waitFor` còn bị MutationObserver gọi lại mỗi khi DOM đổi;
 *     nhét side effect vào đó tạo vòng lặp phản hồi và làm hỏng test "rời
 *     chuột" bên dưới (nó cần đúng MỘT sự kiện rời chuột để chứng minh menu bị
 *     gỡ, bắn lại liên tục sẽ che mất hồi quy).
 */
function moveMouseOver(target: HTMLElement | null) {
  document.elementsFromPoint = () => (target ? [target] : [])
  fireEvent.mouseMove(target ?? document.body, { clientX: 0, clientY: 0 })
}

/**
 * Mọi phần tử side menu đang thực sự nằm trong DOM.
 *
 * Query trên `document` chứ không phải `container` của RTL: side menu được
 * portal ra ngoài (`FloatingPortal root={editor.portalElement}`).
 *
 * `.closest('button')` là BẮT BUỘC: `data-test` nằm trên `<svg>` icon BÊN TRONG
 * (DragHandleButton.tsx:51, AddBlockButton.tsx:59), còn `draggable` và vai trò
 * nút thì nằm trên `<button>` bọc ngoài.
 */
function sideMenuElements() {
  const buttonByTestId = (testId: string) =>
    document.querySelector(`[data-test="${testId}"]`)?.closest('button') ?? null

  return {
    root: document.querySelector('.bn-side-menu'),
    dragHandle: buttonByTestId(DRAG_HANDLE_TEST_ID),
    addBlock: buttonByTestId(ADD_BLOCK_TEST_ID),
  }
}

describe('side menu chỉ hiện khi hover', () => {
  it('chưa hover block nào thì drag-handle và nút "+" hoàn toàn không có trong DOM', async () => {
    await renderEditor()

    const { root, dragHandle, addBlock } = sideMenuElements()
    expect(root, '.bn-side-menu không được tồn tại khi chưa hover').toBeNull()
    expect(dragHandle, 'nút drag-handle không được tồn tại khi chưa hover').toBeNull()
    expect(addBlock, 'nút "+" không được tồn tại khi chưa hover').toBeNull()
  })

  it('hover vào block thì drag-handle và nút "+" xuất hiện và nhìn thấy được', async () => {
    const { blockElement } = await renderEditor()

    moveMouseOver(blockElement)

    const dragHandle = await waitFor(() => {
      const found = sideMenuElements().dragHandle
      expect(found, 'drag-handle phải xuất hiện sau khi hover vào block').not.toBeNull()
      return found as HTMLButtonElement
    })
    // `draggable` là thứ phân biệt drag-handle thật với một nút bất kỳ.
    expect(dragHandle).toHaveAttribute('draggable', 'true')
    // toBeVisible() ở đây CHỈ loại trừ inline style / thuộc tính `hidden` —
    // xem GIỚI HẠN 1 ở đầu file: không stylesheet nào được nạp vào jsdom.
    expect(dragHandle).toBeVisible()
    expect(sideMenuElements().addBlock).toBeVisible()
    expect(sideMenuElements().root).not.toBeNull()
  })

  it('rời chuột khỏi block thì side menu bị gỡ khỏi DOM trở lại', async () => {
    const { blockElement } = await renderEditor()

    moveMouseOver(blockElement)
    await waitFor(() => {
      expect(sideMenuElements().dragHandle).not.toBeNull()
    })

    // WHY test này tồn tại: nếu thiếu, một cài đặt "hiện một lần rồi ở lại vĩnh
    // viễn" vẫn qua được cả hai test trên.
    moveMouseOver(null)

    await waitFor(() => {
      expect(sideMenuElements().dragHandle).toBeNull()
    })
    expect(sideMenuElements().root).toBeNull()
  })

  it('file override không được chứa rule CSS ẩn side menu hay drag-handle', () => {
    // CHỐT CHẶN hai chiều:
    //   1. Chống CSS CHẾT: `opacity: 0` cho `.bn-side-menu` sẽ không làm gì cả
    //      (phần tử vốn không tồn tại khi không hover — xem 3 test trên).
    //   2. Chống LỖ HỔNG CSS: vì Vitest không nạp stylesheet (GIỚI HẠN 1), một
    //      rule ẩn drag-handle KHÔNG bị 3 test hành vi bắt được. Đây là lớp
    //      phòng thủ duy nhất, nên phải quét cả selector con.
    //
    // Lọc theo GIÁ TRỊ ẩn chứ không theo tên property: `display: flex` là rule
    // HỢP LỆ cho side menu (BlockNote dùng đúng nó ở blocknoteStyles.css:494),
    // chặn cả nó sẽ là báo động giả kèm chẩn đoán sai.
    //
    // PHẠM VI: guard này phủ 3 cơ chế ẩn phổ biến nhất (display/visibility/
    // opacity), KHÔNG phải mọi cách ẩn — `transform: scale(0)`, `clip-path`,
    // `width/height: 0` vẫn lọt. Liệt kê hết là bất khả thi; đây là hàng rào
    // thực dụng, không phải bảo chứng tuyệt đối.
    //
    // Parse AST bằng postcss chứ không regex chuỗi thô: regex trên CSS dễ khớp nhầm.
    const css = existsSync(OVERRIDES_CSS_PATH) ? readFileSync(OVERRIDES_CSS_PATH, 'utf8') : ''
    const offenders: string[] = []

    postcss.parse(css).walkDecls((decl) => {
      if (decl.parent?.type !== 'rule') return
      const { selector } = decl.parent as Rule
      if (!targetsSideMenu(selector)) return
      if (!isHidingDeclaration(decl.prop, decl.value)) return
      offenders.push(`${selector} { ${decl.prop}: ${decl.value} }`)
    })

    expect(
      offenders,
      'BlockNote mount/unmount side menu bằng JS nên override ẩn ở đây vừa là CSS chết vừa có nguy cơ ẩn luôn menu ở trạng thái hover thật',
    ).toEqual([])
  })
})
