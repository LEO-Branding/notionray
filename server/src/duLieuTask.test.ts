import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { docVideoId, GIONG_OPENAI, kiemTask, laGiongMienPhi, LOAI_TASK, TRAN_DU_LIEU_BYTES } from './duLieuTask.js'

/**
 * Bảng ca DÙNG CHUNG với `src/blocknote/blocks/youtube/youtubeUrl.test.ts` —
 * xem docblock ở file đó cho lý do đầy đủ. Tóm tắt: `docVideoId` có hai bản
 * cài đặt vì hai bên ở hai tsconfig, nên bảng ca phải là MỘT file; đọc bằng
 * `fs` để không mở một cạnh import chéo.
 */
const CA = JSON.parse(
  readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '../../tools/fixtures/youtube-url-cases.json'),
    'utf8',
  ),
) as [string, string | null][]

/**
 * `GIONG_OPENAI` được chép tay ở đây VÀ ở
 * `src/blocknote/blocks/youtube/youtubeModel.ts` (hai tsconfig, không import
 * chéo được), nên danh sách này cần fixture để khoá hai bản lại với nhau. Dùng fixture
 * JSON đọc bằng `fs`, cùng khuôn `youtube-url-cases.json` ở trên, để cả hai
 * test (server này + `youtubeModel.test.ts`) khẳng định against MỘT nguồn.
 */
const GIONG_OPENAI_CA = JSON.parse(
  readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '../../tools/fixtures/giong-openai.json'),
    'utf8',
  ),
) as string[]

/**
 * Thân `POST /api/agent/tasks` mà client gửi — `src/ai/taskApi.test.ts` khẳng
 * định mỗi mẫu là MỘT `YeuCauTask` hợp lệ về kiểu, còn ở đây `kiemTask` phải
 * nhận đủ và trả đúng `duLieu` đó. Kiểu hai bên không import chéo được (hai
 * tsconfig), nên đây là chỗ duy nhất `KetQuaKiemTask` ⇄ `YeuCauTask` bị khoá.
 */
const MAU_YEU_CAU = JSON.parse(
  readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '../../tools/fixtures/task-requests.json'),
    'utf8',
  ),
) as { loai: string; pageId: string; prompt?: string; duLieu?: Record<string, unknown> }[]

describe('docVideoId', () => {
  it.each(CA)('%s → %s', (url, id) => expect(docVideoId(url)).toBe(id))
})

