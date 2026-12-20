import { useMemo } from 'react'
import type { ReactNode } from 'react'
import { defaultBlockSpecs, editorHasBlockWithType } from '@blocknote/core'
import type { Block, BlockSchema, InlineContentSchema, PartialBlock, StyleSchema } from '@blocknote/core'
import { SideMenuExtension } from '@blocknote/core/extensions'
import {
  BlockColorsItem,
  DragHandleMenu,
  RemoveBlockItem,
  SideMenu,
  TableColumnHeaderItem,
  TableRowHeaderItem,
  blockTypeSelectItems,
  useBlockNoteEditor,
  useComponentsContext,
  useDictionary,
  useExtensionState,
} from '@blocknote/react'
import { t } from '../i18n/dich'

// ---------------------------------------------------------------------------
// F014 — Side Menu tuỳ biến: giữ nguyên toàn bộ hành vi mặc định của BlockNote
// (nút "+", drag-handle kéo-thả, và trong dropdown là Delete/Colors/2 mục bảng)
// rồi bổ sung 2 mục "Chuyển thành" (Turn into) và "Nhân đôi" (Duplicate).
//
// Nhãn của 2 mục MỚI đi qua `t()` của catalog app: `Dictionary` của BlockNote
// là type đóng, không locale nào (kể cả `vi`) có key cho "Turn into"/"Duplicate".
// Ngược lại, các mục MẶC ĐỊNH vẫn đọc nhãn từ `useDictionary()` để tự đổi theo
// ngày dự án bật locale `vi` cho editor.
// ---------------------------------------------------------------------------
// HAI QUYẾT ĐỊNH ĐÃ CÂN NHẮC RỒI CHỌN KHÔNG LÀM — ghi ở đây để phiên sau không
// tưởng là sót và "sửa" ngược lại:
//
// 1. KHÔNG tôn trọng multi-selection. `DuplicateBlockItem` và `TurnIntoItem` bên
//    dưới luôn tác động lên đúng MỘT block đang hover. Upstream không nhất quán
//    ở điểm này: `RemoveBlockItem.tsx:26-31` có đọc `editor.getSelection()?.blocks`
//    và xoá cả cụm, nhưng `BlockColorsItem.tsx:59-78` thì chỉ đổi màu đúng block
//    đang hover, không hề gọi `getSelection()`. Hành vi theo vùng chọn không phải
//    yêu cầu, nên ta bám theo `BlockColorsItem` — mẫu đơn giản hơn và
//    cũng là mặc định của BlockNote.
//
// 2. KHÔNG bọc try/catch quanh `insertBlocks`/`updateBlock`. Cả hai throw
//    `Block with ID ... not found` khi block biến mất khỏi tài liệu giữa lúc
//    dropdown còn mở — undo, hoặc một peer xoá nó trong phiên collab
//    (insertBlocks.ts:35-38 và updateBlock.ts:537-540). Phơi nhiễm này y hệt
//    `RemoveBlockItem`/`BlockColorsItem` mặc định (chúng cũng không bắt), nên bắt
//    riêng ở đây chỉ làm 2 mục mới lệch chuẩn phần còn lại của menu. Lưu ý hợp
//    đồng AC3 ("không ghi console.error") chỉ nói về luồng thao tác bình thường,
//    không phải về race hiếm này.
// ---------------------------------------------------------------------------


type AnyBlock = Block<BlockSchema, InlineContentSchema, StyleSchema>
type AnyPartialBlock = PartialBlock<BlockSchema, InlineContentSchema, StyleSchema>

/**
 * Bản sao sâu của một block đã BỎ HẾT id (của chính nó lẫn của mọi block con).
 *
 * WHY phải bỏ id: `insertBlocks` chuyển thẳng object này qua `blockToNode`, và
 * hàm đó chỉ sinh id mới khi `id === undefined` (blockToNode.ts:341-344) — giữ
 * lại id cũ sẽ tạo 2 block trùng id trong tài liệu.
 *
 * WHY vẫn copy `children`: các block lồng nhau (toggle list, toggle heading...)
 * mà mất phần con thì "nhân đôi" ra một bản khuyết, không còn là bản sao. Vì
 * `blockToNode` đệ quy xuống children nên phải bỏ id ở MỌI tầng, không chỉ tầng
 * gốc.
 */
function duplicateWithoutIds(block: AnyBlock): AnyPartialBlock {
  const { id: _id, children, ...rest } = block
  return {
    ...rest,
    children: children.map((child) => duplicateWithoutIds(child as AnyBlock)),
  } as AnyPartialBlock
}

