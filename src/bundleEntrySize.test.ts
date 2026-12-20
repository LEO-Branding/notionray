import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  DIST_ASSETS_DIR,
  distEntryBundleName,
  gzipBytesOf,
  staticChunkClosure,
} from './test/ensureFreshDistBuild'

// Số đo gần nhất: 201.353 B qua 6 chunk; trần = 213.000, dư địa 11.647 B ≈ 5%.
// Sửa CẢ số đo lẫn trần khi nới — cùng quy ước với publicEntrySize.test.ts.
//
// Dư địa đó KHÔNG phải ngân sách để tiêu: nó là biên an toàn quanh một phép đo,
// không phải chỗ trống dành sẵn cho tính năng sau. Tính năng nào chạm đường
// tải-ngay thì ĐO LẠI và ghi số mới vào đây; nếu số tăng đáng kể thì lý do phải
// nằm ở docblock, chứ không im lặng ăn dần vào biên cho tới ngày trần vô dụng.
//
// WHY trần bám toàn bộ bao đóng tải-ngay chứ không phải một file entry: một
// trần hiệu chỉnh cho MỘT file entry (280.000) để dư hàng trăm KB khi phép đo
// tính cả bao đóng — thừa chỗ cho một thư viện lọt vào đường tải đầu tiên mà
// chuông không kêu. Trần giờ bám sát đại lượng nó thực sự đo.
//
// Trần mới khi nới = số đo × 1,10 làm tròn lên nghìn. Những thứ đã nằm trong
// closure tải-ngay và làm trần phải nới:
// - SSO: một effect exchange/xác nhận đổi tài khoản trong `SyncSection.tsx`
//   (đăng nhập qua nhà cung cấp SSO, `window.confirm` khi đổi chủ, gọi DELETE
//   thu hồi key cũ, fail-closed có toast khi không xác định được chủ token);
//   chỉ phần giải mã JWT được tách `import()` động.
// - Template `learn` mở đầu bằng một block `youtube`, nên cả `youtube` lẫn
//   `dubtrack` khai báo eager trong `schema.ts`. Phần nặng nằm sau hai lớp
//   `React.lazy` (xem docblock `YoutubeBlock.tsx`); thứ cộng vào đây chỉ là
//   config block + vỏ mỏng.
//
// Không nới trần cho các phần eager sau, vì chúng nhỏ:
// - Device-login MCP: chỉ là presence check `?thietBi=`/sessionStorage + lazy
//   boundary trong appShell/duyetThietBi.ts; dialog `DuyetThietBi` và helper
//   nằm sau `lazy()`.
// - Premium graph: the eager part is only the dialog shell: the pinned ✕ (every state, empty,
//   loading and chunk failure included, must close on a phone) and reading font/motion
//   on `open`. The whole graph tree (react-force-graph-2d, graphology, Louvain) lives in
//   the lazy `DoThiKhongGian` chunk.
// - Dubbing app: `/dubbing` renders the lazy `AppDub` chunk instead of `AppContent`;
//   the signed-in part is the lazy `AppDubDangNhap` chunk, so the eager growth is only
//   the route switch in App. The AppDub closure is checked for BlockNote/ProseMirror below.
//
// File này thuộc project `dist` nên globalSetup đã đảm bảo dist/ tươi.
const EAGER_GZIP_LIMIT = 213_000

function requireEntry(): string {
  const entry = distEntryBundleName()
  if (entry === null) throw new Error('Không đọc được entry script từ dist/index.html')
  return entry
}

