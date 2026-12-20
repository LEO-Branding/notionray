import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { BlockNoteEditor } from '@blocknote/core'
import { render, waitFor } from '@testing-library/react'
import * as Y from 'yjs'
import { createPage } from '../models/factory'
import { blocksIntoFragment } from '../collab/conversion'
import type { Page } from '../models/types'
import { installBlocknotePolyfills } from '../test/blocknoteJsdomPolyfills'
import { ThemeProvider } from '../theme/ThemeProvider'
import {
  distEntryBundleName,
  ensureFreshDistBuild,
  readDistBundles,
} from '../test/ensureFreshDistBuild'
import { codeBlockOptions, schema } from './schema'
import { SUPPORTED_CODE_LANGUAGES } from './codeLanguages'

// Polyfill jsdom cho ProseMirror/BlockNote — cần vì test dưới đây mount Editor
// THẬT để chứng minh `supportedLanguages` đã được NỐI vào schema, chứ không chỉ
// tồn tại như một hằng số chết trong module.
installBlocknotePolyfills()

// Bảy ngôn ngữ mà dự án hỗ trợ TỪ ĐẦU. Sau khi mở rộng lên ~60 ngôn ngữ,
// bảy id này vẫn phải tồn tại NGUYÊN VĂN: `props.language` của mọi code block đã
// lưu là một trong số đó, đổi id là làm chúng rơi ra ngoài danh sách và hiện
// <select> trống. Đây là ràng buộc TƯƠNG THÍCH NGƯỢC với dữ liệu, không phải sở
// thích.
const LEGACY_LANGUAGE_IDS = [
  'javascript',
  'typescript',
  'python',
  'bash',
  'json',
  'html',
  'css',
] as const

// Số ngôn ngữ hiện tại. Chốt CON SỐ (không chép cả danh sách 61 dòng vào đây):
// mục đích là buộc mọi lần thêm/bớt ngôn ngữ phải là hành động CÓ Ý THỨC, còn
// tính đúng đắn của từng mục đã có các test bất biến bên dưới lo (thứ tự, alias
// không đụng nhau, loader grammar khớp 1-1 — test cuối nằm ở
// `codeBlockHighlighter.test.ts`).
const EXPECTED_LANGUAGE_COUNT = 61

// Dấu vết của BẢNG NGÔN NGỮ SHIKI ĐẦY ĐỦ: id ngôn ngữ CHỈ có khi cả bảng ~360
// grammar bị kéo vào, và cũng không phải từ vựng của dependency khác (mermaid,
// chart.js, katex...). Dự án cố ý KHÔNG khai bốn ngôn ngữ này trong
// `codeLanguages.ts`, nên thấy chúng trong `dist/` nghĩa là bản đồ loader đã bị
// viết thành `import('@shikijs/langs-precompiled/' + id)` (chuỗi động) và Vite
// đã gộp toàn bộ bảng vào một chunk.
const SHIKI_FULL_TABLE_MARKERS = ['apacheconf', 'wenyan', 'fortran-free-form', 'vyper']

/** Trang một code block; `props` cho phép bỏ hẳn `language` để lấy giá trị mặc định. */
function makeCodeBlockPage(props: Record<string, string> = { language: 'javascript' }): Page {
  const page = createPage('Trang code')
  page.blocks = [
    {
      id: 'code-block-1',
      type: 'codeBlock',
      props,
      content: [{ type: 'text', text: 'const a = 1', styles: {} }],
      children: [],
    } as unknown as Page['blocks'][number],
  ]
  return page
}

async function renderCodeBlockEditor(props?: Record<string, string>) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockReturnValue({
      matches: false,
      media: '(prefers-color-scheme: dark)',
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    } as unknown as MediaQueryList),
  )
  const { default: Editor } = await import('../components/Editor')
  const fragment = new Y.Doc().getXmlFragment('document-store')
  blocksIntoFragment(makeCodeBlockPage(props).blocks, fragment)
  const { container, unmount } = render(
    <Editor fragment={fragment} provider={null} userName="Tab test" userColor="#ff0000" />,
    { wrapper: ThemeProvider },
  )
  const codeBlock = await waitFor(() => {
    const found = container.querySelector('[data-content-type="codeBlock"]')
    expect(found, 'BlockNote phải render code block').toBeTruthy()
    return found as Element
  })
  return { codeBlock, unmount }
}