describe('kiemTask', () => {
  it('viet_bai: prompt bắt buộc, duLieu bị bỏ', () => {
    expect(kiemTask({ loai: 'viet_bai', prompt: 'x', duLieu: { a: 1 } }, 100)).toEqual({ loai: 'viet_bai', prompt: 'x', duLieu: null })
    expect(kiemTask({ loai: 'viet_bai', prompt: '', duLieu: undefined }, 100)).toBeNull()
    expect(kiemTask({ loai: 'viet_bai', prompt: 'x'.repeat(101), duLieu: undefined }, 100)).toBeNull()
  })
  it('phu_de: url hợp lệ và videoId khớp url; url lưu lại được CHUẨN HOÁ về watch?v=<id>', () => {
    const nhap = { url: 'https://youtu.be/dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ' }
    expect(kiemTask({ loai: 'phu_de', prompt: undefined, duLieu: nhap }, 100))
      .toEqual({ loai: 'phu_de', prompt: '', duLieu: { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ' } })
    expect(kiemTask({ loai: 'phu_de', prompt: undefined, duLieu: { ...nhap, videoId: 'AAAAAAAAAAA' } }, 100)).toBeNull()
    expect(kiemTask({ loai: 'phu_de', prompt: undefined, duLieu: { url: 'https://x.com', videoId: 'dQw4w9WgXcQ' } }, 100)).toBeNull()
    expect(kiemTask({ loai: 'phu_de', prompt: undefined, duLieu: null }, 100)).toBeNull()
  })
  it('long_tieng: videoId 11 ký tự, giong trong GIONG_OPENAI, trường lạ bị loại', () => {
    expect(kiemTask({ loai: 'long_tieng', prompt: undefined, duLieu: { videoId: 'dQw4w9WgXcQ', giong: 'alloy', la: 1 } }, 100))
      .toEqual({ loai: 'long_tieng', prompt: '', duLieu: { videoId: 'dQw4w9WgXcQ', giong: 'alloy' } })
    expect(kiemTask({ loai: 'long_tieng', prompt: undefined, duLieu: { videoId: 'dQw4w9WgXcQ', giong: 'robot' } }, 100)).toBeNull()
  })
  it('long_tieng: giong local: đúng hình dạng được nhận, sai thì null', () => {
    expect(kiemTask({ loai: 'long_tieng', prompt: undefined, duLieu: { videoId: 'dQw4w9WgXcQ', giong: 'local:mai-anh-7f3k' } }, 100))
      .toEqual({ loai: 'long_tieng', prompt: '', duLieu: { videoId: 'dQw4w9WgXcQ', giong: 'local:mai-anh-7f3k' } })
    expect(kiemTask({ loai: 'long_tieng', prompt: undefined, duLieu: { videoId: 'dQw4w9WgXcQ', giong: 'local:Bad Id' } }, 100)).toBeNull()
  })
  it('long_tieng: giọng ngừng hỗ trợ (từng là giọng CapCut) bị từ chối như mọi giọng lạ', () => {
    for (const giong of ['BV421_vivn_streaming', 'Nhỏ Ngọt Ngào']) {
      expect(kiemTask({ loai: 'long_tieng', prompt: undefined, duLieu: { videoId: 'dQw4w9WgXcQ', giong } }, 100)).toBeNull()
    }
  })
  it('laGiongMienPhi: chỉ id local; OpenAI và giọng lạ thì không', () => {
    expect(laGiongMienPhi('local:mai-anh-7f3k')).toBe(true)
    expect(laGiongMienPhi('alloy')).toBe(false)
    expect(laGiongMienPhi('BV421_vivn_streaming')).toBe(false)
  })
  it('GIONG_OPENAI của server ≡ fixture dùng chung với client (youtubeModel.test.ts)', () => {
    expect([...GIONG_OPENAI]).toEqual(GIONG_OPENAI_CA)
  })
  it('loai lạ hoặc duLieu quá 4 KB → null', () => {
    expect(kiemTask({ loai: 'khac', prompt: 'x', duLieu: undefined }, 100)).toBeNull()
    expect(kiemTask({ loai: 'phu_de', prompt: undefined, duLieu: { url: 'https://youtu.be/dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ', pad: 'x'.repeat(5000) } }, 100)).toBeNull()
  })
  // Khoá mốc biên THẬT của TRAN_DU_LIEU_BYTES (4096 qua, 4097 rớt) để một lần đổi hằng số vô tình lệch 1 byte
  // cũng đỏ. `pad` là field lạ, bị kiemTask loại khỏi kết quả nhưng vẫn tính
  // vào Buffer.byteLength(JSON.stringify(duLieu)) vì kiểm tra chạy TRÊN duLieu
  // thô, trước khi tách field theo loai.
  it('duLieu đúng TRAN_DU_LIEU_BYTES (4096 byte) → còn hợp lệ; 4097 → null', () => {
    expect(TRAN_DU_LIEU_BYTES).toBe(4096)
    const goc = { videoId: 'dQw4w9WgXcQ', giong: 'alloy', pad: '' }
    const nen = Buffer.byteLength(JSON.stringify(goc))
    const duLieuCoKichThuoc = (bytes: number) => ({ ...goc, pad: 'x'.repeat(bytes - nen) })
    expect(Buffer.byteLength(JSON.stringify(duLieuCoKichThuoc(TRAN_DU_LIEU_BYTES)))).toBe(TRAN_DU_LIEU_BYTES)
    expect(kiemTask({ loai: 'long_tieng', prompt: undefined, duLieu: duLieuCoKichThuoc(TRAN_DU_LIEU_BYTES) }, 100)).not.toBeNull()
    expect(Buffer.byteLength(JSON.stringify(duLieuCoKichThuoc(TRAN_DU_LIEU_BYTES + 1)))).toBe(TRAN_DU_LIEU_BYTES + 1)
    expect(kiemTask({ loai: 'long_tieng', prompt: undefined, duLieu: duLieuCoKichThuoc(TRAN_DU_LIEU_BYTES + 1) }, 100)).toBeNull()
  })
  it('fixture task-requests.json phủ mọi LOAI_TASK', () => {
    expect([...new Set(MAU_YEU_CAU.map((m) => m.loai))].sort()).toEqual([...LOAI_TASK].sort())
  })
  it.each(MAU_YEU_CAU)('thân client $loai ($duLieu) → kiemTask nhận, duLieu giữ nguyên', (mau) => {
    const kq = kiemTask({ loai: mau.loai, prompt: mau.prompt, duLieu: mau.duLieu }, 100)
    expect(kq).not.toBeNull()
    expect(kq?.loai).toBe(mau.loai)
    expect(kq?.duLieu).toEqual(mau.duLieu ?? null)
    if (mau.prompt !== undefined) expect(kq?.prompt).toBe(mau.prompt)
  })
})

describe('kiemTask phu_de longTiengSau', () => {
  const url = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
  const base = { loai: 'phu_de', prompt: '' }
  it('keeps a valid voice', () => {
    expect(kiemTask({ ...base, duLieu: { url, videoId: 'dQw4w9WgXcQ', longTiengSau: { giong: 'alloy' } } }, 1000))
      .toEqual({ loai: 'phu_de', prompt: '', duLieu: { url, videoId: 'dQw4w9WgXcQ', longTiengSau: { giong: 'alloy' } } })
  })
  it('accepts a local: voice by shape', () => {
    expect(kiemTask({ ...base, duLieu: { url, videoId: 'dQw4w9WgXcQ', longTiengSau: { giong: 'local:x' } } }, 1000)?.duLieu)
      .toMatchObject({ longTiengSau: { giong: 'local:x' } })
  })
  it.each([[{ giong: 'khong-co' }], [{ giong: 1 }], [{}], [{ giong: 'BV421_vivn_streaming' }], ['alloy'], [null]])('rejects %j', (longTiengSau) => {
    expect(kiemTask({ ...base, duLieu: { url, videoId: 'dQw4w9WgXcQ', longTiengSau } }, 1000)).toBeNull()
  })
  it('absent stays absent', () => {
    expect(kiemTask({ ...base, duLieu: { url, videoId: 'dQw4w9WgXcQ' } }, 1000)?.duLieu).toEqual({ url, videoId: 'dQw4w9WgXcQ' })
  })
})
