import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * Bắt mọi specifier dạng `from '...'`, `import '...'`, `import('...')`.
 * CỐ Ý đơn giản: đây là kiểm ở tầng NGUỒN, và nguồn của project này là ESM với
 * import tĩnh — không có require() động. Đổi lại nó không hiểu import được
 * dựng bằng biến, và không đi theo import.meta.glob.
 */
export const SPEC_RE = /(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g

/** Như SPEC_RE nhưng bỏ `import('...')`: chỉ những gì vào bundle ngay lượt tải đầu. */
export const SPEC_TINH_RE = /(?:from|import)\s*['"]([^'"]+)['"]/g

const DUOI = ['', '.ts', '.tsx', '/index.ts', '/index.tsx']

export function giaiQuyet(tuFile: string, spec: string): string | null {
  if (!spec.startsWith('.')) return null // package ngoài — không quan tâm
  const base = path.resolve(path.dirname(tuFile), spec)
  for (const d of DUOI) {
    const p = base + d
    if (existsSync(p) && !existsSync(path.join(p, 'package.json'))) {
      try {
        if (readFileSync(p).length >= 0) return p
      } catch { /* là thư mục — thử đuôi tiếp theo */ }
    }
  }
  return null
}

export function duyet(goc: string, re: RegExp = SPEC_RE): Set<string> {
  const daTham = new Set<string>()
  const hangDoi = [goc]
  while (hangDoi.length > 0) {
    const file = hangDoi.pop() as string
    if (daTham.has(file)) continue
    daTham.add(file)
    if (!/\.tsx?$/.test(file)) continue
    const code = readFileSync(file, 'utf8')
    for (const m of code.matchAll(re)) {
      const tiep = giaiQuyet(file, m[1])
      if (tiep !== null) hangDoi.push(tiep)
    }
  }
  return daTham
}