/**
 * Gõ ```` ```<nhãn> ```` rồi một dấu cách trong một editor THẬT dựng từ `schema`
 * của app, trả về `props.language` của code block thu được.
 *
 * Đi qua `handleTextInput` của ProseMirror — đúng cửa mà bàn phím người dùng đi
 * qua — nên input rule của `createCodeBlockSpec` chạy y như trong app thật.
 */
function typeCodeFence(label: string): unknown {
  const editor = BlockNoteEditor.create({ schema })
  const host = document.createElement('div')
  document.body.appendChild(host)
  editor.mount(host)

  try {
    const view = editor.prosemirrorView
    view.dispatch(view.state.tr.insertText('```' + label))
    const caret = view.state.selection.from
    // Tham số thứ 5 `deflt` là "transaction mặc định nếu không handler nào nhận"
    // — ProseMirror core luôn truyền, plugin inputRules bỏ qua, nhưng chữ ký
    // (prosemirror-view) bắt buộc phải có nên dựng đúng tr chèn dấu cách.
    const handled = view.someProp('handleTextInput', (handleTextInput) =>
      handleTextInput(view, caret, caret, ' ', () => view.state.tr.insertText(' ', caret, caret)),
    )

    expect(handled, `input rule phải xử lý "\`\`\`${label} "`).toBe(true)
    const [block] = editor.document
    expect(block.type, `\`\`\`${label} phải tạo codeBlock`).toBe('codeBlock')
    return (block.props as { language?: unknown }).language
  } finally {
    editor.unmount()
    host.remove()
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('code block: danh sách ngôn ngữ', () => {
  it('schema dùng đúng danh sách trong codeLanguages.ts, đủ số lượng đã chốt', () => {
    expect(codeBlockOptions.supportedLanguages).toBe(SUPPORTED_CODE_LANGUAGES)
    expect(Object.keys(SUPPORTED_CODE_LANGUAGES)).toHaveLength(EXPECTED_LANGUAGE_COUNT)
  })

  it('giữ nguyên 7 id ngôn ngữ đời đầu (tương thích ngược với dữ liệu đã lưu)', () => {
    // Ràng buộc DỮ LIỆU, không phải thẩm mỹ: đổi `bash` -> `shellscript` (như bản
    // mặc định của @blocknote/code-block) làm mọi code block bash đã lưu hiện
    // <select> trống mà không có migration nào chạy.
    for (const id of LEGACY_LANGUAGE_IDS) {
      expect(Object.keys(SUPPORTED_CODE_LANGUAGES), `${id} phải còn`).toContain(id)
    }
  })

  it('mỗi ngôn ngữ có tên hiển thị không rỗng và không trùng tên nhau', () => {
    const names = Object.entries(SUPPORTED_CODE_LANGUAGES).map(([id, lang]) => {
      expect(lang.name, `${id} phải có name`).toBeTruthy()
      return lang.name
    })
    // Hai mục cùng tên hiển thị thì trong dropdown là hai dòng y hệt nhau, không
    // cách nào phân biệt.
    expect(new Set(names).size).toBe(names.length)
  })

  it('thứ tự dropdown: "Plain Text" đầu tiên, phần còn lại theo tên hiển thị', () => {
    // Với ~60 mục, thứ tự KHÔNG phải chuyện thẩm mỹ: danh sách xáo trộn thì người
    // dùng phải đọc từ đầu tới cuối mỗi lần. Chốt luật sắp xếp thay vì chép cả
    // danh sách — thêm ngôn ngữ mới mà nhét sai chỗ sẽ đỏ.
    const entries = Object.entries(SUPPORTED_CODE_LANGUAGES)
    expect(entries[0][0]).toBe('text')

    const rest = entries.slice(1).map(([, lang]) => lang.name)
    const sorted = [...rest].sort((a, b) => a.localeCompare(b, 'en'))
    expect(rest).toEqual(sorted)
  })

  it('alias không đụng id nào, không trùng nhau, và không cướp nhãn mermaid/chart', () => {
    // WHY chốt các bất biến này thay vì chép cả bảng alias: alias RÁC không vô
    // hại — nó nuốt nhãn fence của ngôn ngữ khác (```go biến thành CSS) và có thể
    // cướp nhãn 'mermaid'/'chart' mà export/import markdown dựa vào. Với ~60 ngôn ngữ, ba bất
    // biến dưới đây bắt được nhiều lỗi hơn hẳn một bản chép tay.
    const ids = Object.keys(SUPPORTED_CODE_LANGUAGES)
    const aliases = Object.entries(SUPPORTED_CODE_LANGUAGES).flatMap(
      ([, lang]) => (lang as { aliases?: readonly string[] }).aliases ?? [],
    )

    for (const alias of aliases) {
      expect(ids, `alias "${alias}" trùng một id ngôn ngữ khác`).not.toContain(alias)
    }
    expect(new Set(aliases).size, 'có alias bị khai ở hai ngôn ngữ').toBe(aliases.length)
    expect(aliases).not.toContain('mermaid')
    expect(aliases).not.toContain('chart')
  })

  it('vẫn giữ đủ 5 alias đời đầu (js, ts, py, sh, shell)', () => {
    const aliasOf = (id: string) =>
      (SUPPORTED_CODE_LANGUAGES as Record<string, { aliases?: readonly string[] }>)[id].aliases ?? []

    expect(aliasOf('javascript')).toContain('js')
    expect(aliasOf('typescript')).toContain('ts')
    expect(aliasOf('python')).toContain('py')
    expect(aliasOf('bash')).toEqual(expect.arrayContaining(['sh', 'shell']))
  })

  it('bộ chọn ngôn ngữ trong editor THẬT liệt kê đúng danh sách đó', async () => {
    // Đây là assertion chứng minh CẤU HÌNH ĐÃ ĐƯỢC NỐI: nếu schema quay về
    // `defaultBlockSpecs.codeBlock` (createCodeBlockSpec() không options) thì bộ
    // chọn biến mất hoàn toàn — nó nằm sau cổng
    // `if (options.supportedLanguages)` trong `createCodeBlockSpec`, mà mặc định
    // `supportedLanguages` là `undefined` (falsy).
    //
    // Danh sách chỉ dựng khi MỞ popover (`codeBlockToolbar.ts`), nên phải
    // bấm thật — và popover nằm ở `document.body`, không nằm trong cây editor.
    const { codeBlock } = await renderCodeBlockEditor()
    const trigger = codeBlock.querySelector<HTMLButtonElement>('.code-lang-trigger')

    expect(trigger, 'code block phải render nút chọn ngôn ngữ').not.toBeNull()
    trigger!.click()

    const options = [...document.body.querySelectorAll<HTMLElement>('.code-lang-option')]
    expect(options.map((option) => option.dataset.language)).toEqual(
      Object.keys(SUPPORTED_CODE_LANGUAGES),
    )
  })

  it('language mặc định của codeBlock nằm trong danh sách', () => {
    // `getLanguageId` chỉ dò trong supportedLanguages; defaultLanguage trỏ ra
    // ngoài danh sách sẽ tạo <select> có giá trị không khớp option nào.
    const defaultLanguage = codeBlockOptions.defaultLanguage ?? 'text'
    expect(Object.keys(SUPPORTED_CODE_LANGUAGES)).toContain(defaultLanguage)
  })

  it('gõ ```<nhãn> + space trong editor THẬT: alias giải về id chuẩn, nhãn lạ giữ nguyên', () => {
    // WHY end-to-end chứ không assert trên hằng số `codeBlockOptions`: alias
    // KHÔNG hiện diện trong DOM (<option> chỉ có id + name), nên test hằng số +
    // test DOM cộng lại VẪN không chốt được rằng spec THẬT SỰ ĐƯỢC DỰNG có mang
    // alias. Đã đo: giữ nguyên hằng số nhưng tước `aliases` ngay tại call-site
    // `createCodeBlockSpec(...)` thì toàn bộ suite vẫn xanh, trong khi gõ ```js
    // âm thầm cho ra `language: 'js'`. Test này đi qua đúng đường chạy người dùng
    // (inputRules của spec đã dựng trong `schema`) nên bịt được kẽ hở đó.
    //
    // Bao trọn cả 3 nhánh của `getLanguageId(options, name) ?? name`:
    // alias -> id, id chuẩn -> chính nó, nhãn lạ -> giữ nguyên văn. Nhánh thứ ba
    // là chốt chặn cho lối tắt "gán alias bừa cho đủ".
    const cases: Array<[label: string, expectedLanguage: string]> = [
      ['js', 'javascript'],
      ['ts', 'typescript'],
      ['py', 'python'],
      ['sh', 'bash'],
      ['shell', 'bash'],
      ['ps1', 'powershell'],
      ...LEGACY_LANGUAGE_IDS.map((id) => [id, id] as [string, string]),
      ['rust', 'rust'],
      ['powershell', 'powershell'],
      // Nhãn không thuộc danh sách nào — vẫn phải giữ nguyên văn (nhánh thứ ba
      // của `getLanguageId(options, name) ?? name`).
      ['zzzznotalang', 'zzzznotalang'],
      // 'mermaid'/'chart' là NHÃN FENCE CUSTOM của markdown export/import: chúng phải rơi vào
      // nhánh "giữ nguyên văn" thì `markdownImport.ts` mới nhận ra và đổi được
      // thành custom block. Gán nhầm một trong hai làm alias của ngôn ngữ nào đó
      // sẽ phá im lặng round-trip markdown, nên khoá cả hai.
      ['mermaid', 'mermaid'],
      ['chart', 'chart'],
      // 'text' là giá trị mặc định của `propSchema.language`. Từ khi danh sách
      // có mục "Plain Text", nó giải về chính nó qua bảng tra thay vì rơi vào
      // nhánh giữ-nguyên-văn — kết quả giống nhau, nhưng lý do đã khác.
      ['text', 'text'],
    ]

    for (const [label, expectedLanguage] of cases) {
      expect(typeCodeFence(label), `gõ \`\`\`${label} + space`).toBe(expectedLanguage)
    }
  })

  it('code block chưa chọn ngôn ngữ hiển thị "Plain Text" thay vì dropdown trống', async () => {
    // Danh sách CỐ Ý có mục "text" ("Plain Text"): `propSchema.language` mặc định
    // là 'text', thiếu mục này thì không khớp <option> nào và dropdown hiện TRỐNG.
    //
    // Vẫn KHÔNG đặt `defaultLanguage`: nó là nguồn của `propSchema.language.default`,
    // đổi sẽ lan sang storage/migration.
    const cases: Array<Record<string, string>> = [{}, { language: 'text' }]
    for (const props of cases) {
      const { codeBlock, unmount } = await renderCodeBlockEditor(props)
      const trigger = codeBlock.querySelector('.code-lang-trigger')

      expect(trigger, 'nút chọn ngôn ngữ vẫn phải render').not.toBeNull()
      expect(trigger!.textContent).toContain('Plain Text')
      unmount()
    }
  })

  it('language là ALIAS (vd "js") hiện NGUYÊN VĂN thay vì bỏ trống', async () => {
    // 'js' là thứ import markdown sinh ra từ fence ```js: nó đọc thẳng
    // nhãn fence, KHÔNG đi qua `getLanguageId`, nên `props.language` là alias chứ
    // không phải id. `<select>` gốc gán `select.value = props.language`; alias
    // không khớp <option> nào nên DOM trả value rỗng, selectedIndex -1 và người
    // dùng thấy một ô TRỐNG — không biết khối code đang ở ngôn ngữ nào.
    //
    // Bộ chọn mới hiện nguyên văn id lạ. Trạng thái dữ liệu không đổi (vẫn là
    // alias chưa chuẩn hoá), chỉ khác là nó nói ra thay vì im lặng.
    const { codeBlock } = await renderCodeBlockEditor({ language: 'js' })
    const trigger = codeBlock.querySelector('.code-lang-trigger')

    expect(trigger!.textContent).toContain('js')
  })

  it('language là id hợp lệ thì bộ chọn hiện đúng tên ngôn ngữ đó', async () => {
    // Mặt còn lại của ca trên — nếu thiếu, một implementation LUÔN hiện id thô
    // cũng qua được ca trên.
    const { codeBlock } = await renderCodeBlockEditor({ language: 'python' })
    const trigger = codeBlock.querySelector('.code-lang-trigger')

    expect(trigger!.textContent).toContain('Python')
  })
})

describe('code block: grammar Shiki phải nằm ngoài entry và tách chunk', () => {
  // ĐỌC TRƯỚC KHI SỬA — Ý ĐỊNH GỐC VẪN NGUYÊN, CÁCH BẢO VỆ THÌ ĐỔI.
  //
  // Bảo vệ bundle bằng cách CẤM khai `shiki`/`@shikijs/langs*`/
  // `@blocknote/code-block` trong package.json và package-lock.json. Cách đó chỉ
  // đúng chừng nào dự án không tô màu cú pháp; vì có tô màu cú pháp nên
  // không có test cấm-dependency (CÓ CHỦ ĐÍCH).
  //
  // Nỗi lo thật sự chưa bao giờ là "có package tên shiki", mà là "cả bảng ~360
  // grammar rơi vào bundle mà người không mở code block nào cũng phải tải". Ba
  // test dưới đây chốt đúng nỗi lo đó, và chốt trên `dist/` THẬT:
  //   1. entry không chứa runtime lẫn grammar của Shiki;
  //   2. grammar có thật trong dist nhưng nằm ở CHUNK RIÊNG (lazy per-language);
  //   3. không có dấu vết của bảng ngôn ngữ đầy đủ.
  // Bộ này bắt được cả kiểu hồi quy mà một so sánh tên đơn thuần mù hoàn toàn —
  // import tĩnh Shiki vào `schema.ts` (package vẫn "hợp lệ", entry vẫn phình).

  it('entry bundle không chứa runtime hay grammar của Shiki', () => {
    // Đây là assertion CHÍNH. `schema.ts` nằm trên đường import của editor, nên
    // chỉ cần đổi `createHighlighter: async () => import(...)` thành import tĩnh
    // là toàn bộ engine + theme rơi vào entry — không lỗi, không cảnh báo, chỉ
    // là mọi người dùng tải thêm vài chục KB.
    const entry = distEntryBundleName()
    if (entry === null) throw new Error('Không đọc được entry script từ dist/index.html')
    const code = distBundles.find((bundle) => bundle.name === entry)!.code

    for (const marker of [
      'createBundledHighlighter', // @shikijs/core
      'JavaScriptScanner', // @shikijs/engine-javascript
      // Bản thân định danh `scopeName` KHÔNG còn đủ đặc trưng để dùng trần —
      // từ Lớp 3 (Radix), `@radix-ui/react-context` cũng có thuộc tính riêng
      // tên `scopeName` (cơ chế scope-propagation của nó, không liên quan
      // TextMate) và LUÔN nằm trong entry (Dialog/Popover/Tooltip không lazy),
      // gây false positive. `scopeName:"source.` (bản sửa lần đầu) SAI: không
      // phải mọi grammar Shiki đều có scopeName dạng "source.xxx" — 51/259
      // grammar trong @shikijs/langs-precompiled không bắt đầu bằng "source."
      // (vd HTML là "text.html.basic", Markdown là "text.html.markdown", CSV,
      // git-commit…), nên marker đó bỏ lọt nếu một trong số này rò vào entry.
      // Khoá đúng theo cách Shiki thật sự phát ra field này sau minify —
      // `scopeName:"` (dấu " NGAY SAU dấu :) — bắt MỌI grammar (luôn là string
      // literal `scopeName:"..."`), trong khi Radix gán qua property access
      // (`scopeName:s.scopeName`, `s.scopeName=e`) nên không có dấu `"` ngay
      // sau `:`, không còn va với marker này.
      'scopeName:"', // bất kỳ grammar TextMate nào (mọi ngôn ngữ)
      'source.powershell', // grammar cụ thể
    ]) {
      expect(code.includes(marker), `entry ${entry} chứa "${marker}" — Shiki đã lọt vào entry`).toBe(
        false,
      )
    }
  })

  it('grammar CÓ trong dist nhưng mỗi ngôn ngữ một chunk riêng', () => {
    // Mặt đối của test trên: nếu chỉ chốt "entry sạch" thì một bản build làm hỏng
    // hẳn tính năng (không grammar nào được đóng gói) cũng xanh.
    //
    // Số chunk phải xấp xỉ số ngôn ngữ. Gộp tất cả vào một chunk là dấu hiệu bản
    // đồ loader đã bị viết thành chuỗi động — lúc đó mở một code block Python sẽ
    // kéo về grammar của cả 60 ngôn ngữ.
    const grammarChunks = distBundles.filter((bundle) => bundle.code.includes('scopeName'))
    const languageCount = Object.keys(SUPPORTED_CODE_LANGUAGES).length - 1 // trừ 'text'

    expect(
      grammarChunks.length,
      `chỉ có ${grammarChunks.length} chunk chứa grammar cho ${languageCount} ngôn ngữ — nghi grammar bị gộp chung`,
    ).toBeGreaterThanOrEqual(languageCount)
    expect(
      distBundles.some((bundle) => bundle.code.includes('source.powershell')),
      'không tìm thấy grammar PowerShell trong dist — tính năng tô màu không được đóng gói',
    ).toBe(true)
  })

  // Hai test dưới đây chạy VÔ ĐIỀU KIỆN — không `skipIf`, không vòng lặp rỗng.
  // Nếu chúng đứng sau `it.skipIf(distBundles.length === 0)` thì khi `dist/`
  // chưa tồn tại bài test then chốt bị bỏ hẳn, tức "xác nhận qua
  // build size" không hề diễn ra. `test.globalSetup` (vite.config.ts) tự lo
  // artifact TRƯỚC khi file test này (hay bất kỳ file nào khác) bắt đầu chạy,
  // nên trạng thái "không có dist" không phải là lý do để không chạy.
  let distBundles: Array<{ name: string; code: string; bytes: number }> = []

  // Vẫn gọi `ensureFreshDistBuild()` ở đây làm lớp phòng thủ thứ hai — KHÔNG
  // phải để build (globalSetup đã làm việc đó), mà để nếu vì lý do gì đó
  // dist/ bị thiếu/cũ tại thời điểm file NÀY chạy (vd ai đó vô tình xoá dist/
  // giữa lúc globalSetup xong và test bắt đầu) thì vẫn ĐỎ đúng nghĩa thay vì
  // đọc một dist rỗng/cũ trong im lặng. Trong đường đi bình thường, dist/ đã
  // tươi từ globalSetup nên lệnh gọi này chỉ là vài phép so mtime — không
  // spawn `npx vite build` — nên KHÔNG tái tạo lại vấn đề cạnh tranh CPU.
  // Timeout rộng để phòng đúng cái nhánh hiếm gặp đó: `npx vite build` sạch
  // tốn ~15s + overhead npx; 300s cho máy CI chậm.
  //
  // ĐỪNG NHÂN RỘNG pattern này sang file test khác: nó an toàn CHỈ VÌ đúng một
  // file gọi. Nếu hai file test ở hai worker cùng thấy dist/ stale, cả hai sẽ
  // spawn `vite build` song song — mà vite `emptyOutDir` xoá sạch outDir trước
  // khi ghi, nên worker này sẽ đọc dist đang bị worker kia xoá dở.
  //
  // HẠN CHẾ ĐÃ BIẾT, ĐƯỢC CHẤP NHẬN — không có khoá liên-tiến-trình quanh
  // `vite build`. `globalSetup` đã đóng cửa "hai worker trong CÙNG một lần chạy
  // vitest" (nó chạy một lần, trước khi worker nào được spawn), nhưng nó KHÔNG
  // và không thể đóng cửa rủi ro THẬT còn lại: HAI TIẾN TRÌNH `vitest` ĐỘC LẬP
  // chạy song song trên cùng repo (vd hai subagent cùng gọi `npx vitest run`,
  // hoặc gate chạy chồng lên một lần chạy thủ công). Mỗi tiến trình có
  // globalSetup riêng, cả hai cùng thấy dist/ stale, cả hai cùng spawn
  // `vite build` với `emptyOutDir` — tiến trình này xoá sạch `dist/` ngay dưới
  // chân tiến trình kia.
  // Hệ quả quan sát được: `readFileSync` ném ENOENT giữa chừng, hoặc suite đỏ ở
  // assertion sàn 3 MB với thông điệp "dist CỤT" TRỎ SAI NGUYÊN NHÂN (thủ phạm
  // là tranh chấp tiến trình, không phải bundle phình/teo).
  // WHY vẫn chấp nhận: mọi nhánh hỏng đều FAIL ỒN ÀO chứ không cho XANH GIẢ —
  // `beforeAll` assert `distBundles.length > 0`, `isDistComplete()` đòi entry
  // của `dist/index.html` phải có mặt, và sàn 3 MB bắt mọi dist cụt. Tức không
  // có nguy cơ kết luận sai về kích thước bundle, chỉ có nguy cơ mất thời gian chẩn đoán.
  // NẾU tương lai gặp thật (đỏ lặp lại kèm ENOENT/`dist CỤT` khi chạy song
  // song): sửa bằng khoá thô trong `ensureFreshDistBuild` — `mkdirSync(lockDir)`
  // ném EEXIST một cách ATOMIC trên cả NTFS lẫn POSIX, nên tiến trình thua cuộc
  // chỉ cần chờ-rồi-đọc thay vì build lại. Chưa làm vì YAGNI: chưa quan sát được
  // ca hỏng thật, và ~20 dòng khoá chưa có test là rủi ro mới lớn hơn.
  beforeAll(() => {
    ensureFreshDistBuild()
    distBundles = readDistBundles()
    expect(distBundles.length, 'phải có ít nhất một dist/assets/*.js để kiểm chứng').toBeGreaterThan(
      0,
    )
  }, 300_000)

  it('artifact dist/ đầy đủ: entry khai trong dist/index.html có mặt thật', () => {
    // Chốt tính TOÀN VẸN tách khỏi 2 test nội dung bên dưới, để khi dist cụt thì
    // thông điệp đỏ chỉ thẳng vào nguyên nhân thay vì báo "kích thước sai".
    const entry = distEntryBundleName()
    expect(entry, 'dist/index.html phải khai <script type="module" src="/assets/*.js">').not.toBeNull()
    expect(
      distBundles.map((bundle) => bundle.name),
      `entry ${entry} khai trong dist/index.html nhưng không có trong dist/assets`,
    ).toContain(entry)
  })

  it('bundle dist/assets/*.js không chứa dấu vết bảng ngôn ngữ Shiki mặc định', () => {
    for (const { name, code } of distBundles) {
      for (const marker of SHIKI_FULL_TABLE_MARKERS) {
        expect(code.includes(marker), `${name} chứa "${marker}" — dấu vết grammar Shiki`).toBe(false)
      }
    }
  })

  it('tổng kích thước dist/assets/*.js nằm trong DẢI đã biết (sàn/trần)', () => {
    const sorted = [...distBundles].sort((a, b) => b.bytes - a.bytes)
    const totalBytes = sorted.reduce((sum, bundle) => sum + bundle.bytes, 0)

    // WHY console.log có chủ đích: kích thước bundle cần được ghi log, và đây là
    // chỗ DUY NHẤT số đo được sinh ra từ artifact thật ngay tại thời điểm assert.
    //
    // NHƯNG ĐỪNG TIN rằng chạy gate là sẽ thấy nó. ĐÃ ĐO trên vitest 4.1.10:
    // reporter MẶC ĐỊNH NUỐT stdout của test XANH — chạy `npx vitest run` (dù
    // đầy đủ hay chỉ riêng file này) không in dòng `[kích thước bundle]` nào cả. Dòng log
    // chỉ hiện khi test ĐỎ, hoặc khi bật reporter chi tiết:
    //
    //   npx vitest run src/blocknote/codeBlockLanguages.test.tsx --reporter=verbose
    //
    // Khi số đo đổi (bump dependency, đổi cấu hình build), chạy lệnh verbose ở
    // trên để đọc số mới rồi cập nhật các ngưỡng bên dưới cho khớp.
    console.log(
      `[kích thước bundle] dist/assets/*.js: ${sorted.length} file, tổng ${totalBytes.toLocaleString('vi-VN')} B\n` +
        sorted
          .slice(0, 3)
          .map((b, i) => `  #${i + 1} ${b.name} — ${b.bytes.toLocaleString('vi-VN')} B`)
          .join('\n'),
    )

    // Lập luận chọn trần (số đo thật tại thời điểm viết: 82 file, tổng
    // 8.958.899 B; PDF export cộng ~3,7 MB CÓ CHỦ ĐÍCH: chunk react-pdf + 5 font nhúng
    // base64 của @blocknote/xl-pdf-exporter (Inter x4 + GeistMono), tất cả
    // lazy sau nút "⬇ PDF", entry không đổi — bundleEntrySize.test.ts vẫn canh
    // riêng trần entry, test này chỉ canh TỔNG):
    // - Trần tổng 11.000.000 B = +23% headroom so với 8,96 MB hiện tại. Đủ rộng
    //   để một lần bump dependency hay đổi minify không làm đỏ oan, nhưng vẫn
    //   chặn được hồi quy grammar: bảng ngôn ngữ Shiki mặc định là hàng trăm
    //   grammar TextMate, tổng cộng nhiều MB — vượt xa 2 MB headroom này.
    // - Trần chunk lớn nhất 2.400.000 B = +24% so với index-*.js khi chưa có PDF export,
    //   VẪN GIỮ NGUYÊN: chunk react-pdf và các chunk font đều nằm dưới trần
    //   này. Cần riêng vì grammar thường bị gộp vào ĐÚNG MỘT chunk; nếu chỉ
    //   canh tổng thì một chunk phình 1 MB có thể bị các dao động khác che lấp.
    // - SÀN tổng 5.000.000 B (~56% của số đo hiện tại). WHY cần sàn: trần một
    //   mình chỉ trả lời "không phình", nó coi một `dist/` CỤT là đạt — đã tái
    //   hiện được xanh giả với dist còn 959 B. Sàn biến assertion thành "kích
    //   thước phải nằm trong DẢI đã biết", nhạy với hồi quy cả hai chiều. Đặt ở
    //   56% chứ không sát 8,96 MB để một lần code-split/tối ưu hợp lệ không làm
    //   đỏ oan, nhưng mọi kiểu cụt artifact (mất chunk react-pdf ~2 MB + font
    //   ~1,7 MB là đã thủng sàn) đều bị bắt.
    // - Bộ ba sàn/trần này là chốt chặn THÔ; test marker chuỗi ở trên mới là chốt
    //   CHÍNH XÁC. Chúng bổ sung cho nhau: marker bắt đúng thủ phạm, kích thước
    //   bắt cả những cách kéo grammar mà marker chưa biết tên.
    // CẬP NHẬT khi bật tô màu cú pháp (số đo thật: 146 file, tổng 13.376.400 B —
    // dải cũ 5M–11M dựng trên 8.958.899 B thời có PDF export). Khoản +4,4 MB là
    // 61 chunk grammar Shiki, CÓ CHỦ ĐÍCH và đều lazy: mở một trang có code block
    // PowerShell chỉ tải grammar PowerShell (~7 KB gzip), không tải 60 cái còn
    // lại. Entry vẫn do `bundleEntrySize.test.ts` canh riêng và KHÔNG đổi về bản
    // chất (chỉ +~5,7 KB gzip do bảng preload dài thêm 64 tên chunk).
    // - Trần tổng 16.000.000 B = +20% headroom so với 13,38 MB hiện tại. Bảng
    //   ngôn ngữ ĐẦY ĐỦ của Shiki là ~360 grammar (gấp 6 lần số đang có, hàng
    //   chục MB) nên vẫn vượt xa headroom này — hồi quy đó vẫn bị bắt.
    // - SÀN tổng 9.000.000 B (~67% số đo hiện tại): mất hẳn cụm grammar (-4,4 MB)
    //   hay mất chunk react-pdf là thủng sàn ngay.
    expect(totalBytes, `tổng ${totalBytes} B vượt trần — nghi có bảng grammar lọt vào`).toBeLessThan(
      16_000_000,
    )
    expect(
      totalBytes,
      `tổng ${totalBytes} B thủng sàn — dist/ nhiều khả năng CỤT, mọi assertion nội dung bên trên đang chạy rỗng ruột`,
    ).toBeGreaterThan(9_000_000)
    expect(
      sorted[0].bytes,
      `chunk lớn nhất ${sorted[0].name} = ${sorted[0].bytes} B vượt trần`,
    ).toBeLessThan(2_400_000)

    // Sanity: mọi file phải có nội dung thật. Một dist toàn file 0 byte cũng
    // "dưới trần" — không được tính là đạt.
    for (const bundle of sorted) {
      expect(bundle.bytes, `${bundle.name} rỗng`).toBeGreaterThan(0)
    }
  })
})
