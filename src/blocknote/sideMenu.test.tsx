import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BlockNoteEditor } from '@blocknote/core'
import { blockTypeSelectItems } from '@blocknote/react'
import * as Y from 'yjs'
import Editor from '../components/Editor'
import { schema } from './schema'
import { viDictionary } from './dictionary'
import { getCustomSlashMenuItems } from './slashMenuItems'
import { createPage } from '../models/factory'
import { blocksIntoFragment, fragmentToBlocks } from '../collab/conversion'
import type { Block, Page } from '../models/types'
import { installBlocknotePolyfills, installDefaultMatchMedia } from '../test/blocknoteJsdomPolyfills'
import { ThemeProvider } from '../theme/ThemeProvider'

// ---------------------------------------------------------------------------
// Side Menu tuỳ biến: giữ nguyên mọi mục mặc định, thêm "Chuyển thành"
// (Turn into) và "Nhân đôi" (Duplicate).
//
// WHY test qua <Editor /> THẬT thay vì render riêng component side menu:
// `SideMenuController.tsx:103` render `<Component />` KHÔNG truyền prop nào, và
// mọi item trong drag-handle menu tự đọc block hiện tại qua
// `useExtensionState(SideMenuExtension, ...)`. Render component ngoài ngữ cảnh
// editor sẽ throw ("Extension not found"). Nói cách khác, hành vi cần kiểm
// chứng CHỈ tồn tại khi có editor thật + trạng thái hover thật, nên test phải
// đi qua đúng con đường đó.
//
// GIỚI HẠN kế thừa từ `blocknoteJsdomPolyfills.ts`: mọi getBoundingClientRect
// trả rect toàn số 0 và Vitest không nạp stylesheet nào. Các test dưới đây vì
// vậy chỉ chốt được HÀNH VI (DOM/nội dung document), không chốt được hình học
// hay CSS. Xem thêm phần đầu `sideMenuHover.test.tsx`.
// ---------------------------------------------------------------------------

installBlocknotePolyfills()
installDefaultMatchMedia()

// Nhãn lấy TỪ dictionary chứ không hardcode: `DragHandleMenu` mặc định lấy
// Delete/Colors từ `dict.drag_handle.*`, và bản side menu tuỳ biến phải
// làm y hệt.
//
// `dictionary: viDictionary` là BẮT BUỘC, không phải làm cho giống: `<Editor />`
// dựng editor thật với chính dictionary đó (`src/components/Editor.tsx`), nên
// probe editor phải cùng dictionary thì hằng số ở đây mới là nhãn ĐANG hiển thị.
// (Trước khi bật locale vi, probe này không truyền `dictionary` nên rơi về `en` —
// và đúng lúc `Editor.tsx` bật vi thì mọi assertion nhãn ở file này đỏ.)
//
// Một instance duy nhất dùng chung cho mọi hằng số suy ra từ schema ở file này
// (dictionary + nhãn custom block bên dưới) — dựng `BlockNoteEditor` hai lần ở
// module scope chỉ để vứt đi một cái là lãng phí thuần tuý.
const probeEditor = BlockNoteEditor.create({ schema, dictionary: viDictionary })
const dictionary = probeEditor.dictionary
const DELETE_LABEL = dictionary.drag_handle.delete_menuitem
const COLORS_LABEL = dictionary.drag_handle.colors_menuitem

// "Heading 2" chứ KHÔNG phải "Heading 1" là mục dùng để kiểm chứng đổi loại
// block. Lý do: `createHeadingBlockConfig` đặt `defaultLevel = 1` và
// `isToggleable` default `false` (@blocknote/core/src/blocks/Heading/block.ts:43-55),
// tức props của mục "Heading 1" TRÙNG KHÍT giá trị mặc định của schema. Nếu
// `TurnIntoItem` quên truyền `props: item.props` cho `updateBlock`, block vẫn ra
// `level: 1` và một test bấm "Heading 1" sẽ XANH GIẢ. ĐÃ ĐO bằng mutation
// testing: bỏ `props: item.props` khiến 0/8 test đỏ khi test bấm "Heading 1",
// nhưng đỏ đúng test này khi bấm "Heading 2". Mọi test đổi loại block sau này
// phải chọn mục có props KHÁC default vì đúng lý do đó.
const HEADING_1_LABEL = dictionary.slash_menu.heading.title
const HEADING_2_LABEL = dictionary.slash_menu.heading_2.title