/** Mục "Nhân đôi" — chèn bản sao của block hiện tại ngay SAU nó. */
function DuplicateBlockItem(props: { children: ReactNode }) {
  const Components = useComponentsContext()!
  const editor = useBlockNoteEditor<BlockSchema, InlineContentSchema, StyleSchema>()
  // `SideMenuController` render component side menu KHÔNG truyền prop nào
  // (SideMenuController.tsx:103), nên block hiện tại chỉ lấy được qua state của
  // extension — đúng cách mà `RemoveBlockItem` mặc định đang làm.
  const block = useExtensionState(SideMenuExtension, {
    editor,
    selector: (state) => state?.block,
  })

  if (block === undefined) {
    return null
  }

  return (
    <Components.Generic.Menu.Item
      className={'bn-menu-item'}
      onClick={() => {
        // `editor.focus()` (BlockNoteEditor.ts:799-804 → `prosemirrorView.focus()`)
        // là BẮT BUỘC, không phải thừa: Mantine đóng dropdown ngay khi bấm item
        // (mặc định `closeOnItemClick: true` — Menu.mjs:33-43, MenuItem.mjs:46-55)
        // còn `Menu` của BlockNote lại đặt `returnFocus={false}`
        // (@blocknote/mantine/src/menu/Menu.tsx:43), nên không ai trả focus về
        // editor — nó rơi về `document.body` và người dùng gõ phím không vào đâu
        // cả. `TurnIntoItem` bên dưới cũng gọi vì đúng lý do này.
        editor.focus()
        // `placement` mặc định của insertBlocks là "before", nên "after" phải
        // truyền tường minh (BlockNoteEditor.ts:1036-1046).
        editor.insertBlocks([duplicateWithoutIds(block as AnyBlock)], block, 'after')
      }}
    >
      {props.children}
    </Components.Generic.Menu.Item>
  )
}

/**
 * Block này có phải custom block của dự án (không nằm trong bộ mặc định của
 * BlockNote) hay không.
 *
 * WHY dùng `defaultBlockSpecs` chứ không hardcode `['mermaid', 'chart']`: thêm
 * custom block thứ ba sau này thì guard tự phủ luôn, không ai phải nhớ sửa ở
 * đây. Nguồn chân lý là chính danh sách mà `schema.ts` spread vào
 * `BlockNoteSchema.create` (schema.ts:44-50), nên hai chỗ không thể lệch nhau.
 *
 * WHY KHÔNG nhận diện theo `content: 'none'`: `divider` mặc định cũng là
 * `content: 'none'` và cũng không có prop màu, y hệt mermaid/chart — nhận diện
 * kiểu đó sẽ cấm nhầm một block mặc định mà BlockNote chuyển đổi được bình
 * thường. Vế này CÓ test phủ: "divider ... vẫn đổi loại được".
 *
 * Cũng không nhận diện theo "có prop `source`", nhưng nói rõ: đây là lý lẽ
 * thiết kế CHƯA CÓ TEST PHỦ. ĐÃ ĐO: đổi guard thành `'source' in block.props`
 * vẫn xanh 12/12 test của `sideMenu.test.tsx`, vì `divider` có propSchema rỗng
 * và không block mặc định nào dùng tên prop `source`. Muốn khoá vế này phải bịa
 * thêm một custom block không có `source` — không tương xứng với phạm vi F015
 * nên cố ý bỏ.
 *
 * `Object.hasOwn` chứ không phải `in`: `in` leo cả prototype chain nên một block
 * đặt tên "toString"/"constructor" sẽ bị coi nhầm là block mặc định. Cũng là
 * phòng thủ CHƯA có test phủ (không block type nào trong app mang tên đó).
 */
function isCustomBlockType(type: string): boolean {
  return !Object.hasOwn(defaultBlockSpecs, type)
}

