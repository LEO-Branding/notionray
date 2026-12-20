import { beforeEach, describe, expect, it, vi } from 'vitest'
import { exportStateAsJson } from './exportStateAsJson'
import { downloadBlob } from './downloadBlob'
import type { AppState } from '../persistence/storage'

vi.mock('./downloadBlob', () => ({ downloadBlob: vi.fn() }))
const downloadBlobMock = vi.mocked(downloadBlob)

// Đây là đường lấy dữ liệu RA KHỎI app khi mọi thứ khác hỏng (nút xuất khẩn
// cấp của SaveFailBanner gọi thẳng hàm này), nhưng nó chưa từng có test riêng —
// chỉ được chạy ké trong test component. Shape file xuất ra là hợp đồng với
// `parseImportedState`: xuất rồi nhập lại phải tròn vòng.
describe('exportStateAsJson', () => {
  beforeEach(() => {
    downloadBlobMock.mockClear()
  })

  const state: AppState = {
    version: 2,
    pages: [{ id: 'p1', title: 'Trang A', blocks: [] }],
    activePageId: 'p1',
  }

  it('xuất đúng ba field persisted, không kèm field thừa của store', () => {
    exportStateAsJson({ ...state, saveStatus: 'saved' } as unknown as AppState)

    expect(downloadBlobMock).toHaveBeenCalledOnce()
    // downloadBlob giờ nhận BlobPart (đường PDF cần Blob) — đường JSON này vẫn
    // luôn truyền string, ép kiểu để JSON.parse.
    expect(JSON.parse(downloadBlobMock.mock.calls[0][1] as string)).toEqual(state)
  })

  // `buildExportState` gom categories vào state và `parseImportedState` đọc
  // được chúng — chỉ mỗi hàm xuất này bỏ quên, nên backup JSON làm rơi toàn bộ
  // phân loại sidebar một cách lặng lẽ. Người dùng chỉ phát hiện lúc khôi phục.
  it('kèm categories khi state có', () => {
    const categories = [{ id: 'c1', name: 'Việc', order: 0 }]

    exportStateAsJson({ ...state, categories })

    expect(JSON.parse(downloadBlobMock.mock.calls[0][1] as string)).toEqual({
      ...state,
      categories,
    })
  })

  it('tên file mang tiền tố và ngày ISO, đuôi .json', () => {
    exportStateAsJson(state)

    expect(downloadBlobMock.mock.calls[0][0]).toMatch(/^notion-test-export-\d{4}-\d{2}-\d{2}\.json$/)
  })

  it('ném tiếp lỗi của downloadBlob (bên gọi cần biết để báo người dùng)', () => {
    downloadBlobMock.mockImplementationOnce(() => {
      throw new Error('không tạo được object URL')
    })

    expect(() => exportStateAsJson(state)).toThrow('không tạo được object URL')
  })
})