// Ngược lại, 2 chuỗi này BẮT BUỘC hardcode: `Dictionary` của BlockNote là type
// đóng, không có key nào cho "Turn into"/"Duplicate" ở bất kỳ locale nào.
const TURN_INTO_LABEL = 'Chuyển thành'
const DUPLICATE_LABEL = 'Nhân đôi'

const MERMAID_SOURCE = 'graph TD; A-->B;'

// Nhãn tiếng Việt của custom block lấy TỪ nơi duy nhất định nghĩa chúng
// (`getCustomSlashMenuItems`) thay vì hardcode 'Sơ đồ Mermaid'/'Biểu đồ': đổi
// tên block ở slash menu mà quên chỗ này thì mọi assertion "không chứa" sẽ thành
// xanh giả (so với một chuỗi chẳng còn tồn tại ở đâu).
const CUSTOM_BLOCK_TITLES = getCustomSlashMenuItems(probeEditor).map((item) => item.title)

const originalElementsFromPoint = document.elementsFromPoint.bind(document)

afterEach(() => {
  document.elementsFromPoint = originalElementsFromPoint
  vi.restoreAllMocks()
})

/** Dựng page với mỗi phần tử `texts` là một paragraph riêng. */
function makePage(texts: string[]): Page {
  const page = createPage('Trang test')
  const template = page.blocks[0]
  page.blocks = texts.map(
    (text, index) =>
      ({
        ...template,
        id: `khoi-${index}`,
        props: { ...template.props },
        content: [{ type: 'text', text, styles: {} }],
        children: [],
      }) as Block,
  )
  return page
}

/** Nội dung text phẳng của một block, để so sánh bản sao với bản gốc. */
function blockText(block: Block): string {
  const content = (block as { content?: unknown }).content
  if (!Array.isArray(content)) return ''
  return content.map((part) => (part as { text?: string }).text ?? '').join('')
}

/**
 * Render Editor thật rồi trả về các phần tử block container theo đúng thứ tự
 * tài liệu. Đợi `.bn-block-group` là BẮT BUỘC: `SideMenu.ts:331` dùng non-null
 * assertion trên nó nên bắn 'mousemove' quá sớm sẽ throw.
 *
 * Nội dung đi qua Yjs chứ không qua `initialContent`/`onChangeBlocks` — nạp
 * `page.blocks` vào một `Y.XmlFragment` mới qua `blocksIntoFragment` (đúng hàm
 * production dùng để migrate nội dung cũ vào Yjs) rồi trả kèm `fragment` để các
 * test đọc lại nội dung SAU thao tác bằng `fragmentToBlocks(fragment)` thay vì
 * `onChangeBlocks.mock.calls`.
 */
async function renderEditorWithPage(page: Page) {
  const doc = new Y.Doc()
  const fragment = doc.getXmlFragment('document-store')
  blocksIntoFragment(page.blocks, fragment)

  const view = render(
    <Editor fragment={fragment} provider={null} userName="Tab test" userColor="#ff0000" />,
    { wrapper: ThemeProvider },
  )

  const blockElements = await waitFor(() => {
    expect(view.container.querySelector('.bn-editor > .bn-block-group')).toBeTruthy()
    // Chỉ lấy block CẤP CAO NHẤT: block lồng nhau cũng là `blockContainer` nên
    // selector con trực tiếp là cần thiết để đếm khớp `page.blocks`. Mỗi
    // blockContainer nằm trong một wrapper `blockOuter` (BlockContainer.ts:62-87).
    const found = Array.from(
      view.container.querySelectorAll<HTMLElement>(
        '.bn-editor > .bn-block-group > [data-node-type="blockOuter"] > [data-node-type="blockContainer"]',
      ),
    )
    expect(found).toHaveLength(page.blocks.length)
    return found
  })

  return { ...view, fragment, blockElements }
}

async function renderEditor(texts: string[]) {
  return await renderEditorWithPage(makePage(texts))
}