describe('kích thước bundle entry', () => {
  it(`toàn bộ chunk tải-ngay gzip ≤ ${EAGER_GZIP_LIMIT} B`, () => {
    const chunks = staticChunkClosure(requireEntry())
    const tong = gzipBytesOf(chunks)
    // eslint-disable-next-line no-console
    console.log(`[bundle] tải-ngay gzip: ${tong} B qua ${chunks.length} chunk (trần ${EAGER_GZIP_LIMIT})`)
    expect(tong).toBeLessThanOrEqual(EAGER_GZIP_LIMIT)
  })

  // Assertion NỘI DUNG, không phải kích thước: gzip nén code lặp rất tốt, nên
  // một thư viện soạn thảo hoàn chỉnh có thể lọt vào đường tải đầu tiên mà tổng
  // vẫn dưới trần. Con số một mình không phát hiện được hồi quy KIẾN TRÚC "ai
  // đó vừa import tĩnh một thứ đáng lẽ phải lazy".
  it('không chunk tải-ngay nào chứa BlockNote/ProseMirror', () => {
    const dinhLiu = staticChunkClosure(requireEntry()).filter((name) =>
      /ProseMirror|blockContainer|BlockNoteEditor/.test(
        readFileSync(join(DIST_ASSETS_DIR, name), 'utf8'),
      ),
    )
    expect(dinhLiu).toEqual([])
  })

  // The dubbing app is a media app: its guest chunk must not drag the notes editor in
  // through a static import (appDubIsolation.test.ts is the source-level gate, this is
  // the measure on the real dist).
  it('AppDub chunk static closure has no BlockNote/ProseMirror', () => {
    const goc = readdirSync(DIST_ASSETS_DIR).filter((n) => /^AppDub-.*\.js$/.test(n))
    expect(goc).toHaveLength(1)
    const dinhLiu = staticChunkClosure(goc[0]).filter((name) =>
      /ProseMirror|blockContainer|BlockNoteEditor/.test(
        readFileSync(join(DIST_ASSETS_DIR, name), 'utf8'),
      ),
    )
    expect(dinhLiu).toEqual([])
  })

  // Đồ thị lực là chunk lazy — dấu vết thư viện trong chunk tải-ngay nghĩa là
  // ai đó import tĩnh DoThiCanvas (gate tĩnh doThiChunkIsolation.test.ts bắt
  // trước, đây là lớp đo trên dist thật).
  // three markers are strings minification keeps, read from a real build: three's own
  // error messages ("THREE.WebGLRenderer: …"), the bloom pass's render-target names
  // ("UnrealBloomPass.bright") and the wrapper's displayName. The control below fails if
  // a dependency upgrade drops them, instead of this check passing on nothing.
  const DAU_VET_DO_THI = /force-graph|ForceGraph2D|ForceGraph3D|THREE\.WebGLRenderer|UnrealBloomPass/
  it('không chunk tải-ngay nào chứa react-force-graph hay three', () => {
    const dinhLiu = staticChunkClosure(requireEntry()).filter((name) =>
      DAU_VET_DO_THI.test(readFileSync(join(DIST_ASSETS_DIR, name), 'utf8')),
    )
    expect(dinhLiu).toEqual([])
  })
  it('đối chứng: chunk 3D vẫn mang đủ dấu vết three', () => {
    const chunk3D = readdirSync(DIST_ASSETS_DIR).filter((n) => /^DoThiCanvas3D-.*\.js$/.test(n))
    expect(chunk3D).toHaveLength(1)
    const noiDung = readFileSync(join(DIST_ASSETS_DIR, chunk3D[0]), 'utf8')
    for (const dau of ['ForceGraph3D', 'THREE.WebGLRenderer', 'UnrealBloomPass']) expect(noiDung).toContain(dau)
  })

  // Chunks only the 3D view pulls in: its static closure minus what the eager entry and the
  // lazy DoThiKhongGian chunk already load (3D is reachable only from DoThiKhongGian). Counting
  // the shared chunks made the budget mostly measure other gates' territory.
  // Measured: 188.614 B (the full closure was 479.288 B; 644.908 B before stubbing
  // `three/webgpu`, which three-render-objects imports statically, dragging in the WebGPU
  // backend and node-material system). Limit = measured x 1,10 rounded up to the thousand;
  // edit measure and date together.
  const CHUNK_3D_GZIP_LIMIT = 208_000
  function chunk3D(): string {
    const ten = readdirSync(DIST_ASSETS_DIR).filter((n) => /^DoThiCanvas3D-.*\.js$/.test(n))
    expect(ten).toHaveLength(1)
    return ten[0]
  }
  function chunkRieng3D(): string[] {
    const khongGian = readdirSync(DIST_ASSETS_DIR).filter((n) => /^DoThiKhongGian-.*\.js$/.test(n))
    expect(khongGian).toHaveLength(1)
    const chung = new Set([...staticChunkClosure(requireEntry()), ...staticChunkClosure(khongGian[0])])
    return staticChunkClosure(chunk3D()).filter((n) => !chung.has(n))
  }
  it('chunk 3D không chứa WebGPU (three/webgpu được stub)', () => {
    const dong = staticChunkClosure(chunk3D()).map((n) => readFileSync(join(DIST_ASSETS_DIR, n), 'utf8'))
    // `navigator.gpu` only appears in the real WebGPU backend; the stub's message proves the alias took effect.
    for (const noiDung of dong) expect(noiDung).not.toContain('navigator.gpu')
    expect(dong.some((noiDung) => noiDung.includes('WebGPURenderer is stubbed out of this build'))).toBe(true)
  })
  it(`chunk 3D gzip ≤ ${CHUNK_3D_GZIP_LIMIT} B`, () => {
    const tong = gzipBytesOf(chunkRieng3D())
    // eslint-disable-next-line no-console
    console.log(`[bundle] 3D gzip: ${tong} B (trần ${CHUNK_3D_GZIP_LIMIT})`)
    expect(tong).toBeLessThanOrEqual(CHUNK_3D_GZIP_LIMIT)
  })
})
