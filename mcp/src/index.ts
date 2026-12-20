#!/usr/bin/env node
// Entry MCP (stdio) — chạy trên PC người dùng. Cài từ mã nguồn: `npm run
// build --prefix mcp` rồi `(cd mcp && npm link)` (lệnh `notionray-mcp`) hoặc
// `node mcp/dist/index.js`. Chỉ đọc env rồi nối transport; mọi
// logic ở server.ts để test được không cần stdio. stdout là kênh JSON-RPC:
// tuyệt đối không console.log — thông báo người đọc đi stderr.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { realpathSync } from 'node:fs'
import { hostname } from 'node:os'
import { spawn } from 'node:child_process'
import path from 'node:path'
import { HUONG_DAN_LAY_KEY, taoMcpServer } from './server.js'
import { docKeyTuMay, duongDanKeyFile, ghiKeyFile } from './keyFile.js'
import { dangNhap, docThamSoLogin } from './login.js'
import { kiemTraBaseUrl, LOI_THIEU_URL_MCP } from './hangSo.js'

/** Best-effort browser launch; callers treat rejection as "print the URL instead". */
function moTrinhDuyet(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const [cmd, args] = process.platform === 'win32'
      ? ['cmd', ['/c', 'start', '', url]]
      : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]]
    // windowsHide: a visible console window would otherwise flash on Windows.
    const ch = spawn(cmd, args, { stdio: 'ignore', detached: true, windowsHide: true })
    ch.on('error', reject)
    ch.on('spawn', () => { ch.unref(); resolve() })
  })
}

export interface CauHinh { baseUrl: string; key: string }

/** `null` = thiếu key; `{ loi }` = NOTION_AGENT_URL không dùng được (nêu rõ lý
 *  do thay vì để hỏng ở tận lượt gọi đầu tiên). `keyTuFile`: content of
 *  `~/.notionray/agent-key` (written by `login`) — env always wins. */
export function docCauHinh(env: NodeJS.ProcessEnv, keyTuFile: string | null = null): CauHinh | { loi: string } | null {
  const key = env.NOTION_AGENT_KEY?.trim() || keyTuFile?.trim() || ''
  if (key === '') return null
  // Undici dựng `Headers` BÊN TRONG `fetch()`, nên một giá trị header không hợp
  // lệ ném ngay tại lời gọi fetch của `goi` — rơi vào khối catch, và `loiKetNoi`
  // chép `e.message` vào text agent đọc. Message của undici là
  // `Headers.append: "Bearer nk:…" is an invalid header value.`: NGUYÊN VĂN cả
  // key admin, khôi phục được chỉ bằng cách bỏ dấu xuống dòng, rồi nằm lại
  // trong transcript và lịch sử phiên trên đĩa. `.trim()` ở trên chỉ dọn hai
  // đầu, không cứu được key bị ngắt dòng ở GIỮA (dán vào .mcp.json — JSON cho
  // phép \n). Chặn ở đây để hỏng MỘT lần ra stderr thay vì rò ở mọi lượt tool.
  // Thông báo cố ý KHÔNG in key ra: nó đi thẳng ra kênh người dùng đọc.
  if (!/^[\x20-\x7e]+$/.test(key)) {
    return { loi: 'NOTION_AGENT_KEY chứa ký tự không hợp lệ cho HTTP header (chỉ nhận ASCII in được) — key nhiều khả năng bị ngắt dòng lúc dán, kiểm lại và dán thành MỘT dòng.' }
  }
  const tho = env.NOTION_AGENT_URL?.trim() ?? ''
  if (tho === '') return { loi: LOI_THIEU_URL_MCP }
  const kt = kiemTraBaseUrl(tho, 'NOTION_AGENT_URL')
  if ('loi' in kt) return kt
  return { baseUrl: kt.baseUrl, key }
}

/** Bootstrap thuần, tiêm phụ thuộc để test được không cần stdio (thiếu key → thoát 1).
 *  `thoat` trả `void` chứ không `never`: bản thật ĐẶT `process.exitCode` rồi để
 *  tiến trình tự kết thúc, xem lý do ở điểm gọi bên dưới. */
export async function khoiDong(
  env: NodeJS.ProcessEnv,
  ghi: (s: string) => void,
  thoat: (ma: number) => void,
  noi: (server: McpServer) => Promise<void>,
  keyTuFile: string | null = null,
): Promise<void> {
  const ch = docCauHinh(env, keyTuFile)
  if (ch === null) {
    ghi(`${HUONG_DAN_LAY_KEY}\n`)
    return thoat(1)
  }
  if ('loi' in ch) {
    ghi(`${ch.loi}\n`)
    return thoat(1)
  }
  await noi(taoMcpServer({ ...ch, fetch }))
  ghi(`[mcp] notionray sẵn sàng → ${ch.baseUrl}\n`)
}

