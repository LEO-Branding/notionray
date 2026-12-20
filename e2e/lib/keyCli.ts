// Không import Playwright hay file tương đối: tsconfig.harness.json kiểu hoá file này qua test của project harness.

/** CLI taoKey đọc DATABASE_URL; DB của stack e2e đặt ở E2E_DATABASE_URL để không lẫn với DATABASE_URL của shell chạy test. */
export function envChoTaoKey(env: Record<string, string | undefined>): Record<string, string | undefined> {
  const url = env.E2E_DATABASE_URL
  if (!url) throw new Error('e2e: thiếu E2E_DATABASE_URL — DB của stack e2e, cùng DB server đang dùng (verify.yml, bước Harness verify)')
  return { ...env, DATABASE_URL: url }
}

/** Không in lại stdout: dòng đó có thể là key của người khác. */
export function keyTuStdout(stdout: string, sub: string): string {
  const key = stdout.trim()
  const subThoat = sub.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  if (!new RegExp(`^nk:${subThoat}:[0-9a-f]{64}$`).test(key)) throw new Error(`e2e: taoKey không in ra key của ${sub}`)
  return key
}
