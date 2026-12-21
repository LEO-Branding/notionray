import { inflateSync } from 'node:zlib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  codeBlockElement,
  codeFenceElement,
  exportBlocksToPdfBlob,
  monoCodeStyle,
  pageLinkTitle,
  resolvePdfAssetUrl,
} from './pdfExport'
import { MONO_FONT_FAMILY } from './pdfFonts'
import { clearPageLinkContext, setPageLinkContext } from './pageLinkBridge'
import { EMPTY_QUESTION, serializeQuestion } from './blocks/form/formModel'
import { ghiPrompt } from './blocks/prompt/promptModel'
import { ghiLuoi } from './blocks/prompt/luoiModel'
import type { Block } from './schema'

function khoi(partial: Record<string, unknown>): Block {
  return {
    id: crypto.randomUUID(),
    props: {},
    content: undefined,
    children: [],
    ...partial,
  } as unknown as Block
}

const van = (text: string) => [{ type: 'text', text, styles: {} }]

afterEach(() => clearPageLinkContext())

/** Lề dưới của trang PDF do exporter đặt (`styles.page.paddingBottom`), tính bằng point. */
const LE_DUOI_PDF = 65

/** jsdom không có Blob.arrayBuffer() — đọc bytes qua FileReader như phần còn lại của file. */
function docBytes(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })
}

/**
 * Toạ độ y (point, gốc ở đáy trang) của từng khối text trong PDF, gom theo trang.
 *
 * Phải tự đọc file thay vì tin vào cây React: lỗi chồng chữ sinh ra ở bước phân
 * trang của react-pdf, tức là SAU khi mapping đã trả về element đúng — chỉ file
 * người dùng nhận được mới cho thấy nó.
 *
 * Cách đo: giải nén content stream (FlateDecode), rồi mô phỏng ngăn xếp ma trận
 * đồ hoạ (`q`/`Q`/`cm`) cộng với ma trận text (`Tm`) để quy vị trí mỗi khối
 * `BT…ET` về toạ độ tuyệt đối của trang. Không đọc nội dung chữ: font được nhúng
 * dạng subset nên mã glyph không phải Unicode, mà bài toán ở đây thuần là vị trí.
 */