/**
 * Giả lập con trỏ chuột đang ở trên `target`.
 *
 * Phải stub `document.elementsFromPoint`: jsdom không cài đặt API này, mà
 * `getBlockFromCoords` (SideMenu.ts:42) hoàn toàn dựa vào nó để biết chuột đang
 * ở block nào. Toạ độ 0/0 hợp lệ vì mọi rect đã bị polyfill về 0.
 *
 * BẮN ĐÚNG MỘT LẦN LÀ ĐỦ, đừng bắn lại trong callback của `waitFor`: listener
 * 'mousemove' gắn ĐỒNG BỘ trong `editor.mount()` cùng lúc với `.bn-block-group`
 * mà `renderEditorWithPage()` đã đợi, nên không có cửa sổ nào để sự kiện bị
 * rơi. Xem phần giải thích đầy đủ ở `moveMouseOver` trong `sideMenuHover.test.tsx`.
 */
function moveMouseOver(target: HTMLElement) {
  document.elementsFromPoint = () => [target]
  fireEvent.mouseMove(target, { clientX: 0, clientY: 0 })
}

/**
 * Hover vào một block rồi bấm drag-handle để mở dropdown, trả về phần tử
 * dropdown.
 *
 * Query trên `document` chứ không phải container của RTL: side menu được portal
 * ra `editor.portalElement`.
 */
async function openBlockMenu(user: ReturnType<typeof userEvent.setup>, blockElement: HTMLElement) {
  // Chụp lại các dropdown đang tồn tại TRƯỚC cú bấm, để dưới đây đòi đúng một
  // dropdown MỚI chứ không phải "có dropdown nào đó".
  //
  // WHY: `@blocknote/mantine/src/menu/Menu.tsx` không truyền `keepMounted` và
  // Mantine cũng không bật mặc định, nên dropdown cũ unmount qua một transition
  // fade (Popover.mjs:36 `transitionProps: { transition: "fade", duration: 150 }`).
  // Nếu chỉ `querySelector('.bn-drag-handle-menu')`, lần gọi THỨ HAI
  // (xem test "không ghi console.error/warn") có thể được thoả mãn bởi chính cái dropdown đang thoát của
  // luồng trước — xanh giả ngay cả khi cú bấm này chẳng mở được menu nào.
  //
  // ĐÃ ĐO trong jsdom: ngay sau `user.click` vào một mục menu, số dropdown còn
  // lại đã là 0, tức hiện tại cửa sổ chồng lấn đó KHÔNG tái hiện được ở đây. So
  // sánh theo identity vẫn là cách chặt đúng vì nó không phụ thuộc chút nào vào
  // thời điểm unmount — thứ ta không kiểm soát và có thể đổi khi nâng version.
  const dropdownsBefore = new Set<Element>(document.querySelectorAll('.bn-drag-handle-menu'))

  moveMouseOver(blockElement)

  const dragHandle = await waitFor(() => {
    // `data-test` nằm trên <svg> icon bên trong (DragHandleButton.tsx:51), nên
    // phải leo lên <button> bọc ngoài mới bấm được.
    const button = document.querySelector('[data-test="dragHandle"]')?.closest('button')
    expect(button, 'drag-handle phải xuất hiện sau khi hover vào block').toBeTruthy()
    return button as HTMLButtonElement
  })

  await user.click(dragHandle)

  return await waitFor(() => {
    const dropdown = Array.from(
      document.querySelectorAll<HTMLElement>('.bn-drag-handle-menu'),
    ).find((element) => !dropdownsBefore.has(element))
    expect(dropdown, 'bấm drag-handle phải mở một dropdown MỚI cho block').toBeTruthy()
    return dropdown as HTMLElement
  })
}

/**
 * Nhãn của mọi mục menu bên trong một dropdown, theo thứ tự hiển thị.
 *
 * CỐ Ý dùng `querySelectorAll('[role="menuitem"]')` thay vì `getAllByRole` của
 * Testing Library: mọi `getBoundingClientRect` đã bị polyfill về rect toàn số 0,
 * nên middleware `size` của Mantine tính ra `max-height: 0px` và gắn INLINE
 * `display: none` lên mọi dropdown. Query theo role loại phần tử khỏi cây
 * accessibility vì đúng inline style đó, dù trên trình duyệt thật (có rect thật)
 * dropdown hiện bình thường. Đây là hạn chế của môi trường jsdom, không phải
 * của code — dùng role query ở đây sẽ ĐỎ SAI NGỮ CẢNH.
 */
