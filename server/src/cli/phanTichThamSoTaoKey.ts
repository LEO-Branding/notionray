const HUONG_DAN = 'Cách dùng: node server/dist/cli/taoKey.js --user <id> [--email <e>] [--admin]  (đọc DATABASE_URL)'

// Tách khỏi taoKey.ts để taoKey.ts chạy main vô điều kiện: so `import.meta.url` với argv[1] hỏng khi khởi động qua symlink (slot preview).
export function phanTichThamSo(argv: string[]): { userId: string; email: string; admin: boolean } | { loi: string } {
  let userId = ''
  let email = ''
  let admin = false
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--admin') admin = true
    else if (a === '--user' || a === '--email') {
      const giaTri = argv[++i] ?? ''
      if (giaTri.startsWith('--')) return { loi: `Giá trị của ${a} không được bắt đầu bằng "--": ${giaTri}\n${HUONG_DAN}` }
      if (a === '--user') userId = giaTri
      else email = giaTri
    } else return { loi: `Tham số lạ: ${a}\n${HUONG_DAN}` }
  }
  if (userId === '') return { loi: `Thiếu --user.\n${HUONG_DAN}` }
  return { userId, email, admin }
}