function viTriTextTheoTrang(bytes: Uint8Array): number[][] {
  const buf = Buffer.from(bytes)
  const trang: number[][] = []
  const nhan = (a: number[], b: number[]) => [
    a[0] * b[0] + a[1] * b[2],
    a[0] * b[1] + a[1] * b[3],
    a[2] * b[0] + a[3] * b[2],
    a[2] * b[1] + a[3] * b[3],
    a[4] * b[0] + a[5] * b[2] + b[4],
    a[4] * b[1] + a[5] * b[3] + b[5],
  ]
  // Số | tên (/Foo) | chuỗi hex (<…>) | ngoặc mảng | toán tử.
  const TOKEN = /(-?[\d.]+(?:e-?\d+)?)|(\/[^\s/[\]<>()]+)|(<[0-9a-f]*>)|(\[|\])|([A-Za-z'"*]+)/g

  for (let i = 0; ; ) {
    const dau = buf.indexOf('stream', i)
    if (dau === -1) break
    i = dau + 'stream'.length
    if (buf.subarray(dau - 3, dau).toString('latin1') === 'end') continue
    const cuoi = buf.indexOf('endstream', dau)
    if (cuoi === -1) break
    let s = dau + 'stream'.length
    while (buf[s] === 0x0d || buf[s] === 0x0a) s++
    let noiDung: string
    try {
      noiDung = inflateSync(buf.subarray(s, cuoi)).toString('latin1')
    } catch {
      continue // stream không nén (font, cmap…) — không phải nội dung trang
    }
    if (!noiDung.includes(' Tf')) continue

    let ctm = [1, 0, 0, 1, 0, 0]
    let textMatrix = ctm
    const stack: number[][] = []
    const so: number[] = []
    const ys: number[] = []
    for (const m of noiDung.matchAll(TOKEN)) {
      if (m[1] !== undefined) {
        so.push(Number(m[1]))
        continue
      }
      if (m[2] !== undefined || m[3] !== undefined || m[4] !== undefined) continue
      switch (m[5]) {
        case 'q':
          stack.push(ctm)
          break
        case 'Q':
          ctm = stack.pop() ?? ctm
          break
        case 'cm':
          ctm = nhan(so.slice(-6), ctm)
          break
        case 'BT':
          textMatrix = [1, 0, 0, 1, 0, 0]
          break
        case 'Tm':
          textMatrix = so.slice(-6)
          break
        case 'ET':
          ys.push(nhan(textMatrix, ctm)[5])
          break
      }
      so.length = 0
    }
    if (ys.length > 0) trang.push(ys)
  }
  return trang
}

interface DoiTuongPdf {
  dict: string
  streamBytes: Buffer | null
}

/** Giải nén stream FlateDecode của một object PDF; trả '' nếu object không có stream. */
function giaiNenStream(o: DoiTuongPdf): string {
  if (o.streamBytes === null) return ''
  try {
    return inflateSync(o.streamBytes).toString('latin1')
  } catch {
    return o.streamBytes.toString('latin1') // stream không nén (hiếm, nhưng không phải lỗi)
  }
}

/**
 * Quét toàn bộ object `N 0 obj … endobj` của file PDF thành map số-object →
 * {dict, streamBytes}. Neo mẫu vào xuống dòng ngay trước "N 0 obj": pdfkit LUÔN
 * ghi mỗi object bắt đầu một dòng riêng (`_write` tự thêm `\n`), nên neo này
 * loại được phần lớn trùng khớp giả từ byte nhị phân của stream trước đó.
 */
function quetDoiTuongPdf(buf: Buffer): Map<number, DoiTuongPdf> {
  const latin1 = buf.toString('latin1')
  const objs = new Map<number, DoiTuongPdf>()
  const OBJ_RE = /(?:^|\n)(\d+) \d+ obj\n/g
  for (let m = OBJ_RE.exec(latin1); m !== null; m = OBJ_RE.exec(latin1)) {
    const objNum = Number(m[1])
    const bodyStart = OBJ_RE.lastIndex
    const endObjIdx = latin1.indexOf('endobj', bodyStart)
    if (endObjIdx === -1) continue
    const body = latin1.slice(bodyStart, endObjIdx)
    const streamIdx = body.indexOf('stream')
    if (streamIdx === -1) {
      objs.set(objNum, { dict: body, streamBytes: null })
      continue
    }
    let s = bodyStart + streamIdx + 'stream'.length
    while (buf[s] === 0x0d || buf[s] === 0x0a) s++
    const endstreamRel = body.indexOf('endstream', streamIdx)
    objs.set(objNum, {
      dict: body.slice(0, streamIdx),
      streamBytes: buf.subarray(s, bodyStart + endstreamRel),
    })
  }
  return objs
}

/** CMap `/ToUnicode` (khối `beginbfchar…endbfchar`) → map mã glyph (hex 4 ký tự) → chuỗi Unicode. */
function docCmapToUnicode(cmapText: string): Map<string, string> {
  const map = new Map<string, string>()
  const BFCHAR = /beginbfchar([\s\S]*?)endbfchar/g
  for (let b = BFCHAR.exec(cmapText); b !== null; b = BFCHAR.exec(cmapText)) {
    const ENTRY = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g
    for (let e = ENTRY.exec(b[1]); e !== null; e = ENTRY.exec(b[1])) {
      const gidHex = e[1].toLowerCase().padStart(4, '0')
      const donVi = (e[2].match(/.{1,4}/g) ?? []).map((h) => String.fromCharCode(parseInt(h, 16)))
      map.set(gidHex, donVi.join(''))
    }
  }
  return map
}

/**
 * Trích toàn bộ chữ hiển thị được từ một Blob PDF do `exportBlocksToPdfBlob`
 * sinh ra — nghĩa là đi qua ĐÚNG đường xuất PDF thật, không kiểm hàm mapping
 * tách rời.
 *
 * Vì sao không đọc thẳng chuỗi hex trong content stream: font nhúng dạng
 * subset (CIDFontType2/Identity-H) nên mã glyph trong `Tj`/`TJ` KHÔNG phải mã
 * Unicode — phải tra qua CMap `/ToUnicode` mà chính pdfkit ghi kèm mỗi font
 * (để trình đọc PDF tìm-kiếm/copy-paste được). Các bước:
 *  1. Quét mọi object, giải nén stream nếu có (`quetDoiTuongPdf`).
 *  2. Với mỗi object là font (có `/ToUnicode N 0 R`), dựng map glyph→Unicode
 *     từ CMap của chính nó — MỖI font một map riêng, vì gid do subset đánh số
 *     lại từ đầu cho từng font nên cùng một mã hex có thể ra hai ký tự khác
 *     nhau ở hai font khác nhau.
 *  3. Với mỗi trang (`/Type /Page`), theo `/Resources` (luôn là indirect ref —
 *     xem `PDFPage` trong pdfkit) rồi `/Font` để dựng map tên tài nguyên
 *     (`/F1`) → số object font.
 *  4. Đọc content stream của trang, theo dõi lệnh `Tf` để biết font đang hoạt
 *     động, dịch từng chuỗi hex trong `Tj`/`TJ` bằng CMap của đúng font đó;
 *     gộp các khối `BT…ET` bằng dấu xuống dòng.
 */
async function pdfTextOf(blocks: unknown[]): Promise<string> {
  const blob = await exportBlocksToPdfBlob(blocks as Block[])
  const buf = Buffer.from(await docBytes(blob))
  const objs = quetDoiTuongPdf(buf)

  const fontUnicodeMaps = new Map<number, Map<string, string>>()
  for (const [objNum, o] of objs) {
    const ref = /\/ToUnicode\s+(\d+)\s+\d+\s+R/.exec(o.dict)
    if (ref === null) continue
    const cmapObj = objs.get(Number(ref[1]))
    if (cmapObj === undefined) continue
    fontUnicodeMaps.set(objNum, docCmapToUnicode(giaiNenStream(cmapObj)))
  }

  // Nhân hai ma trận đồ hoạ 2D dạng [a b c d e f] — giống hệt `viTriTextTheoTrang`,
  // cần lại ở đây để suy ra toạ độ y thật của mỗi khối `BT…ET` (xem lý do bên dưới).
  const nhan = (a: number[], b: number[]) => [
    a[0] * b[0] + a[1] * b[2],
    a[0] * b[1] + a[1] * b[3],
    a[2] * b[0] + a[3] * b[2],
    a[2] * b[1] + a[3] * b[3],
    a[4] * b[0] + a[5] * b[2] + b[4],
    a[4] * b[1] + a[5] * b[3] + b[5],
  ]

  // Một chuỗi con mỗi TRANG — `yTruoc` phải reset đầu mỗi trang: toạ độ y có
  // gốc riêng cho từng trang, nên hai khối `BT…ET` ở CÙNG y nhưng KHÁC trang
  // không hề "cùng dòng" (`yTruoc` phải khai
  // trong vòng lặp trang, nếu không dòng cuối trang N nối liền dòng đầu trang N+1
  // không có `\n` ngăn cách khi hai toạ độ tình cờ trùng nhau).
  const trangText: string[] = []

  for (const [, page] of objs) {
    if (!/\/Type\s*\/Page(?!s)/.test(page.dict)) continue

    const resRef = /\/Resources\s+(\d+)\s+\d+\s+R/.exec(page.dict)
    const resObj = resRef === null ? undefined : objs.get(Number(resRef[1]))
    const fontDict = resObj === undefined ? null : /\/Font\s*<<([\s\S]*?)>>/.exec(resObj.dict)
    const tenToFontObj = new Map<string, number>()
    if (fontDict !== null) {
      const FONT_ENTRY = /\/([A-Za-z0-9]+)\s+(\d+)\s+\d+\s+R/g
      for (let f = FONT_ENTRY.exec(fontDict[1]); f !== null; f = FONT_ENTRY.exec(fontDict[1])) {
        tenToFontObj.set(f[1], Number(f[2]))
      }
    }

    const contentRef = /\/Contents\s+(\d+)\s+\d+\s+R/.exec(page.dict)
    const contentObj = contentRef === null ? undefined : objs.get(Number(contentRef[1]))
    if (contentObj === undefined) continue
    const stream = giaiNenStream(contentObj)
    if (!stream.includes(' Tf')) continue

    let ctm = [1, 0, 0, 1, 0, 0]
    let textMatrix = ctm
    const stack: number[][] = []
    const so: number[] = []
    let fontHienTai: number | undefined
    let tenGanNhat: string | undefined
    let dong: string[] = []
    let out = ''
    let yTruoc: number | null = null

    // Bốn nhánh: số (tích luỹ cho `cm`/`Tm`), tên tài nguyên (`/F1`), chuỗi hex
    // (glyph — dịch NGAY qua CMap của font đang hoạt động), và toán tử.
    const TOKEN = /(-?[\d.]+(?:e-?\d+)?)|(\/[^\s/[\]<>()]+)|(<[0-9a-fA-F]*>)|([A-Za-z'"*]+)/g
    for (let t = TOKEN.exec(stream); t !== null; t = TOKEN.exec(stream)) {
      if (t[1] !== undefined) {
        so.push(Number(t[1]))
        continue
      }
      if (t[2] !== undefined) {
        tenGanNhat = t[2].slice(1)
        continue
      }
      if (t[3] !== undefined) {
        const map = fontHienTai === undefined ? undefined : fontUnicodeMaps.get(fontHienTai)
        if (map !== undefined) {
          const hex = t[3].slice(1, -1)
          for (let i = 0; i + 4 <= hex.length; i += 4) {
            const key = hex.slice(i, i + 4).toLowerCase()
            dong.push(map.get(key) ?? '')
          }
        }
        continue
      }
      switch (t[4]) {
        case 'q':
          stack.push(ctm)
          break
        case 'Q':
          ctm = stack.pop() ?? ctm
          break
        case 'cm':
          ctm = nhan(so.slice(-6), ctm)
          break
        case 'BT':
          textMatrix = [1, 0, 0, 1, 0, 0]
          dong = []
          break
        case 'Tm':
          textMatrix = so.slice(-6)
          break
        case 'Tf':
          fontHienTai = tenGanNhat === undefined ? undefined : tenToFontObj.get(tenGanNhat)
          break
        case 'ET': {
          if (dong.length > 0) {
            // Cùng một dòng hiển thị có thể được vẽ bằng NHIỀU khối `BT…ET`
            // riêng (ví dụ react-pdf tách "[" khỏi phần chữ theo ranh giới
            // script/punctuation) — nối liền nếu cùng toạ độ y (cùng dòng),
            // chỉ xuống dòng thật khi y đổi.
            const y = nhan(textMatrix, ctm)[5]
            if (yTruoc !== null && Math.abs(y - yTruoc) > 0.5) out += '\n'
            out += dong.join('')
            yTruoc = y
          }
          break
        }
      }
      so.length = 0
    }
    if (out !== '') trangText.push(out)
  }
  return trangText.join('\n')
}

describe('pageLinkTitle', () => {
  it('đọc title qua pageLinkBridge; trang không còn → "Trang đã xoá"; title rỗng → "Trang không tên"', () => {
    setPageLinkContext({
      getPages: () => [
        { id: 'p1', title: 'Kế hoạch quý' },
        { id: 'p2', title: '' },
      ],
      subscribe: () => () => {},
      navigate: () => {},
    })
    expect(pageLinkTitle('p1')).toBe('Kế hoạch quý')
    expect(pageLinkTitle('p2')).toBe('Trang không tên')
    expect(pageLinkTitle('không-tồn-tại')).toBe('Trang đã xoá')
  })
})

describe('resolvePdfAssetUrl', () => {
  it('URL nội bộ (/api/files/...) → absolute same-origin, KHÔNG đi qua corsproxy bên thứ ba', async () => {
    await expect(resolvePdfAssetUrl('/api/files/abc')).resolves.toBe(
      new URL('/api/files/abc', window.location.origin).href,
    )
  })

  it('khác origin: /api/files/... giải ra gốc server', async () => {
    vi.stubEnv('VITE_SERVER_URL', 'https://api.example.com')
    try {
      await expect(resolvePdfAssetUrl('/api/files/abc')).resolves.toBe(
        'https://api.example.com/api/files/abc',
      )
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('URL protocol-relative (//host/x) KHÔNG được coi là nội bộ — đi qua corsproxy như URL ngoài', async () => {
    // '//cdn.x/a.png'.startsWith('/') là true — nhánh nội bộ ngây thơ sẽ fetch
    // thẳng https://cdn.x/a.png và chết vì CORS, kéo sập cả lần xuất PDF.
    await expect(resolvePdfAssetUrl('//cdn.example.com/a.png')).resolves.toContain('corsproxy')
  })

  it('URL ngoài (https://...) → corsproxy vì CORS', async () => {
    const out = await resolvePdfAssetUrl('https://example.com/a.png')
    expect(out).toContain('corsproxy')
    expect(out).toContain(encodeURIComponent('https://example.com/a.png'))
  })
})

describe('mapping code trong PDF không còn dùng GeistMono', () => {
  // Ba mapping mặc định của exporter đều hardcode "GeistMono" — font THIẾU glyph
  // tiếng Việt (đo trong pdfFonts.test.ts). Khoá cả hai lối vào: khối code và
  // style `code` inline.
  it('khối code (codeBlock/mermaid/chart) dùng font mono đã nhúng', () => {
    const style = codeFenceElement('const x = 1').props.style as { fontFamily?: string }
    expect(style.fontFamily).toBe(MONO_FONT_FAMILY)
  })

  it('style `code` inline dùng cùng font đó — và trả {} khi tắt', () => {
    expect(monoCodeStyle(true).fontFamily).toBe(MONO_FONT_FAMILY)
    expect(monoCodeStyle(false)).toEqual({})
  })

  it('codeBlock lấy nguyên văn nội dung, KHÔNG throw khi content nhiều mảnh', () => {
    // Mapping mặc định throw "expected plain block content to be a single text
    // item" — với CRDT thì một dòng bị chia thành nhiều mảnh text là chuyện
    // thường (hai peer gõ xen kẽ), và throw ở đây giết cả lần xuất PDF.
    const block = khoi({
      type: 'codeBlock',
      props: { language: 'javascript' },
      content: [
        { type: 'text', text: 'const x', styles: {} },
        { type: 'text', text: ' = 1', styles: {} },
      ],
    })
    const view = codeBlockElement(block)
    // children = [View đệm trên, mảng các dòng Text] — xem `DEM_TREN`.
    const [, dong] = view.props.children as [unknown, { props: { children: unknown } }[]]
    expect(dong.map((t) => t.props.children)).toEqual(['const x = 1'])
  })
})

describe('exportBlocksToPdfBlob', () => {
  it('inline code + IN NGHIÊNG không được làm sập cả lần xuất PDF', async () => {
    // Bug thật đã tái hiện: style `code` + `italic` cùng lúc → react-pdf hỏi
    // font family mono ở fontStyle italic, mà exporter chỉ đăng ký đúng bản
    // Regular của GeistMono → throw "Could not resolve font for GeistMono,
    // fontWeight 400, fontStyle italic" và người dùng KHÔNG nhận được file nào.
    const blob = await exportBlocksToPdfBlob([
      khoi({
        type: 'paragraph',
        props: { textAlignment: 'left', textColor: 'default', backgroundColor: 'default' },
        content: [{ type: 'text', text: 'lệnh nghiêng', styles: { code: true, italic: true } }],
      }),
    ])
    expect(blob.size).toBeGreaterThan(1000)
  }, 30_000)

  it('code block dài (300 dòng) phải TRÀN TRANG chứ không bị cắt im lặng', async () => {
    // Cùng lỗi `wrap={false}` trên View bao cả khối như mapping mermaid từng
    // mắc: ĐÃ ĐO với mapping mặc định của exporter — 300 dòng đứng yên ở đúng
    // 2 trang, phần đuôi vẽ ra ngoài mép giấy và mất sạch, không báo gì.
    const source = Array.from({ length: 300 }, (_, i) => `const x${i} = ${i};`).join('\n')
    const blob = await exportBlocksToPdfBlob([
      khoi({ type: 'codeBlock', props: { language: 'javascript' }, content: van(source) }),
    ])
    const text = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.onerror = () => reject(reader.error)
      reader.readAsText(blob)
    })
    const pages = text.match(/\/Type\s*\/Page[^s]/g) ?? []
    expect(pages.length).toBeGreaterThan(3)
  }, 30_000)

  it('khối mermaid dài (300 dòng) phải TRÀN TRANG chứ không bị cắt im lặng', async () => {
    // Đo bằng số object /Type /Page trong PDF: wrap={false} đặt trên View bao
    // cả khối từng làm số trang đứng yên ở 2 từ ~45 dòng trở đi (phần vượt vẽ
    // ngoài mép giấy) — 300 dòng phải ra nhiều trang thật.
    const source = Array.from({ length: 300 }, (_, i) => `  A${i}-->A${i + 1};`).join('\n')
    const blob = await exportBlocksToPdfBlob([khoi({ type: 'mermaid', props: { source: `graph TD;\n${source}` } })])
    const text = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.onerror = () => reject(reader.error)
      reader.readAsText(blob)
    })
    const pages = text.match(/\/Type\s*\/Page[^s]/g) ?? []
    expect(pages.length).toBeGreaterThan(3)
  }, 30_000)

  it('trang tiếng Việt đủ dấu + mermaid + chart + pageLink + code block → Blob PDF thật (%PDF-)', async () => {
    setPageLinkContext({
      getPages: () => [{ id: 'p1', title: 'Trang đích' }],
      subscribe: () => () => {},
      navigate: () => {},
    })
    const blocks: Block[] = [
      khoi({
        type: 'heading',
        props: { level: 1, textAlignment: 'left', textColor: 'default', backgroundColor: 'default' },
        content: van('Tiêu đề tiếng Việt: ắễệườơđ'),
      }),
      khoi({
        type: 'paragraph',
        props: { textAlignment: 'left', textColor: 'default', backgroundColor: 'default' },
        content: [
          { type: 'text', text: 'Xem ', styles: {} },
          { type: 'pageLink', props: { pageId: 'p1' } },
        ],
      }),
      khoi({ type: 'mermaid', props: { source: 'graph TD;\n  A[Bắt đầu]-->B;' } }),
      khoi({ type: 'chart', props: { source: '{"type":"bar"}' } }),
      khoi({
        type: 'codeBlock',
        props: { language: 'javascript' },
        // Comment tiếng Việt trong code là ĐÚNG kịch bản hỏng của GeistMono.
        content: van('// Kiểm tra: ệ ư ờ ắ ễ ả ạ Ơ\nconst x = 1'),
      }),
    ]
    const blob = await exportBlocksToPdfBlob(blocks)
    expect(blob.type).toBe('application/pdf')
    expect(blob.size).toBeGreaterThan(1000)
    // jsdom không implement Blob.arrayBuffer() (cùng sự thật với readFileAsText
    // ở importFileAsNewPage.ts) — đọc bytes đầu qua FileReader.
    const dau = await new Promise<Uint8Array>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer).slice(0, 5))
      reader.onerror = () => reject(reader.error)
      reader.readAsArrayBuffer(blob)
    })
    expect(new TextDecoder().decode(dau)).toBe('%PDF-')

    // Bằng chứng END-TO-END rằng font code đã đổi thật: PDF liệt kê tên các
    // font nó NHÚNG (dạng `/XXXXXX+TênFont`). Các assertion phía trên chỉ chạm
    // tới mapping và style; assertion này chạm tới file người dùng nhận được.
    const noiDung = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.onerror = () => reject(reader.error)
      reader.readAsText(blob)
    })
    // So bằng boolean chứ không `toContain`: khi đỏ, `toContain` in ra nguyên
    // cả file PDF (hàng nghìn dòng nhị phân) làm log không đọc nổi.
    expect(noiDung.includes('JetBrainsMono'), 'PDF phải nhúng font mono đủ dấu').toBe(true)
    expect(noiDung.includes('GeistMono'), 'PDF không được nhúng font thiếu dấu').toBe(false)
  }, 30_000)

  it('code block rơi đúng cuối trang KHÔNG được nén chồng chữ vào mép giấy', async () => {
    // Bug thật: khi chỗ trống còn lại của trang nhỏ hơn `paddingTop` của khung
    // code, MỌI dòng con bị react-pdf coi là "outside" → khối rơi vào nhánh
    // `currentChildren.length === 0` của `splitNodes` (@react-pdf/layout), bị ép
    // ở lại trang hiện tại bên trong parent vừa bị gán chiều cao = phần trống
    // còn lại. Kết quả: mọi dòng vẽ chồng lên nhau, tràn xuống dưới lề, và
    // KHÔNG có gì sang trang sau — mất chữ mà không báo lỗi.
    //
    // Kịch bản này (12 mục "tiêu đề + khối code") có 4 khối rơi đúng vào điểm
    // hỏng ở bản chưa vá — xem `viTriTextTheoTrang` để biết cách đo.
    const doanCode = [
      'Bạn là một trợ lý điều hành. Đọc [DANH SÁCH CÔNG VIỆC / THƯ MỤC DỰ ÁN / GHI CHÚ CỦA TÔI] và viết cho tôi một bản tin buổi sáng ngắn gọn.',
      'Giữ giọng văn trực tiếp và không dài dòng. Hãy nói chuyện với tôi như một chánh văn phòng sắc bén, không phải người cổ vũ.',
      'Liệt kê tối đa năm việc quan trọng nhất, kèm hạn chót và người chịu trách nhiệm cho từng việc.',
    ].join('\n')
    const blocks: Block[] = []
    for (let i = 1; i <= 12; i++) {
      blocks.push(
        khoi({
          type: 'heading',
          props: { level: 2, textAlignment: 'left', textColor: 'default', backgroundColor: 'default' },
          content: van(`${i}. Bản tin buổi sáng`),
        }),
      )
      blocks.push(
        khoi({ type: 'codeBlock', props: { language: 'text' }, content: van(`Mục ${i}\n${doanCode}`) }),
      )
    }
    const trang = viTriTextTheoTrang(await docBytes(await exportBlocksToPdfBlob(blocks)))
    expect(trang.length).toBeGreaterThan(1)

    // Hai bất biến, cùng bị phá ở bản hỏng:
    for (const [i, ys] of trang.entries()) {
      // 1. Không dòng nào được vẽ xuống dưới lề dưới của trang (paddingBottom
      //    65 do exporter đặt) — ở bản hỏng có dòng nằm tận y≈33.
      const duoiLe = ys.filter((y) => y < LE_DUOI_PDF)
      expect(duoiLe.length, `trang ${i + 1}: ${duoiLe.length} dòng bị vẽ dưới lề dưới`).toBe(0)

      // 2. Không toạ độ y nào chứa từ 3 dòng trở lên (2 là bình thường: tiêu đề
      //    được tách thành run số thứ tự + run chữ). Chồng chữ = nhiều dòng
      //    khác nhau dồn về đúng một y.
      const dem = new Map<string, number>()
      for (const y of ys) {
        const k = y.toFixed(1)
        dem.set(k, (dem.get(k) ?? 0) + 1)
      }
      const cumChong = [...dem.entries()].filter(([, n]) => n >= 3)
      expect(cumChong.length, `trang ${i + 1}: chồng chữ tại y=${cumChong.map(([y]) => y).join(', ')}`).toBe(0)
    }
  }, 60_000)

  it('xuất PDF trang có đủ bốn block template vẫn ra Blob, không reject', async () => {
    const blocks = [
      {
        type: 'paragraph',
        props: { textAlignment: 'left', textColor: 'default', backgroundColor: 'default' },
        content: van('Mở đầu'),
        children: [],
      },
      { type: 'formQuestion', props: { data: '' }, children: [] },
      { type: 'formSummary', props: { data: '' }, children: [] },
      { type: 'quoteTable', props: { data: '' }, children: [] },
      { type: 'progressTable', props: { data: '' }, children: [] },
      {
        type: 'paragraph',
        props: { textAlignment: 'left', textColor: 'default', backgroundColor: 'default' },
        content: van('Kết'),
        children: [],
      },
    ] as unknown as Parameters<typeof exportBlocksToPdfBlob>[0]

    const blob = await exportBlocksToPdfBlob(blocks)

    expect(blob).toBeInstanceOf(Blob)
    expect(blob.size).toBeGreaterThan(0)
  })
})

