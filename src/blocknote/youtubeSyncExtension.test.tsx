import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BlockNoteEditor } from '@blocknote/core'
import type { EditorState } from 'prosemirror-state'
import type { DecorationSet, EditorView } from 'prosemirror-view'
import { installBlocknotePolyfills } from '../test/blocknoteJsdomPolyfills'
import { schema } from './schema'
import { baoDoanDangPhat, onYeuCauSeek } from './blocks/youtube/youtubeBus'
import type { BlockLike } from './blocks/youtube/timDuLieu'
import {
  CLASS_DONG_DANG_PHAT,
  posSangSeekMs,
  YoutubeSyncExtension,
  youtubeSyncDecorations,
  youtubeSyncPluginKey,
} from './youtubeSyncExtension'

// Mount view ProseMirror THẬT (`editor.mount`) chứ không chỉ dựng `EditorState`:
// cả hai nửa của tính năng này chỉ tồn tại khi có view — `view()` là nơi plugin
// đăng ký vào bus, `handleClick` là một prop của view. Một test cấp state thuần
// sẽ xanh mà không bao giờ chạm tới đăng ký bus lẫn cú bấm.
installBlocknotePolyfills()

const DIR = path.dirname(fileURLToPath(import.meta.url))
const VIDEO_ID = 'dQw4w9WgXcQ'
const NGUON = JSON.stringify({ url: `https://youtu.be/${VIDEO_ID}`, videoId: VIDEO_ID })

/**
 * Bảng phụ đề của test: tiêu đề + BA hàng dữ liệu, hàng GIỮA có thời gian
 * không đọc được.
 *
 * Hàng hỏng nằm ở giữa là chủ đích: nó tách "chỉ số đoạn" (`i`, đếm trên các
 * hàng HỢP LỆ) khỏi "chỉ số hàng trong bảng". Bảng toàn hàng hợp lệ thì hai
 * đại lượng trùng nhau và một bản cài đặt lấy thẳng `i + 1` vẫn xanh.
 */
const HANG = [
  ['Thời gian', 'Gốc', 'Tiếng Việt'],
  ['00:00.0 - 00:02.0', 'hello', 'xin chào'],
  ['chưa rõ', 'hmm', 'ừm'],
  ['00:02.0 - 00:04.0', 'world', 'thế giới'],
]

/** Hàng bảng (chỉ số trong `HANG`) ứng với từng đoạn hợp lệ `i`. */
const HANG_HOP_LE = [1, 3]

function dungEditor(hang: string[][] = HANG) {
  return BlockNoteEditor.create({
    schema,
    initialContent: [
      { type: 'youtube', props: { source: NGUON } },
      {
        type: 'table',
        content: { type: 'tableContent', rows: hang.map((cells) => ({ cells })) },
      },
    ],
    extensions: [YoutubeSyncExtension()],
  })
}

interface DaMount {
  editor: ReturnType<typeof dungEditor>
  view: EditorView
  host: HTMLElement
  unmount: () => void
}

function mount(hang: string[][] = HANG): DaMount {
  const editor = dungEditor(hang)
  const host = document.createElement('div')
  document.body.appendChild(host)
  editor.mount(host)
  const view = editor._tiptapEditor.view
  return {
    editor,
    view,
    host,
    unmount: () => {
      editor.unmount()
      host.remove()
    },
  }
}

/**
 * Gọi thẳng `props.decorations` của plugin.
 *
 * `view.someProp('decorations')` chỉ trả cái ĐẦU TIÊN trong danh sách plugin,
 * mà BlockNote có sẵn vài plugin cũng khai prop này — lọc theo đúng key mới
 * chắc đang đọc decoration của chính extension này.
 */
function decoCuaPlugin(state: EditorState): DecorationSet {
  const plugin = youtubeSyncPluginKey.get(state)
  expect(plugin, 'plugin phải được đăng ký trong state').toBeTruthy()
  const fn = plugin!.props.decorations
  expect(fn, 'plugin phải khai props.decorations').toBeTruthy()
  return fn!.call(plugin!, state) as DecorationSet
}

