import type { PluginDaNap, ServerPlugin, XacMinhDangNhap } from './kieu.js'

const ID_HOP_LE = /^[a-z0-9][a-z0-9-]*$/

export function docDanhSachPlugin(env: Record<string, string | undefined>): string[] {
  const tho = env.NOTIONRAY_PLUGINS ?? ''
  const ids: string[] = []
  for (const phan of tho.split(',')) {
    const id = phan.trim()
    if (!id) continue
    if (!ID_HOP_LE.test(id)) throw new Error(`NOTIONRAY_PLUGINS: id plugin không hợp lệ "${id}"`)
    if (!ids.includes(id)) ids.push(id)
  }
  return ids
}

// import() động, đường dẫn tính từ id: build server chỉ phát ra file của thư mục plugin còn có mặt.
const napMacDinh = (id: string) => import(new URL('./' + id + '/index.js', import.meta.url).href) as Promise<{ plugin: ServerPlugin }>

export async function napPlugin(
  ids: string[],
  nap: (id: string) => Promise<{ plugin: ServerPlugin }> = napMacDinh,
): Promise<ServerPlugin[]> {
  const ketQua: ServerPlugin[] = []
  for (const id of ids) {
    let mod: { plugin: ServerPlugin }
    try {
      mod = await nap(id)
    } catch (err) {
      const goc = err instanceof Error ? err.message : String(err)
      throw new Error(`Không nạp được plugin "${id}" (server/src/plugins/${id}): ${goc}`, { cause: err })
    }
    if (mod?.plugin === undefined) {
      throw new Error(`Plugin "${id}" (server/src/plugins/${id}) không có export \`plugin\``)
    }
    if (mod.plugin.id !== id) {
      throw new Error(`Plugin "${id}" (server/src/plugins/${id}) khai báo id "${mod.plugin.id}" lệch tên thư mục`)
    }
    ketQua.push(mod.plugin)
  }
  return ketQua
}

export function khoiTaoPlugin(plugins: ServerPlugin[], env: Record<string, string | undefined>): PluginDaNap[] {
  return plugins.map((plugin) => {
    try {
      return { plugin, cauHinh: plugin.docCauHinh(env) }
    } catch (err) {
      const goc = err instanceof Error ? err.message : String(err)
      throw new Error(`Plugin "${plugin.id}" cấu hình sai: ${goc}`, { cause: err })
    }
  })
}

// Server thiếu plugin đăng nhập vẫn chạy bình thường, chỉ người dùng thấy đăng nhập SSO hỏng (exchange 404):
// dòng log lúc khởi động là dấu vết duy nhất phía máy chủ.
export function thongBaoKhoiDong(ids: string[], coDangNhap: boolean): { canhBao: boolean; dong: string } {
  const tat = '/api/sso/exchange tắt (404), chỉ đăng nhập được bằng API key'
  if (ids.length === 0) return { canhBao: true, dong: `[plugin] NOTIONRAY_PLUGINS trống: không bật plugin nào; ${tat}.` }
  const ds = ids.join(', ')
  if (!coDangNhap) return { canhBao: true, dong: `[plugin] Đã bật: ${ds}; không plugin nào cung cấp đăng nhập, ${tat}.` }
  return { canhBao: false, dong: `[plugin] Đã bật: ${ds}.` }
}

export function chonXacMinhDangNhap(daNap: PluginDaNap[]): XacMinhDangNhap | null {
  const co = daNap.filter((d) => d.plugin.taoXacMinhDangNhap)
  if (co.length === 0) return null
  if (co.length > 1) {
    throw new Error(`Nhiều plugin cùng cung cấp đăng nhập: ${co.map((d) => d.plugin.id).join(', ')}; chỉ bật một`)
  }
  return co[0].plugin.taoXacMinhDangNhap!(co[0].cauHinh)
}
