/**
 * Tải một chuỗi hoặc blob nhị phân xuống thành file. Ưu tiên Blob URL (data:
 * URI bị Chrome chặn ~2MB trong href — ghi chú gốc ở ErrorBoundary.tsx); rơi
 * về data: URI khi thiếu createObjectURL (jsdom) — nhánh fallback CHỈ đúng cho
 * string (encodeURIComponent trên Blob cho ra "[object Blob]"), nội dung nhị
 * phân trong môi trường đó ném lỗi để caller báo được thất bại thay vì tải ra
 * file rác. ErrorBoundary GIỮ bản nội bộ riêng của nó — cố ý không dùng helper
 * này để đường thoát dữ liệu không phụ thuộc code app.
 */
export function downloadBlob(filename: string, content: BlobPart, mimeType = 'application/json'): void {
  const anchor = document.createElement('a')
  let blobUrl: string | null = null
  if (typeof URL.createObjectURL === 'function') {
    blobUrl = URL.createObjectURL(new Blob([content], { type: mimeType }))
    anchor.href = blobUrl
  } else if (typeof content === 'string') {
    anchor.href = `data:${mimeType};charset=utf-8,${encodeURIComponent(content)}`
  } else {
    throw new Error('This environment cannot download binary files (URL.createObjectURL is missing).')
  }
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  if (blobUrl !== null) {
    // Không revoke ngay: một số trình duyệt hủy download nếu URL chết trước khi
    // bắt đầu ghi. 10s là thừa đủ.
    const url = blobUrl
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
}