/** Vị trí `[from, to)` của từng `tableRow`, theo đúng thứ tự trong bảng. */
function viTriHang(state: EditorState): { from: number; to: number }[] {
  const ra: { from: number; to: number }[] = []
  state.doc.descendants((node, pos) => {
    if (node.type.name !== 'table') return true
    node.forEach((row, offset) => {
      const from = pos + 1 + offset
      ra.push({ from, to: from + row.nodeSize })
    })
    return false
  })
  return ra
}

/** Một vị trí nằm TRONG ô thứ `cot` của hàng `hang` (chỉ số theo `HANG`). */
function viTriTrongO(state: EditorState, hang: number, cot: number): number {
  let ra = -1
  state.doc.descendants((node, pos) => {
    if (node.type.name !== 'table') return true
    node.forEach((row, rowOffset, rowIndex) => {
      if (rowIndex !== hang) return
      row.forEach((_o, cellOffset, colIndex) => {
        // +1 vào trong hàng, +1 vào trong ô, +1 nữa vào `tableParagraph`.
        if (colIndex === cot) ra = pos + 1 + rowOffset + 1 + cellOffset + 2
      })
    })
    return false
  })
  expect(ra, 'phải tìm được ô').toBeGreaterThan(0)
  return ra
}

/** `<tr>` trong DOM, theo đúng thứ tự trong bảng. */
function trongDom(host: HTMLElement): HTMLElement[] {
  return Array.from(host.querySelectorAll('tr'))
}

function bamChuot(view: EditorView, pos: number, init: MouseEventInit = {}): boolean {
  const event = new MouseEvent('click', { button: 0, bubbles: true, ...init })
  // `someProp` trả về giá trị TRUTHY đầu tiên; mọi handler trả `false` thì kết
  // quả là `undefined` — tức không plugin nào nuốt cú bấm.
  return view.someProp('handleClick', (f) => f(view, pos, event)) === true
}

let daMount: DaMount | undefined
let boSeek: (() => void) | undefined