describe('chữ đậm trong các PDF xuất liên tiếp', () => {
  const dongDam = (text: string) =>
    khoi({
      type: 'paragraph',
      props: { textAlignment: 'left', textColor: 'default', backgroundColor: 'default' },
      content: [{ type: 'text', text, styles: { bold: true } }],
    })

  it('mỗi PDF trong chuỗi giữ đủ mọi ký tự đậm trong /ToUnicode', async () => {
    // Each Inter Bold title below is drawn only through composite glyphs whose
    // base letter (a, z, y) the previous export never drew directly. Embedding
    // a composite makes fontkit's subsetter create the component glyph without
    // code points and cache it on the shared font object; a later export that
    // draws that base letter gets an empty `/ToUnicode` entry (`<0003><>`), so
    // copy/search loses the letter even though it is drawn. `z`/`y` are absent
    // from Vietnamese text, so earlier tests in this file cannot have warmed
    // those glyphs and hidden the failure.
    const chuoi = ['Ràng buộc', 'Tranh sơn thuỷ', 'Žŷ', 'Lazy zebra', 'Tranh sơn thuỷ']
    for (const tieuDe of chuoi) {
      const text = await pdfTextOf([dongDam(tieuDe)])
      expect(text).toContain(tieuDe)
    }
  }, 60_000)
})