/** Mục "Chuyển thành" — submenu đổi loại block hiện tại. */
function TurnIntoItem(props: { children: ReactNode }) {
  const Components = useComponentsContext()!
  const dict = useDictionary()
  const editor = useBlockNoteEditor<BlockSchema, InlineContentSchema, StyleSchema>()
  const block = useExtensionState(SideMenuExtension, {
    editor,
    selector: (state) => state?.block,
  })

  // Phỏng theo helper + bộ lọc schema của Block Type Select
  // (BlockTypeSelect.tsx:146-161, `filteredItems`) để 2 chỗ đổi loại block trong
  // app không bao giờ lệch danh sách nhau. "Phỏng theo" chứ không phải copy
  // nguyên văn: upstream nhận thêm prop `items` nên memo trên `[editor,
  // props.items]`, còn ở đây không có prop đó và nguồn nhãn là `useDictionary()`,
  // nên deps đúng phải là `[dict, editor]`. Hệ quả có chủ đích: `blockTypeSelectItems` hardcode
  // 15 MỤC (chỉ 7 loại block — 9/15 mục là biến thể của `heading`) nên
  // "mermaid"/"chart" không xuất hiện ở đây (xem `blockTypeSelectSupport.test.ts`).
  const items = useMemo(
    () =>
      blockTypeSelectItems(dict).filter((item) =>
        editorHasBlockWithType(
          editor,
          item.type,
          Object.fromEntries(
            Object.entries(item.props ?? {}).map(([propName, propValue]) => [
              propName,
              typeof propValue,
            ]),
          ) as Record<string, 'string' | 'number' | 'boolean'>,
        ),
      ),
    [dict, editor],
  )

  // F015 — guard ẩn hẳn mục "Chuyển thành" trên custom block. Chặn ở tầng UI
  // (chứ không ở tầng `updateBlock`) vì đây là toàn bộ lối vào: submenu chỉ dựng
  // từ `blockTypeSelectItems`, một danh sách hardcode 15 mục / 7 loại CHUẨN, nên
  // chiều ngược lại (block thường → mermaid/chart) vốn đã bất khả thi. Chặn ở
  // `updateBlock` sẽ phải bọc một API dùng chung cho cả app chỉ để phục vụ đúng
  // một menu, và vẫn để người dùng bấm vào một mục rồi... không có gì xảy ra.
  //
  // GIỚI HẠN CÓ CHỦ ĐÍCH — guard này KHÔNG kín, đừng tưởng là đã xong:
  // `isCustomBlockType('image') === false`, nên "Chuyển thành" vẫn hiện trên
  // image/video/audio/file/table/codeBlock. ĐÃ ĐO: `image → paragraph` cũng mất
  // trắng `url`/`caption`/`name`/`showPreview` — đúng cùng một class mất dữ liệu
  // mà guard sinh ra để chặn. Cố ý không mở rộng: phạm vi F015 chỉ nói về
  // mermaid/chart, và chặn cả block mặc định là đổi hành vi chuẩn của BlockNote
  // (cần thiết kế riêng trước).
  //
  // Guard PHẢI đứng SAU mọi hook (`useMemo` ở trên): return sớm trước hook sẽ
  // làm lệch thứ tự hook giữa các lần render. Ở repo này không có lưới an toàn
  // `react-hooks/rules-of-hooks` vì `npm run lint` (oxlint) đang hỏng.
  if (block === undefined || isCustomBlockType(block.type)) {
    return null
  }

  return (
    <Components.Generic.Menu.Root position={'right'} sub={true}>
      <Components.Generic.Menu.Trigger sub={true}>
        <Components.Generic.Menu.Item className={'bn-menu-item'} subTrigger={true}>
          {props.children}
        </Components.Generic.Menu.Item>
      </Components.Generic.Menu.Trigger>

      <Components.Generic.Menu.Dropdown
        sub={true}
        className={'bn-menu-dropdown bn-turn-into-dropdown'}
      >
        {items.map((item) => {
          const Icon = item.icon
          return (
            <Components.Generic.Menu.Item
              // `type` một mình không đủ làm key: 9 mục heading dùng chung
              // type "heading", chỉ khác nhau ở props.
              key={`${item.type}-${item.name}`}
              className={'bn-menu-item'}
              icon={<Icon size={16} />}
              onClick={() => {
                editor.focus()
                // `transact` bọc đúng MỘT lời gọi nên chưa gộp undo step nào —
                // giữ để khớp nguyên khuôn upstream (BlockTypeSelect.tsx:182-189
                // bọc vòng `for` qua `selectedBlocks`), và để ngày hỗ trợ
                // multi-selection thì chỉ cần thêm vòng lặp vào trong. Cố ý,
                // không phải chép sót.
                editor.transact(() => {
                  editor.updateBlock(block, {
                    type: item.type,
                    props: item.props,
                  } as AnyPartialBlock)
                })
              }}
            >
              {item.name}
            </Components.Generic.Menu.Item>
          )
        })}
      </Components.Generic.Menu.Dropdown>
    </Components.Generic.Menu.Root>
  )
}

/**
 * Dropdown của drag-handle: liệt kê LẠI đầy đủ 4 mục mặc định rồi thêm 2 mục
 * mới.
 *
 * Phải liệt kê lại thủ công vì `DragHandleMenu` coi `children` là THAY THẾ chứ
 * không phải bổ sung (DragHandleMenu.tsx:28-39) — không có cách nào "append".
 * Bản thân các item mặc định tự ẩn khi không áp dụng (2 mục bảng trả null ngoài
 * table), nên liệt kê hết là an toàn.
 */
function CustomDragHandleMenu() {
  const dict = useDictionary()

  return (
    <DragHandleMenu>
      <RemoveBlockItem>{dict.drag_handle.delete_menuitem}</RemoveBlockItem>
      <DuplicateBlockItem>{t('editor.chrome.nhanDoi')}</DuplicateBlockItem>
      <TurnIntoItem>{t('editor.chrome.chuyenThanh')}</TurnIntoItem>
      <BlockColorsItem>{dict.drag_handle.colors_menuitem}</BlockColorsItem>
      <TableRowHeaderItem>{dict.drag_handle.header_row_menuitem}</TableRowHeaderItem>
      <TableColumnHeaderItem>{dict.drag_handle.header_column_menuitem}</TableColumnHeaderItem>
    </DragHandleMenu>
  )
}

/**
 * Component truyền cho `<SideMenuController sideMenu={...} />`.
 *
 * Bọc `SideMenu` mặc định (KHÔNG truyền children) để giữ nguyên nút "+" và
 * drag-handle kéo-thả của BlockNote — chỉ thay đúng phần dropdown.
 */
export function CustomSideMenu() {
  return <SideMenu dragHandleMenu={CustomDragHandleMenu} />
}
