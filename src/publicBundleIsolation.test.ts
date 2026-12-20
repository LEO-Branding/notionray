import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { duyet, SPEC_TINH_RE } from './test/doThiImport'

const SRC = path.dirname(fileURLToPath(import.meta.url))

/**
 * Thư mục KHÔNG được xuất hiện trong đồ thị import của entry công khai.
 * Tất cả đều chạm localStorage/IndexedDB/WebSocket của chủ tài khoản.
 */
const CAM = ['collab', 'sync', 'persistence', 'store']

describe('cách ly bundle trang công khai', () => {
  it('entry công khai không chạm tầng sync/persistence/store/collab', () => {
    const goc = path.join(SRC, 'public', 'main-public.tsx')
    const cham = [...duyet(goc)]
      .map((f) => path.relative(SRC, f).replace(/\\/g, '/'))
      .filter((rel) => CAM.some((thuMuc) => rel.startsWith(`${thuMuc}/`)))
    // Thông điệp liệt kê ĐÚNG file vi phạm — người sửa không phải đi mò.
    expect(cham, `Bundle công khai chạm module cấm: ${cham.join(', ')}`).toEqual([])
  })

  it('vẫn thật sự duyệt được đồ thị (kiểm chứng ngược, chống xanh rỗng ruột)', () => {
    const daTham = duyet(path.join(SRC, 'public', 'main-public.tsx'))
    const ten = [...daTham].map((f) => path.basename(f))
    expect(ten).toContain('PublicPage.tsx')
    expect(ten).toContain('Editor.tsx')
  })

  // Tree-shaking KHÔNG cắt qua ranh giới chunk dùng chung: rollup gom phần
  // chung của hai entry vào một chunk (`pageLinkBridge-*.js`, được
  // `modulepreload` trong dist/public.html) và phải giữ nguyên mọi export mà
  // app chính cần — kể cả export trang công khai không bao giờ gọi. Nên "trang
  // công khai không GỌI hàm đó" là chưa đủ; nó phải không NẰM trên đồ thị
  // import của entry công khai.
  it('module chuẩn hoá màu chỉ app chính dùng, không nằm trên đồ thị công khai', () => {
    const ten = [...duyet(path.join(SRC, 'public', 'main-public.tsx'))].map((f) => path.basename(f))
    // Vế đầu chống xanh rỗng ruột: đổi tên `docAccent.ts` mà quên ca này thì vế
    // sau vẫn đạt một cách vô nghĩa.
    expect(ten).toContain('docAccent.ts')
    expect(ten).not.toContain('docAccentChuanHoa.ts')
  })

  // Module đọc localStorage/sessionStorage phải nằm trên đồ thị công khai (vế
  // chống xanh rỗng ruột) mà KHÔNG kéo theo `sync/` — `syncStore.ts` là file nếu
  // lỡ import sẽ lộ ra đầu tiên. Đăng nhập đi qua registry công khai; registry đầy
  // đủ (`dangKy.ts`, kéo cả React của plugin) không được lên đồ thị này.
  it('khoaDangNhap/ManChiaSeRieng/dangKyCongKhai trên đồ thị công khai; syncStore và registry đầy đủ thì không', () => {
    const ten = [...duyet(path.join(SRC, 'public', 'main-public.tsx'))].map((f) => path.basename(f))
    for (const f of ['khoaDangNhap.ts', 'ManChiaSeRieng.tsx', 'dangKyCongKhai.ts']) expect(ten).toContain(f)
    expect(ten).not.toContain('dangKy.ts')
    expect(ten).not.toContain('syncStore.ts')
    expect(ten).not.toContain('publicLinksApi.ts')
  })

  // duyet() không đi theo import.meta.glob, nên phần plugin public.ts mà registry công khai kéo vào
  // chỉ được phép nằm ở chunk lazy ManChiaSeRieng — không bao giờ ở đồ thị tĩnh của entry /p/.
  it('registry công khai chỉ tới được qua chunk lazy ManChiaSeRieng, không tĩnh từ main-public', () => {
    const tenTinh = (goc: string) => [...duyet(goc, SPEC_TINH_RE)].map((f) => path.basename(f))
    const tuEntry = tenTinh(path.join(SRC, 'public', 'main-public.tsx'))
    expect(tuEntry).toContain('PublicPage.tsx')
    expect(tuEntry).not.toContain('ManChiaSeRieng.tsx')
    expect(tuEntry).not.toContain('dangKyCongKhai.ts')
    expect(tenTinh(path.join(SRC, 'public', 'ManChiaSeRieng.tsx'))).toContain('dangKyCongKhai.ts')
  })

  it('public.ts của mọi plugin không chạm sync/persistence/store/collab và không kéo registry đầy đủ', () => {
    const thuMucPlugin = path.join(SRC, 'plugins')
    for (const m of readdirSync(thuMucPlugin, { withFileTypes: true })) {
      const file = path.join(thuMucPlugin, m.name, 'public.ts')
      if (!m.isDirectory() || !existsSync(file)) continue
      const rel = [...duyet(file)].map((f) => path.relative(SRC, f).replace(/\\/g, '/'))
      const cham = rel.filter((r) => CAM.some((thuMuc) => r.startsWith(`${thuMuc}/`)) || r === 'plugins/dangKy.ts')
      expect(cham, `${m.name}/public.ts kéo vào: ${cham.join(', ')}`).toEqual([])
    }
  })
})