describe('block trình bày tài liệu trong PDF', () => {
  // `blockMapping` được tra bằng BRACKET, không wildcard và không catch-all bằng
  // Proxy: thiếu một key là TypeError và MẤT CẢ lượt xuất, kể cả phần nội dung
  // hợp lệ khác trong trang. Typecheck (TS2741) bắt được ca thiếu key, nhưng
  // không bắt được ca mapping có mặt mà ném lúc chạy — đó là việc của ca này.
  it('xuất được trang có callout, không reject', async () => {
    const blob = await exportBlocksToPdfBlob([
      khoi({ type: 'callout', props: { tone: 'warn' }, content: van('Cẩn thận') }),
    ])

    expect(blob).toBeInstanceOf(Blob)
    expect(blob.size).toBeGreaterThan(0)
  })

  it('xuất được trang có docHero, không reject', async () => {
    const blob = await exportBlocksToPdfBlob([
      khoi({
        type: 'docHero',
        props: { data: JSON.stringify({ description: 'Bản đặc tả v1', badges: ['Web', 'API'] }) },
      }),
    ])

    expect(blob.size).toBeGreaterThan(0)
  })

  it('xuất được trang có docTag, không reject', async () => {
    const blob = await exportBlocksToPdfBlob([
      khoi({ type: 'docTag', props: { text: 'Nhóm chức năng' } }),
    ])

    expect(blob.size).toBeGreaterThan(0)
  })

  it('docHero có data HỎNG vẫn xuất được PDF, không reject', async () => {
    // Parse khoan dung phải đúng cả trên đường xuất, không riêng lúc render:
    // một hero hỏng không được kéo sập cả lượt xuất của trang.
    const blob = await exportBlocksToPdfBlob([
      khoi({ type: 'docHero', props: { data: 'khong-phai-json' } }),
    ])

    expect(blob.size).toBeGreaterThan(0)
  })

  it('callout mang sắc thái HỎNG vẫn xuất được, không reject', async () => {
    // Parse khoan dung phải đúng cả trên đường xuất, không riêng lúc render:
    // `MAU_CALLOUT_PDF[tone]` tra bằng bracket nên sắc thái lạ cho `undefined`,
    // và một `borderLeftColor: undefined` là chỗ react-pdf có thể ném.
    const blob = await exportBlocksToPdfBlob([
      khoi({ type: 'callout', props: { tone: 'khong-co-that' }, content: van('Vẫn phải in ra') }),
    ])

    expect(blob.size).toBeGreaterThan(0)
  })
})

