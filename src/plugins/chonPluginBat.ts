import type { CachDangNhap } from './kieu'

// Cùng luật với server (napPlugin + chonXacMinhDangNhap) để client không lệch server khi cấu hình sai:
// id bật mà module thiếu export `plugin` hay khai id lệch thư mục thì ném, nêu file. Module của plugin
// KHÔNG bật thì không đọc tới, nên một plugin tắt mà hỏng không kéo sập app.
// File không import gì ngoài type: registry công khai (`dangKyCongKhai`) cũng dùng, entry /p/ phải nhẹ.
export function chonPluginBat<T extends { id: string }>(modules: Record<string, { plugin?: T }>, bat: string[]): T[] {
  const ketQua: T[] = []
  for (const [duongDan, mod] of Object.entries(modules)) {
    const thuMuc = /^\.\/([^/]+)\//.exec(duongDan)?.[1]
    if (thuMuc === undefined || !bat.includes(thuMuc)) continue
    const file = `src/plugins/${duongDan.slice(2)}`
    const plugin = mod?.plugin
    if (plugin === undefined) throw new Error(`Plugin "${thuMuc}" (${file}) has no \`plugin\` export`)
    if (plugin.id !== thuMuc) throw new Error(`Plugin "${thuMuc}" (${file}) declares id "${plugin.id}", which does not match its folder name`)
    ketQua.push(plugin)
  }
  return ketQua
}

export function locDangNhap(cach: CachDangNhap | null, khacOrigin: boolean): CachDangNhap | null {
  return cach !== null && cach.kieu === 'chuyen-huong' && khacOrigin ? null : cach
}

export function chonDangNhap(plugins: { id: string; dangNhap?: CachDangNhap }[]): CachDangNhap | null {
  const co = plugins.filter((p) => p.dangNhap)
  if (co.length > 1) {
    throw new Error(`Several plugins provide login: ${co.map((p) => p.id).join(', ')}; enable only one`)
  }
  return co[0]?.dangNhap ?? null
}