afterEach(() => {
  boSeek?.()
  boSeek = undefined
  daMount?.unmount()
  daMount = undefined
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

describe('YoutubeSyncExtension — tô hàng đang phát', () => {
  it('baoDoanDangPhat(1) tô ĐÚNG hàng hợp lệ thứ hai (hàng 3 của bảng), không phải hàng 2', () => {
    daMount = mount()
    baoDoanDangPhat(1)

    const state = daMount.editor._tiptapEditor.state
    expect(youtubeSyncPluginKey.getState(state)?.i).toBe(1)

    const found = decoCuaPlugin(state).find()
    expect(found).toHaveLength(1)
    const hang = viTriHang(state)
    expect({ from: found[0].from, to: found[0].to }).toEqual(hang[HANG_HOP_LE[1]])

    // Và class phải tới được DOM thật: decoration đúng vị trí mà neo sai node
    // thì `<tr>` không bao giờ đổi màu.
    const tr = trongDom(daMount.host)
    expect(tr).toHaveLength(HANG.length)
    expect(tr[HANG_HOP_LE[1]].classList.contains(CLASS_DONG_DANG_PHAT)).toBe(true)
    expect(tr.filter((el) => el.classList.contains(CLASS_DONG_DANG_PHAT))).toHaveLength(1)
  })

  it('đoạn 0 tô hàng dữ liệu ĐẦU; hàng tiêu đề không bao giờ bị tô', () => {
    daMount = mount()
    baoDoanDangPhat(0)

    const state = daMount.editor._tiptapEditor.state
    const found = decoCuaPlugin(state).find()
    expect(found).toHaveLength(1)
    expect({ from: found[0].from, to: found[0].to }).toEqual(viTriHang(state)[HANG_HOP_LE[0]])
    expect(trongDom(daMount.host)[0].classList.contains(CLASS_DONG_DANG_PHAT)).toBe(false)
  })

  it('baoDoanDangPhat(null) xoá hết decoration và class trong DOM', () => {
    daMount = mount()
    baoDoanDangPhat(1)
    expect(decoCuaPlugin(daMount.editor._tiptapEditor.state).find()).toHaveLength(1)

    baoDoanDangPhat(null)
    const state = daMount.editor._tiptapEditor.state
    expect(youtubeSyncPluginKey.getState(state)?.i).toBeNull()
    expect(decoCuaPlugin(state).find()).toHaveLength(0)
    expect(trongDom(daMount.host).some((el) => el.classList.contains(CLASS_DONG_DANG_PHAT))).toBe(
      false,
    )
  })

  it('chỉ số ngoài khoảng → không decoration nào (không ném)', () => {
    daMount = mount()
    baoDoanDangPhat(99)
    expect(decoCuaPlugin(daMount.editor._tiptapEditor.state).find()).toHaveLength(0)
  })

  it('trang không có block youtube → không decoration nào', () => {
    const editor = BlockNoteEditor.create({
      schema,
      initialContent: [
        { type: 'table', content: { type: 'tableContent', rows: HANG.map((cells) => ({ cells })) } },
      ],
      extensions: [YoutubeSyncExtension()],
    })
    const host = document.createElement('div')
    document.body.appendChild(host)
    editor.mount(host)
    daMount = { editor, view: editor._tiptapEditor.view, host, unmount: () => (editor.unmount(), host.remove()) }

    baoDoanDangPhat(0)
    expect(decoCuaPlugin(editor._tiptapEditor.state).find()).toHaveLength(0)
  })
})

describe('YoutubeSyncExtension — bấm ô thời gian để tua', () => {
  it('bấm ô thời gian của hàng hợp lệ đầu → seek 0 ms, và KHÔNG nuốt cú bấm', () => {
    daMount = mount()
    const seek = vi.fn()
    boSeek = onYeuCauSeek(seek)

    const nuot = bamChuot(daMount.view, viTriTrongO(daMount.editor._tiptapEditor.state, 1, 0))

    expect(seek).toHaveBeenCalledWith(0)
    expect(nuot).toBe(false)
  })

  it('bấm ô thời gian của hàng hợp lệ thứ hai → seek đúng mốc của hàng ĐÓ', () => {
    daMount = mount()
    const seek = vi.fn()
    boSeek = onYeuCauSeek(seek)

    bamChuot(daMount.view, viTriTrongO(daMount.editor._tiptapEditor.state, 3, 0))

    expect(seek).toHaveBeenCalledWith(2000)
  })

  it('bấm ô KHÔNG phải cột thời gian, ô tiêu đề, hay hàng giờ hỏng → không tua', () => {
    daMount = mount()
    const seek = vi.fn()
    boSeek = onYeuCauSeek(seek)
    const state = daMount.editor._tiptapEditor.state

    bamChuot(daMount.view, viTriTrongO(state, 1, 1))
    bamChuot(daMount.view, viTriTrongO(state, 0, 0))
    bamChuot(daMount.view, viTriTrongO(state, 2, 0))

    expect(seek).not.toHaveBeenCalled()
  })

  it('bảng KHÁC trên cùng trang (không phải bảng phụ đề) → bấm ô giờ cũng không tua', () => {
    const editor = BlockNoteEditor.create({
      schema,
      initialContent: [
        { type: 'youtube', props: { source: NGUON } },
        { type: 'table', content: { type: 'tableContent', rows: HANG.map((cells) => ({ cells })) } },
        {
          type: 'table',
          content: {
            type: 'tableContent',
            // Tiêu đề khác → `timDuLieu` không nhận đây là bảng phụ đề, dù ô
            // đầu của nó đọc ra giờ ngon lành.
            rows: [{ cells: ['Mốc', 'Ghi chú'] }, { cells: ['00:10.0 - 00:12.0', 'x'] }],
          },
        },
      ],
      extensions: [YoutubeSyncExtension()],
    })
    const host = document.createElement('div')
    document.body.appendChild(host)
    editor.mount(host)
    daMount = { editor, view: editor._tiptapEditor.view, host, unmount: () => (editor.unmount(), host.remove()) }
    const seek = vi.fn()
    boSeek = onYeuCauSeek(seek)

    // Ô giờ của bảng CUỐI (bảng "Mốc/Ghi chú"), hàng dữ liệu đầu tiên.
    const state = editor._tiptapEditor.state
    let pos = -1
    state.doc.descendants((node, tablePos) => {
      if (node.type.name !== 'table') return true
      node.forEach((_hang, rowOffset, rowIndex) => {
        if (rowIndex === 1) pos = tablePos + 1 + rowOffset + 1 + 2
      })
      return false
    })
    expect(pos).toBeGreaterThan(0)

    bamChuot(daMount.view, pos)
    expect(seek).not.toHaveBeenCalled()
  })

  it('bấm kèm phím bổ trợ hoặc chuột phải → không tua (Ctrl+bấm là thao tác chọn của hệ điều hành)', () => {
    daMount = mount()
    const seek = vi.fn()
    boSeek = onYeuCauSeek(seek)
    const pos = viTriTrongO(daMount.editor._tiptapEditor.state, 1, 0)

    bamChuot(daMount.view, pos, { ctrlKey: true })
    bamChuot(daMount.view, pos, { metaKey: true })
    bamChuot(daMount.view, pos, { shiftKey: true })
    bamChuot(daMount.view, pos, { altKey: true })
    bamChuot(daMount.view, pos, { button: 2 })

    expect(seek).not.toHaveBeenCalled()
  })
})

describe('YoutubeSyncExtension — vòng đời', () => {
  it('huỷ view thì BỎ đăng ký bus: tin sau đó không dispatch vào view đã chết', () => {
    const daDung = mount()
    baoDoanDangPhat(0)
    expect(youtubeSyncPluginKey.getState(daDung.editor._tiptapEditor.state)?.i).toBe(0)

    daDung.unmount()

    // Chỉ "không ném" là KHÔNG đủ răng: phép thử đột biến (bỏ hẳn thân
    // `destroy`) cho thấy dispatch vào view đã huỷ vẫn chạy êm và state nhảy
    // lên 1. Vì vậy điều kiện thật nằm ở dòng dưới — state đứng yên, tức
    // callback đã thật sự rời khỏi bus.
    expect(() => baoDoanDangPhat(1)).not.toThrow()
    expect(youtubeSyncPluginKey.getState(daDung.editor._tiptapEditor.state)?.i).toBe(0)
  })
})

describe('YoutubeSyncExtension — laBanXem (bản xem lịch sử không tham gia bus)', () => {
  function mountBanXem(hang: string[][] = HANG): DaMount {
    const editor = BlockNoteEditor.create({
      schema,
      initialContent: [
        { type: 'youtube', props: { source: NGUON } },
        { type: 'table', content: { type: 'tableContent', rows: hang.map((cells) => ({ cells })) } },
      ],
      extensions: [YoutubeSyncExtension({ laBanXem: true })],
    })
    const host = document.createElement('div')
    document.body.appendChild(host)
    editor.mount(host)
    return { editor, view: editor._tiptapEditor.view, host, unmount: () => (editor.unmount(), host.remove()) }
  }

  it('baoDoanDangPhat từ bus KHÔNG tô hàng: bản xem không đăng ký nghe', () => {
    daMount = mountBanXem()
    baoDoanDangPhat(1)
    const state = daMount.editor._tiptapEditor.state
    expect(youtubeSyncPluginKey.getState(state)?.i).toBeNull()
    expect(decoCuaPlugin(state).find()).toHaveLength(0)
  })

  it('bấm ô thời gian KHÔNG dispatch yeuCauSeek (không tua video của trang sống), nhưng vẫn không nuốt cú bấm', () => {
    daMount = mountBanXem()
    const seek = vi.fn()
    boSeek = onYeuCauSeek(seek)

    const nuot = bamChuot(daMount.view, viTriTrongO(daMount.editor._tiptapEditor.state, 1, 0))

    expect(seek).not.toHaveBeenCalled()
    expect(nuot).toBe(false)
  })

  it('extension object mang laBanXem: true — YoutubeBlockUI đọc qua editor.getExtension(YoutubeSyncExtension)', () => {
    daMount = mountBanXem()
    expect(daMount.editor.getExtension(YoutubeSyncExtension)?.laBanXem).toBe(true)
  })
})

/**
 * Hai hàm thuần EXPORT ra để gọi thẳng — không phải để trang trí.
 *
 * Cả hai chạy được trên editor headless (không mount view), nên ca biên nào
 * không cần tới bus hay cú bấm thì kiểm ở đây: rẻ hơn, và khi đỏ thì chỉ đúng
 * một lớp bị nghi ngờ.
 */
describe('hàm thuần: youtubeSyncDecorations / posSangSeekMs', () => {
  function headless(source = NGUON) {
    const editor = BlockNoteEditor.create({
      schema,
      initialContent: [
        { type: 'youtube', props: { source } },
        { type: 'table', content: { type: 'tableContent', rows: HANG.map((cells) => ({ cells })) } },
      ],
    })
    return {
      state: editor._tiptapEditor.state,
      blocks: editor.document as unknown as BlockLike[],
      bangId: editor.document[1].id,
    }
  }

  it('i = null → tập rỗng, không đụng tài liệu', () => {
    const { state, blocks } = headless()
    expect(youtubeSyncDecorations(state, null, blocks).find()).toHaveLength(0)
  })

  it('i = 0 → đúng một decoration, phủ trọn hàng hợp lệ đầu', () => {
    const { state, blocks } = headless()
    const found = youtubeSyncDecorations(state, 0, blocks).find()
    expect(found).toHaveLength(1)
    expect({ from: found[0].from, to: found[0].to }).toEqual(viTriHang(state)[HANG_HOP_LE[0]])
  })

  it('source của block youtube không đọc được → tập rỗng (không ném)', () => {
    // Người dùng gõ tay vào fence ```youtube là ra đúng ca này.
    const { state, blocks } = headless('{ chưa phải JSON')
    expect(youtubeSyncDecorations(state, 0, blocks).find()).toHaveLength(0)
  })

  it('posSangSeekMs: ô đầu của hàng hợp lệ → mốc; ô thứ hai → null', () => {
    const { state, bangId } = headless()
    expect(posSangSeekMs(state.doc, bangId, viTriTrongO(state, 3, 0))).toBe(2000)
    expect(posSangSeekMs(state.doc, bangId, viTriTrongO(state, 3, 1))).toBeNull()
  })

  it('posSangSeekMs: id bảng không khớp → null dù vị trí nằm trong một bảng thật', () => {
    const { state } = headless()
    expect(posSangSeekMs(state.doc, 'khong-co-bang-nao-mang-id-nay', viTriTrongO(state, 1, 0))).toBeNull()
  })
})

/** `youtube.css` đã bóc comment — comment ở file đó có trích cả tên thuộc tính. */
function cssKhongComment(): string {
  return readFileSync(path.join(DIR, 'blocks', 'youtube', 'youtube.css'), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  )
}

describe('youtube.css — lớp neo của decoration', () => {
  it('có rule cho class mà plugin gắn (decoration đúng mà CSS trỏ nhầm thì không ai thấy)', () => {
    expect(cssKhongComment()).toContain(`.${CLASS_DONG_DANG_PHAT}`)
  })

  it('dấu hiệu KHÔNG chỉ dựa vào nền — nền bị style inline của ô đè mất', () => {
    // `cellBackgroundColor` (Editor.tsx) và lớp tô màu theo luật cột đều ghi
    // `background-color` INLINE lên node ô, và inline thắng file này. Một rule
    // chỉ có nền sẽ xanh ở mọi test nhưng vô hình đúng trên bảng đã tô màu.
    const rule = cssKhongComment()
      .split(`.${CLASS_DONG_DANG_PHAT}`)[1]
      ?.split('}')[0]
    expect(rule).toBeTruthy()
    expect(rule).toContain('box-shadow')
    // `background` trần nuốt cả các khai báo nền khác; chỉ dùng longhand.
    expect(rule).not.toMatch(/(^|[;{\s])background\s*:/)
  })
})