describe('block youtube/dubtrack trong PDF', () => {
  // Cùng lý do với "block trình bày tài liệu trong PDF" phía trên: `blockMapping`
  // tra bằng bracket, thiếu key là TypeError làm mất cả lượt xuất. Typecheck bắt
  // được ca thiếu key (TS2741) nhưng không bắt được ca mapping CÓ MẶT mà ném lúc
  // chạy — `youtube`/`dubtrack` có mapping (pdfExport.tsx) nhưng chưa có test nào
  // gọi thật, đây là ca đó.
  it('xuất được trang có youtube, không reject', async () => {
    const source = JSON.stringify({ url: 'https://youtu.be/dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ' })
    const blob = await exportBlocksToPdfBlob([khoi({ type: 'youtube', props: { source } })])

    expect(blob.size).toBeGreaterThan(0)
  })

  it('xuất được trang có dubtrack, không reject', async () => {
    const source = JSON.stringify({
      videoId: 'dQw4w9WgXcQ',
      giong: 'alloy',
      taoLuc: '2026-09-19T00:00:00Z',
      files: [{ id: 'f1', url: '/api/files/f1', ms: 5000 }],
      segments: [{ i: 0, file: 0, offset: 0, dur: 2000, playStart: 0, playDur: 2000 }],
    })
    const blob = await exportBlocksToPdfBlob([khoi({ type: 'dubtrack', props: { source } })])

    expect(blob.size).toBeGreaterThan(0)
  })

  it('youtube với source JSON hỏng vẫn xuất được, không reject', async () => {
    // `docNguonYoutube('{')` trả `null` — mapping fallback về in nguyên `source`
    // thô (`?? block.props.source`), không được ném.
    const blob = await exportBlocksToPdfBlob([khoi({ type: 'youtube', props: { source: '{' } })])

    expect(blob.size).toBeGreaterThan(0)
  })

  it('youtube với source rỗng vẫn xuất được, không reject', async () => {
    const blob = await exportBlocksToPdfBlob([khoi({ type: 'youtube', props: { source: '' } })])

    expect(blob.size).toBeGreaterThan(0)
  })

  it('dubtrack với source HỎNG vẫn xuất được, không reject', async () => {
    // Mapping của dubtrack không đọc `props.source` (chỉ in chỗ giữ chỗ), nhưng
    // vẫn phải gọi được qua đúng đường thật của exporter, không riêng lúc unit-test
    // hàm `unsupportedBlockElement` một mình.
    const blob = await exportBlocksToPdfBlob([khoi({ type: 'dubtrack', props: { source: 'null' } })])

    expect(blob.size).toBeGreaterThan(0)
  })
})