/**
 * File này có phải entry đang chạy không (để test import được mà không bootstrap).
 *
 * So sánh phải qua realpath HAI PHÍA. `import.meta.url` là đường dẫn Node đã
 * resolve thật (`resolveMainPath` gọi `toRealPath`), còn `process.argv[1]` là
 * chuỗi NGUYÊN VĂN client MCP truyền vào. Hai thứ lệch nhau khi đường dẫn đi
 * qua junction — repo này đã dùng `mklink /J` cho agent-bundle — hoặc khi
 * người dùng khai ổ đĩa chữ thường (`c:/dev/...`) trong khi đĩa là `C:\Dev\`.
 * So thô thì guard trả false và tiến trình KHÔNG đăng ký tool nào, KHÔNG nối
 * transport, KHÔNG ghi một byte stderr, thoát mã 0: client báo "disconnected"
 * với log rỗng, mà chạy tay `node mcp/dist/index.js` lại lên bình thường (Node
 * điền `argv[1]` bằng đường dẫn đã resolve) nên gần như không tài nào tái hiện.
 */
export function laEntry(argv1: string | undefined): boolean {
  if (argv1 === undefined) return false
  // `realpathSync` gỡ junction/symlink nhưng KHÔNG chuẩn hoá hoa/thường của ký
  // tự ổ đĩa trên Windows, mà NTFS thì không phân biệt — nên phải hạ hoa cả
  // hai vế ở đó, và CHỈ ở đó (Linux/macOS phân biệt hoa thường thật).
  const chuan = (p: string): string => {
    const r = path.resolve(realpathSync(p))
    return process.platform === 'win32' ? r.toLowerCase() : r
  }
  try {
    return chuan(argv1) === chuan(fileURLToPath(import.meta.url))
  } catch {
    // argv1 không tồn tại trên đĩa (đường dẫn ảo, bundler): lùi về so URL thô.
    return import.meta.url === pathToFileURL(argv1).href
  }
}

// Chỉ bootstrap khi là entry (không chạy khi test import `docCauHinh`/`khoiDong`).
// KHÔNG gọi hàm thoát cưỡng bức của `process`: client MCP spawn tiến trình này
// với stdio là PIPE, mà trên Windows ghi vào pipe là BẤT ĐỒNG BỘ — cắt tiến
// trình ngay sẽ giết luôn phần stderr chưa xả, nên `HUONG_DAN_LAY_KEY` (thứ
// duy nhất chỉ cho người dùng cách chữa) biến mất và client chỉ hiện "failed".
// Đặt `process.exitCode` rồi để Node tự thoát khi hết việc: nhánh thiếu key
// chưa nối transport nên không gì giữ event loop, vẫn kết thúc ngay với mã 1.
// (Văn bản trên cố ý không viết ra cú pháp lệnh đó — `index.test.ts` khoá
// nguồn bằng regex nên một câu văn cũng đủ làm đỏ.)
if (laEntry(process.argv[1])) {
  if (process.argv[2] === 'login') {
    const ts = docThamSoLogin(process.argv.slice(3), process.env)
    if ('loi' in ts) {
      process.stderr.write(`❌ ${ts.loi}\n`)
      process.exitCode = 2
    } else {
      dangNhap({
        baseUrl: ts.baseUrl,
        hostname: hostname(),
        fetch,
        ghi: (s) => { process.stderr.write(s) },
        moTrinhDuyet: ts.moTrinhDuyet ? moTrinhDuyet : null,
        ngu: (ms) => new Promise((r) => setTimeout(r, ms)),
        now: () => Date.now(),
        luuKey: (k) => { const p = duongDanKeyFile(process.env); ghiKeyFile(p, k); return p },
      }).then((ma) => { process.exitCode = ma }, (e: unknown) => {
        process.stderr.write(`[login] lỗi: ${e instanceof Error ? e.message : String(e)}\n`)
        process.exitCode = 1
      })
    }
  } else {
    // `docCauHinh` documents env as always winning over the key file, so only
    // consult the file when env is empty — an unreadable file (e.g. EACCES)
    // must never block a valid NOTION_AGENT_KEY from working. When the file
    // IS consulted: ENOENT (never logged in) is normal — `docKeyFile` already
    // returns `null` for that case; other errors must go to stderr clearly
    // instead of falling into the generic `.catch` below with a vague message.
    let keyTuFile: string | null = null
    let docDuoc = true
    if (!process.env.NOTION_AGENT_KEY?.trim()) {
      try {
        keyTuFile = docKeyTuMay(process.env)
      } catch (e) {
        docDuoc = false
        process.stderr.write(`[mcp] không đọc được file key ${e instanceof Error ? e.message : String(e)}\n`)
        process.exitCode = 1
      }
    }
    if (docDuoc) {
      khoiDong(
        process.env,
        (s) => { process.stderr.write(s) },
        (ma) => { process.exitCode = ma },
        (server) => server.connect(new StdioServerTransport()),
        keyTuFile,
      ).catch((e: unknown) => {
        process.stderr.write(`[mcp] lỗi khởi động: ${e instanceof Error ? e.message : String(e)}\n`)
        process.exitCode = 1
      })
    }
  }
}
