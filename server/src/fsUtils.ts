import { readFileSync, renameSync, writeFileSync } from 'node:fs'

/**
 * Ghi nguyên tử: ghi file tạm cùng thư mục rồi rename — rename cùng filesystem
 * là atomic trên POSIX, nên state.json không bao giờ nửa vời khi crash giữa chừng.
 */
export function writeFileAtomic(filePath: string, content: string): void {
  const tmp = `${filePath}.tmp`
  writeFileSync(tmp, content, 'utf8')
  renameSync(tmp, filePath)
}

/** null khi file không tồn tại; JSON hỏng thì NÉM — hỏng dữ liệu phải nổi lên. */
export function readJsonFile<T>(filePath: string): T | null {
  let raw: string
  try {
    raw = readFileSync(filePath, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
  return JSON.parse(raw) as T
}