describe('block prompt trong PDF', () => {
  // Cùng lý do với describe youtube/dubtrack phía trên: mapping `prompt` có mặt
  // trong `pdfExport.tsx` nhưng chưa có test nào gọi thật qua đường exporter.
  it('xuất được trang có prompt: in tiêu đề (đậm) và nội dung prompt, không rò JSON', async () => {
    const source = ghiPrompt({
      tieuDe: 'Tranh sơn thuỷ', loai: 'anh', prompt: 'Dòng một\nDòng hai', anh: '/api/files/abc', anhMo: '', the: ['generate'], nguon: 'leo-studio/generate-001', moHinh: '',
    })
    const text = await pdfTextOf([khoi({ type: 'prompt', props: { source } })])

    // Title and prompt text are what a reader needs; the buttons, chips and
    // thumbnail have no PDF meaning and must not leak as raw JSON.
    //
    expect(text).toContain('Tranh sơn thuỷ')
    expect(text).toContain('Dòng một')
    expect(text).toContain('Dòng hai')
    expect(text).not.toContain('leo-studio/generate-001')
    expect(text).not.toContain('"tieuDe"')
  })

  it('prompt với source rỗng (JSON hỏng) vẫn xuất được, không reject', async () => {
    // `docPrompt('')` trả model rỗng (tieuDe/prompt rỗng) — mapping phải chịu
    // được, không ném.
    const blob = await exportBlocksToPdfBlob([khoi({ type: 'prompt', props: { source: '' } })])

    expect(blob.size).toBeGreaterThan(0)
  })
})

