// Tách riêng để dangKyCongKhai.ts đọc danh sách bật mà không kéo glob index.ts của dangKy.ts vào chunk công khai.
// Đọc env ở mỗi lần gọi (không cache ở module) để test đổi được bằng vi.stubEnv.
export function docIdBat(): string[] {
  const ids: string[] = []
  for (const phan of (import.meta.env.VITE_NOTIONRAY_PLUGINS ?? '').split(',')) {
    const id = phan.trim()
    if (id && !ids.includes(id)) ids.push(id)
  }
  return ids
}