function menuItemTexts(dropdown: HTMLElement): string[] {
  return Array.from(dropdown.querySelectorAll('[role="menuitem"]')).map(
    (item) => item.textContent?.trim() ?? '',
  )
}

describe('side menu tuỳ biến: Chuyển thành + Nhân đôi', () => {
  it('giữ nguyên nút "+" , drag-handle và các mục mặc định Delete/Colors', async () => {
    const user = userEvent.setup()
    const { blockElements } = await renderEditor(['Khối một'])

    const dropdown = await openBlockMenu(user, blockElements[0])

    // Hai nút mặc định của SideMenu vẫn còn nguyên sau khi thay component.
    expect(document.querySelector('[data-test="dragHandleAdd"]')).toBeTruthy()
    expect(document.querySelector('[data-test="dragHandle"]')).toBeTruthy()

    // ĐÚNG MỘT side menu, không phải "có ít nhất một". Đây là chốt chặn cho
    // `sideMenu={false}` ở `Editor.tsx`: `BlockNoteDefaultUI.tsx:148-150` render
    // thêm một `<SideMenuController />` mặc định khi `props.sideMenu !== false`,
    // nên bỏ dòng đó đi sẽ có 2 side menu (2 drag-handle) chồng khít lên nhau —
    // một lỗi mà assertion `toBeTruthy()` ở trên KHÔNG bắt được.
    expect(document.querySelectorAll('.bn-side-menu')).toHaveLength(1)
    expect(document.querySelectorAll('[data-test="dragHandle"]')).toHaveLength(1)
    expect(document.querySelectorAll('[data-test="dragHandleAdd"]')).toHaveLength(1)

    // Và dropdown vẫn có 2 mục mặc định quan trọng nhất.
    expect(within(dropdown).getByText(DELETE_LABEL)).toBeInTheDocument()
    expect(within(dropdown).getByText(COLORS_LABEL)).toBeInTheDocument()

    // Khoá TRỌN danh sách theo đúng thứ tự hiển thị, không chỉ spot-check — đây
    // mới là thứ chốt được "giữ nguyên mặc định + thêm đúng 2 mục".
    //
    // Chỉ có 4 mục dù `CustomDragHandleMenu` liệt kê 6: `TableRowHeaderItem` và
    // `TableColumnHeaderItem` (cùng file TableHeadersItem.tsx — guard ở lines
    // 31-37 và 82-88) `return null` khi `block.type !== "table"`, mà block ở đây
    // là paragraph. ĐÃ ĐO thực tế: chúng KHÔNG có mặt trong DOM, chứ không phải
    // render ra rồi ẩn bằng CSS. Ngày có test cho block table, danh sách kỳ vọng
    // ở đó sẽ dài 6 (với điều kiện `editor.settings.tables.headers` bật — vế thứ
    // ba của cùng guard đó).
    //
    // NÓI RÕ ĐỂ KHỎI HIỂU NHẦM: đoạn phân tích dài ở trên KHÔNG có nghĩa là 2 mục
    // bảng đã được test. Chưa có test nào dựng block `table`, nên xoá cả
    // `TableRowHeaderItem` lẫn `TableColumnHeaderItem` khỏi `CustomDragHandleMenu`
    // thì 8/8 test vẫn xanh. Chúng nằm đó vì `DragHandleMenu` coi children là
    // THAY THẾ (mất chúng = mất mục mặc định), không vì có bằng chứng test.
    expect(menuItemTexts(dropdown)).toEqual([
      DELETE_LABEL,
      DUPLICATE_LABEL,
      TURN_INTO_LABEL,
      COLORS_LABEL,
    ])
  })

  it('dropdown có thêm mục "Chuyển thành" và "Nhân đôi"', async () => {
    const user = userEvent.setup()
    const { blockElements } = await renderEditor(['Khối một'])

    const dropdown = await openBlockMenu(user, blockElements[0])

    expect(within(dropdown).getByText(TURN_INTO_LABEL)).toBeInTheDocument()
    expect(within(dropdown).getByText(DUPLICATE_LABEL)).toBeInTheDocument()
  })

  it('"Nhân đôi" chèn bản sao NGAY SAU block gốc, với id mới', async () => {
    const user = userEvent.setup()
    const { blockElements, fragment } = await renderEditor(['Khối một', 'Khối hai'])

    // Lấy id thật từ DOM (`data-id` trên blockContainer) thay vì tin rằng
    // BlockNote giữ nguyên id ta đưa vào `initialContent`.
    const originalId = blockElements[0].getAttribute('data-id')
    expect(originalId).toBeTruthy()

    const dropdown = await openBlockMenu(user, blockElements[0])
    await user.click(within(dropdown).getByText(DUPLICATE_LABEL))

    const blocks = await waitFor(() => {
      const current = fragmentToBlocks(fragment)
      expect(current).toHaveLength(3)
      return current
    })
    // Block gốc PHẢI vẫn ở vị trí 0: nếu chèn "before" thì bản sao mới đứng đầu.
    expect(blocks[0].id).toBe(originalId)
    // Bản sao nằm ngay sau, cùng nội dung nhưng id khác (không được copy id).
    expect(blocks[1].id).not.toBe(originalId)
    expect(blockText(blocks[1])).toBe('Khối một')
    expect(blocks[1].type).toBe(blocks[0].type)
    // Block phía sau không bị xê dịch.
    expect(blockText(blocks[2])).toBe('Khối hai')
  })

  it('"Nhân đôi" trả focus về editor để gõ tiếp được ngay', async () => {
    const user = userEvent.setup()
    const { container, blockElements, fragment } = await renderEditor(['Khối một'])

    const dropdown = await openBlockMenu(user, blockElements[0])
    await user.click(within(dropdown).getByText(DUPLICATE_LABEL))

    await waitFor(() => {
      expect(fragmentToBlocks(fragment)).toHaveLength(2)
    })

    // `.bn-editor` CHÍNH LÀ dom của ProseMirror view (class gắn qua
    // `editorProps.attributes` — BlockNoteEditor.ts:503-516, cùng chỗ đặt
    // `tabIndex: "0"`), tức đúng phần tử mà `editor.focus()` →
    // `prosemirrorView.focus()` (BlockNoteEditor.ts:799-804) nhắm tới.
    const proseMirrorDom = container.querySelector('.bn-editor')
    expect(proseMirrorDom).toBeTruthy()
    expect(
      document.activeElement,
      'sau khi bấm "Nhân đôi", focus phải quay về editor chứ không rơi ra ngoài',
    ).toBe(proseMirrorDom)
  })

  it('"Nhân đôi" copy cả block con, và block con cũng nhận id mới', async () => {
    const user = userEvent.setup()
    const page = makePage(['Khối cha'])
    page.blocks = [
      {
        ...page.blocks[0],
        children: [
          {
            ...page.blocks[0],
            id: 'khoi-con',
            content: [{ type: 'text', text: 'Khối con', styles: {} }],
            children: [],
          },
        ],
      } as Block,
    ]

    const { blockElements, fragment } = await renderEditorWithPage(page)

    const dropdown = await openBlockMenu(user, blockElements[0])
    await user.click(within(dropdown).getByText(DUPLICATE_LABEL))

    const blocks = await waitFor(() => {
      const current = fragmentToBlocks(fragment)
      expect(current).toHaveLength(2)
      return current
    })
    const originalChildren = blocks[0].children as Block[]
    const copiedChildren = blocks[1].children as Block[]
    // Bản sao phải giữ nguyên phần con — mất con thì không còn là bản sao.
    expect(copiedChildren).toHaveLength(1)
    expect(blockText(copiedChildren[0])).toBe('Khối con')
    // ...nhưng id của con cũng phải MỚI: `blockToNode` đệ quy xuống children nên
    // giữ id cũ ở tầng con sẽ tạo 2 block trùng id trong tài liệu.
    expect(copiedChildren[0].id).not.toBe(originalChildren[0].id)
  })

  it('"Nhân đôi" custom block (mermaid) giữ nguyên props.source và nhận id mới', async () => {
    const user = userEvent.setup()
    const page = createPage('Trang test')
    // `mermaid` khai báo `content: 'none'` (schema.ts:12-18), nên đây là shape DUY
    // NHẤT mà `duplicateWithoutIds` cho ra output khác hẳn: `content` là
    // `undefined` chứ không phải mảng inline content như paragraph/heading. Toàn bộ
    // thông tin của block nằm ở `props.source`, nên nếu bản sao đánh rơi props thì
    // "nhân đôi" ra một sơ đồ TRỐNG mà mọi test paragraph ở trên đều không thấy.
    page.blocks = [
      {
        id: 'khoi-mermaid',
        type: 'mermaid',
        props: { source: MERMAID_SOURCE },
        children: [],
      } as unknown as Block,
    ]

    const { blockElements, fragment } = await renderEditorWithPage(page)

    const originalId = blockElements[0].getAttribute('data-id')
    expect(originalId).toBeTruthy()

    const dropdown = await openBlockMenu(user, blockElements[0])
    await user.click(within(dropdown).getByText(DUPLICATE_LABEL))

    const blocks = await waitFor(() => {
      const current = fragmentToBlocks(fragment)
      expect(current).toHaveLength(2)
      return current
    })
    expect(blocks[0].id).toBe(originalId)
    expect(blocks[1].type).toBe('mermaid')
    expect((blocks[1] as unknown as { props: { source: string } }).props.source).toBe(
      MERMAID_SOURCE,
    )
    expect(blocks[1].id).not.toBe(originalId)
  })

  it('"Chuyển thành" liệt kê đúng các loại block chuẩn và đổi được block', async () => {
    const user = userEvent.setup()
    const { container, blockElements, fragment } = await renderEditor(['Khối một'])

    const dropdown = await openBlockMenu(user, blockElements[0])
    await user.hover(within(dropdown).getByText(TURN_INTO_LABEL))

    const submenu = await waitFor(() => {
      const found = document.querySelector<HTMLElement>('.bn-turn-into-dropdown')
      expect(found, 'hover "Chuyển thành" phải mở submenu danh sách loại block').toBeTruthy()
      return found as HTMLElement
    })

    const itemTexts = menuItemTexts(submenu)

    // Danh sách phải khớp helper chuẩn của BlockNote — chốt rằng ta dùng
    // `blockTypeSelectItems` chứ không tự bịa danh sách riêng.
    expect(itemTexts).toEqual(blockTypeSelectItems(dictionary).map((item) => item.name))
    // Và do đó không bao giờ chứa custom block của dự án (helper hardcode 15 mục
    // / 7 loại chuẩn) — xem `blockTypeSelectSupport.test.ts`.
    for (const title of CUSTOM_BLOCK_TITLES) {
      expect(itemTexts).not.toContain(title)
    }

    await user.click(within(submenu).getByText(HEADING_2_LABEL))

    const blocks = await waitFor(() => {
      const current = fragmentToBlocks(fragment)
      expect(current[0]?.type).toBe('heading')
      // `level: 2` KHÁC default `1` của schema, nên assertion này chỉ xanh khi
      // `updateBlock` thực sự nhận `props: item.props`. Xem chú thích ở
      // `HEADING_2_LABEL`.
      expect((current[0] as { props: { level?: number } }).props.level).toBe(2)
      return current
    })
    // Đổi loại chứ không phải thêm block mới, và giữ nguyên nội dung.
    expect(blocks).toHaveLength(1)
    expect(blockText(blocks[0])).toBe('Khối một')

    // `TurnIntoItem` cũng phải trả focus về editor, y như "Nhân đôi" — cùng lý
    // do (Mantine đóng dropdown khi bấm item, còn `Menu` của BlockNote đặt
    // `returnFocus={false}`). Assertion này nằm ở đây chứ không tách test riêng
    // để khỏi dựng lại editor lần nữa. Đã kiểm: xoá `editor.focus()` trong
    // `TurnIntoItem` mà giữ nguyên của `DuplicateBlockItem` thì 8/8
    // test vẫn xanh — đúng dạng "xanh giả" mà dòng dưới bịt lại.
    expect(
      document.activeElement,
      'sau khi "Chuyển thành", focus phải quay về editor chứ không rơi ra ngoài',
    ).toBe(container.querySelector('.bn-editor'))
  })

  it('cả luồng mở menu + Nhân đôi + Chuyển thành không ghi console.error/warn', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const user = userEvent.setup()
    const { blockElements, fragment } = await renderEditor(['Khối một'])

    const dropdown = await openBlockMenu(user, blockElements[0])
    await user.click(within(dropdown).getByText(DUPLICATE_LABEL))
    await waitFor(() => {
      expect(fragmentToBlocks(fragment)).toHaveLength(2)
    })

    const secondDropdown = await openBlockMenu(user, blockElements[0])
    await user.hover(within(secondDropdown).getByText(TURN_INTO_LABEL))
    const submenu = await waitFor(() => {
      const found = document.querySelector<HTMLElement>('.bn-turn-into-dropdown')
      expect(found).toBeTruthy()
      return found as HTMLElement
    })
    await user.click(within(submenu).getByText(HEADING_1_LABEL))

    expect(consoleError.mock.calls, 'không được có console.error trong luồng thao tác').toEqual([])
    expect(consoleWarn.mock.calls, 'không được có console.warn trong luồng thao tác').toEqual([])
  })
})