describe('block promptluoi trong PDF', () => {
  // A missing/broken `promptluoi` key in the blockMapping is a TypeError that
  // loses the WHOLE page's export, cards included.
  const the = ghiPrompt({
    tieuDe: 'Card', loai: 'anh', prompt: 'Noi dung the mot', anh: '', anhMo: '', the: ['generate'], nguon: '', moHinh: '',
  })

  it('xuất được trang có lưới + thẻ, không reject', async () => {
    const text = await pdfTextOf([
      khoi({ type: 'promptluoi', props: { source: ghiLuoi({ tieuDe: 'Kho S12' }) } }),
      khoi({ type: 'prompt', props: { source: the } }),
    ])

    expect(text).toContain('Kho S12')
    expect(text).toContain('Card')
    expect(text).toContain('Noi dung the mot')
  })

  it('lưới với source rỗng (vừa chèn từ slash menu) vẫn xuất được, không reject', async () => {
    const blob = await exportBlocksToPdfBlob([khoi({ type: 'promptluoi', props: { source: '' } })])

    expect(blob.size).toBeGreaterThan(0)
  })
})

describe('lưới hai cột trong PDF', () => {
  /** Lưới hai cột, dạng Block ĐẦY ĐỦ (mọi block có id/props/children). */
  const LUOI_HAI_COT = [
    khoi({
      type: 'columnList',
      children: [
        khoi({
          type: 'column',
          props: { width: 1 },
          children: [khoi({ type: 'paragraph', content: van('Front-end') })],
        }),
        khoi({
          type: 'column',
          props: { width: 1 },
          children: [khoi({ type: 'paragraph', content: van('Back-end') })],
        }),
      ],
    }),
  ]

  it('xuất được, không reject', async () => {
    // Mapping của `columnList`/`column` tới từ `pdfDefaultSchemaMappings` chứ
    // KHÔNG phải ta tự viết — `pdfBlockMappingForDefaultSchema` khai kiểu kèm
    // `typeof multiColumnSchema.blockSchema`. Ca này là chỗ DUY NHẤT chứng minh
    // điều đó đúng lúc CHẠY; phần còn lại chỉ là suy luận từ kiểu.
    const blob = await exportBlocksToPdfBlob(LUOI_HAI_COT)

    expect(blob).toBeInstanceOf(Blob)
    expect(blob.size).toBeGreaterThan(0)
  })
})

describe('PDF vẽ thật hai block form', () => {
  // Hai block `formQuestion`/`formSummary`: dữ liệu đã phẳng sau đợt "trường
  // nhập đa dụng" nên in ra chữ thật được, khác với `quoteTable`/`progressTable`
  // — dữ liệu của chúng là JSON hình cây nên VẪN giữ dòng giữ chỗ.
  it('PDF in ra câu hỏi và đáp án, không còn dòng giữ chỗ', async () => {
    const blocks = [
      khoi({
        type: 'formQuestion',
        props: {
          data: serializeQuestion({
            ...EMPTY_QUESTION,
            prompt: 'Hạn chốt phương án',
            kind: 'date',
            answer: ['2026-08-20'],
          }),
        },
      }),
    ]
    const text = await pdfTextOf(blocks)
    expect(text).toContain('Hạn chốt phương án')
    expect(text).toContain('20/08/2026')
    expect(text).not.toContain('xem bản đầy đủ trên web')
  })

  it('PDF vẫn giữ dòng giữ chỗ cho hai bảng cũ', async () => {
    const text = await pdfTextOf([khoi({ type: 'quoteTable', props: { data: '' } })])
    expect(text).toContain('[Bảng báo giá — xem bản đầy đủ trên web]')
  })

  it('khối tổng hợp in ra nội dung tổng hợp thật — dòng đếm CHỈ có thể đến từ frozen', async () => {
    // `formQuestion` cũng tự in ra `prompt` của nó, nên khẳng định `toContain(prompt)`
    // sẽ xanh KỂ CẢ KHI `frozen` không hề được đọc (đã dính bẫy này ở task trước).
    // Dòng đếm "Đã trả lời X/Y câu" do `summaryToMarkdown` dựng và chỉ tồn tại
    // trong `props.frozen` do `resolveSummariesInBlocks` gắn vào — formQuestion
    // không bao giờ tự in ra dòng này, nên `toContain` nó chỉ xanh khi mapping
    // PDF thật sự đọc `frozen`.
    const blocks = [
      khoi({
        type: 'formQuestion',
        props: {
          data: serializeQuestion({ ...EMPTY_QUESTION, prompt: 'Câu 1', kind: 'text', answer: ['Trả lời 1'] }),
        },
      }),
      khoi({ type: 'formSummary', props: { data: '' } }),
    ]
    const text = await pdfTextOf(blocks)
    expect(text).toContain('Đã trả lời 1/1 câu')
  })

  it('khối tổng hợp trong PDF là CHỮ THUẦN, không mang cú pháp Markdown trần', async () => {
    // `frozen` do `summaryToMarkdown` dựng là chuỗi Markdown (`## `, `- **…:**`,
    // `  > `) — đúng đích cho markdown export, nhưng PDF không có bộ diễn dịch
    // Markdown nào để gỡ các ký hiệu đó ra. Mapping PDF phải nhận
    // biến thể chữ thuần (`PLAIN_SUMMARY_SYMBOLS`), không phải bản markdown.
    const blocks = [
      khoi({
        type: 'formQuestion',
        props: {
          data: serializeQuestion({ ...EMPTY_QUESTION, prompt: 'Câu 1', kind: 'text', answer: ['Trả lời 1'] }),
        },
      }),
      khoi({ type: 'formSummary', props: { data: '' } }),
    ]
    const text = await pdfTextOf(blocks)
    // Nội dung thật vẫn phải còn nguyên.
    expect(text).toContain('Tổng hợp')
    expect(text).toContain('Đã trả lời 1/1 câu')
    expect(text).toContain('Trả lời 1')
    // Nhưng không còn ký hiệu Markdown trần.
    expect(text).not.toContain('##')
    expect(text).not.toContain('**')
    for (const dong of text.split('\n')) {
      const trimmed = dong.trimStart()
      expect(trimmed.startsWith('- ')).toBe(false)
      expect(trimmed.startsWith('> ')).toBe(false)
    }
  })

  // Hai ca dưới trả nợ N-1: ba trong năm ký hiệu của `PLAIN_SUMMARY_SYMBOLS`
  // (`h2`, `bulletLabel`, `quote`) đã có lưới nhờ các ca ở trên, nhưng chúng
  // đều dùng câu hỏi `text` ĐÃ trả lời — nhánh đó không bao giờ gọi tới
  // `bullet` (dòng một-dòng) hay `warn` (danh sách câu còn trống). Thiếu hai
  // lưới này thì một bản sửa làm `bullet`/`warn` rơi lại về ký hiệu Markdown
  // sẽ lọt thẳng ra file PDF gửi cho người nhận.
  it('khối tổng hợp: dòng một-dòng trong PDF dùng ký hiệu CHỮ THUẦN', async () => {
    const blocks = [
      khoi({
        type: 'formQuestion',
        props: {
          data: serializeQuestion({
            ...EMPTY_QUESTION,
            key: 'Hạn chót',
            prompt: 'Hạn chót là ngày nào?',
            kind: 'date',
            answer: ['2026-08-17'],
          }),
        },
      }),
      khoi({ type: 'formSummary', props: { data: '' } }),
    ]
    const text = await pdfTextOf(blocks)
    // Bản PLAIN: `${label}: ${value}` — không `- `, không `**`.
    expect(text).toContain('Hạn chót: 17/08/2026')
    expect(text).not.toContain('**')
  })

  it('khối tổng hợp: dòng câu CÒN TRỐNG trong PDF dùng ký hiệu CHỮ THUẦN', async () => {
    const blocks = [
      khoi({
        type: 'formQuestion',
        props: {
          data: serializeQuestion({
            ...EMPTY_QUESTION,
            key: 'Ngân sách',
            prompt: 'Ngân sách bao nhiêu?',
            kind: 'number',
            answer: [],
          }),
        },
      }),
      khoi({ type: 'formSummary', props: { data: '' } }),
    ]
    const text = await pdfTextOf(blocks)
    // `⚠` KHÔNG phải cú pháp Markdown (khác `##`/`**`/`- `/`> `) nên giữ nó ở
    // bản PLAIN không mâu thuẫn mục đích của bộ ký hiệu chữ-thuần — và font
    // PDF in được ký tự này nguyên vẹn (đã đo trực tiếp). Bỏ dấu là lệch khỏi màn hình/Markdown chứ không phải giới hạn
    // glyph: hai câu "Chưa trả lời" (fallback câu hỏi) và "Chưa trả lời: …"
    // (dòng cảnh báo tổng kết) trông giống hệt nhau trong PDF nếu thiếu dấu
    // hiệu thị giác này.
    expect(text).toContain('Chưa trả lời: Ngân sách')
    expect(text).toContain('⚠ Chưa trả lời: Ngân sách')
  })

  it('formQuestion có data HỎNG vẫn xuất được PDF, không reject', async () => {
    // Cùng lệ với docHero/callout dữ liệu hỏng (bên dưới) — một block đọc-parse
    // `props` mà không khoan dung là kéo sập TRỌN lượt xuất của cả trang, không
    // chỉ riêng block đó.
    const blob = await exportBlocksToPdfBlob([
      khoi({ type: 'formQuestion', props: { data: 'khong-phai-json' } }),
    ])
    expect(blob.size).toBeGreaterThan(0)
  })

  // Only guard of the PDF path for the fallback pair 'Câu hỏi chưa đặt
  // tên'/'Chưa trả lời', so it stays enabled.
  // Bold glyphs can vanish from the extracted text; that loss lives in
  // the PDF's own `/ToUnicode`, not in the extractor. It is prevented by
  // `resetEmbeddedFontCache` and pinned by the sequence test in
  // 'chữ đậm trong các PDF xuất liên tiếp'.
  it('câu hỏi CHƯA trả lời in đúng câu hỏi (chữ đậm) và "Chưa trả lời"', async () => {
    const blocks = [
      khoi({
        type: 'formQuestion',
        props: {
          data: serializeQuestion({ ...EMPTY_QUESTION, prompt: 'Ràng buộc', kind: 'text', answer: [] }),
        },
      }),
    ]
    const text = await pdfTextOf(blocks)
    // `prompt` render `fontWeight: 700` — `cauHoi`/`dapAn` đến từ
    // `hienThiCauHoi`, MỘT nguồn chân lý.
    expect(text).toContain('Ràng buộc')
    expect(text).toContain('Chưa trả lời')
  })
})