// ---------------------------------------------------------------------------
// Guard: "Chuyển thành" KHÔNG bắc cầu giữa custom block (mermaid/chart)
// và block thường, theo CẢ HAI CHIỀU.
//
// WHY guard là cần thiết: `updateBlock` THAY (chứ không trộn) props theo
// `propSchema` của type ĐÍCH. ĐÃ ĐO trên editor thật:
//   trước:  {"type":"mermaid","props":{"source":"graph TD; A-->B;"}}
//   sau:    {"type":"paragraph","props":{"backgroundColor":"default",
//            "textColor":"default","textAlignment":"left"},"content":[]}
// Toàn bộ nội dung của mermaid/chart nằm ở `props.source` (schema.ts:12-42) nên
// đổi loại = xoá sạch sơ đồ, trong khi cùng thao tác trên paragraph chỉ đổi thẻ
// bọc và giữ nguyên inline content.
//
// NÓI RÕ ĐỂ KHỎI PHÓNG ĐẠI: mất mát này KHÔNG vĩnh viễn — cùng phép đo cho thấy
// `editor.undo()` khôi phục nguyên vẹn `{"type":"mermaid","props":{"source":
// "graph TD; A-->B;"}}`. Guard tồn tại vì đây là cái bẫy im lặng (bấm một mục
// menu vô hại rồi sơ đồ biến mất), không phải vì không cứu lại được.
// Điều kiện của phép đo: editor ĐÃ `mount()` (đúng như trong app). Probe trên
// một `BlockNoteEditor.create()` headless thì `undo()` KHÔNG khôi phục — đừng
// dựng lại phép đo kiểu đó rồi kết luận đoạn trên sai.
//
// Chiều 2 (block thường → mermaid/chart) đã BẤT KHẢ THI sẵn: submenu dựng từ
// `blockTypeSelectItems`, một danh sách HARDCODE 15 mục / 7 loại chuẩn của thư
// viện (xem `blockTypeSelectSupport.test.ts`). Test dưới đây chốt lại điều đó ở
// tầng UI thật, và quan trọng hơn là chốt guard KHÔNG bắn nhầm sang block thường.
// ---------------------------------------------------------------------------

/**
 * Page chứa ĐÚNG MỘT block thuộc `type`.
 *
 * `makePage` ở trên chỉ dựng được paragraph; các case dưới đây cần block không
 * có inline content (mermaid/chart/divider) nên phải dựng thẳng shape thô.
 */
function makeSingleBlockPage(type: string, props: Record<string, unknown> = {}): Page {
  const page = createPage('Trang test')
  page.blocks = [{ id: `khoi-${type}`, type, props, children: [] } as unknown as Block]
  return page
}

describe('guard "Chuyển thành" giữa custom block và block thường', () => {
  // Vì sao danh sách kỳ vọng chỉ có 2 mục (không có Colors): `BlockColorsItem`
  // `return null` khi block không có prop `textColor` lẫn `backgroundColor`
  // (BlockColorsItem.tsx:20-30), mà propSchema của mermaid/chart chỉ có `source`.
  // Đây là hành vi MẶC ĐỊNH có sẵn, không phải hệ quả của guard.
  const MENU_WITHOUT_TURN_INTO = [DELETE_LABEL, DUPLICATE_LABEL]

  it('block "mermaid" — dropdown KHÔNG có "Chuyển thành", các mục còn lại vẫn nguyên', async () => {
    const user = userEvent.setup()
    const { blockElements } = await renderEditorWithPage(
      makeSingleBlockPage('mermaid', { source: MERMAID_SOURCE }),
    )

    const dropdown = await openBlockMenu(user, blockElements[0])
    const itemTexts = menuItemTexts(dropdown)

    expect(itemTexts, 'block mermaid không được có lối đổi sang loại khác').not.toContain(
      TURN_INTO_LABEL,
    )
    // Khoá TRỌN danh sách: guard chỉ được giết đúng mục "Chuyển thành". Trả
    // `null` cho cả `CustomDragHandleMenu` cũng làm assertion `not.toContain` ở
    // trên xanh, nhưng người dùng mất luôn Xoá/Nhân đôi.
    expect(itemTexts).toEqual(MENU_WITHOUT_TURN_INTO)
  })

  it('block "chart" — dropdown KHÔNG có "Chuyển thành", các mục còn lại vẫn nguyên', async () => {
    const user = userEvent.setup()
    // `source: ''` cho ra placeholder lỗi parse
    // (`src/components/ChartBlock.tsx:31-33`, nhánh `if (!result.ok)`) chứ không
    // dựng <canvas> — jsdom không cài đặt canvas 2d context.
    const { blockElements } = await renderEditorWithPage(makeSingleBlockPage('chart', { source: '' }))

    const dropdown = await openBlockMenu(user, blockElements[0])
    const itemTexts = menuItemTexts(dropdown)

    expect(itemTexts, 'block chart không được có lối đổi sang loại khác').not.toContain(
      TURN_INTO_LABEL,
    )
    expect(itemTexts).toEqual(MENU_WITHOUT_TURN_INTO)
  })

  it('block thường (paragraph) vẫn có "Chuyển thành", danh sách KHÔNG chứa custom block', async () => {
    const user = userEvent.setup()
    const { blockElements } = await renderEditor(['Khối một'])

    const dropdown = await openBlockMenu(user, blockElements[0])
    expect(
      menuItemTexts(dropdown),
      'guard không được bắn nhầm sang block thường',
    ).toContain(TURN_INTO_LABEL)

    await user.hover(within(dropdown).getByText(TURN_INTO_LABEL))
    const submenu = await waitFor(() => {
      const found = document.querySelector<HTMLElement>('.bn-turn-into-dropdown')
      expect(found, 'hover "Chuyển thành" phải mở submenu danh sách loại block').toBeTruthy()
      return found as HTMLElement
    })

    const itemTexts = menuItemTexts(submenu)
    expect(itemTexts.length).toBeGreaterThan(0)
    // Chốt chống "xanh rỗng": nếu `getCustomSlashMenuItems` có ngày trả mảng
    // rỗng thì vòng `for` bên dưới không chạy assertion nào mà test vẫn xanh.
    //
    // CỐ Ý dùng vòng `not.toContain` chứ không lặp lại
    // `toEqual(blockTypeSelectItems(...).map(i => i.name))`: assertion mạnh đó đã
    // là của test "Chuyển thành liệt kê đúng các loại block chuẩn" — chép sang đây thì hai test đỏ/xanh cùng lúc với
    // mọi thay đổi và test này không còn chốt riêng được điều gì. Việc của guard
    // ở chiều này là hai bất biến khác hẳn: guard KHÔNG bắn nhầm sang block
    // thường, và danh sách không chứa custom block nào của schema.
    expect(CUSTOM_BLOCK_TITLES.length).toBeGreaterThan(0)
    for (const title of CUSTOM_BLOCK_TITLES) {
      expect(itemTexts, `danh sách đổi loại không được chứa custom block "${title}"`).not.toContain(
        title,
      )
    }
  })

  it('guard chỉ nhắm CUSTOM block — "divider" (block mặc định, content "none") vẫn đổi loại được', async () => {
    const user = userEvent.setup()
    // `divider` là bẫy của mọi cách nhận diện dựa trên hình dạng block: nó cũng
    // là `content: 'none'` và cũng không có prop màu, y hệt mermaid/chart —
    // nhưng là block MẶC ĐỊNH của BlockNote nên `blockTypeSelectItems` chuyển đổi
    // nó bình thường. Test này khoá bất biến "guard derive từ defaultBlockSpecs,
    // không phải từ content/props".
    const { blockElements } = await renderEditorWithPage(makeSingleBlockPage('divider'))

    const dropdown = await openBlockMenu(user, blockElements[0])

    expect(
      menuItemTexts(dropdown),
      'divider là block mặc định, không được dính guard custom block',
    ).toEqual([DELETE_LABEL, DUPLICATE_LABEL, TURN_INTO_LABEL])
  })
})
