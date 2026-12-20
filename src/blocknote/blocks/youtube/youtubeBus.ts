// src/blocknote/blocks/youtube/youtubeBus.ts
//
// Cầu nối một-nhiều giữa bảng phụ đề và trình phát YouTube, theo
// đúng pattern của `src/ai/aiBus.ts`: state sống ở module scope, không qua
// React context. Hai chiều tách rời:
//   - yêu cầu seek: bảng phụ đề (click hàng) → player.
//   - đoạn đang phát: player/dongBo → highlight hàng trong bảng.
const nguoiNgheSeek = new Set<(ms: number) => void>()
const nguoiNgheDoan = new Set<(i: ChiSoHangSong | null) => void>()

/**
 * Chỉ số vào `docDoanPhuDe(bảng)` / `layChiSoHangHopLe(bảng)` của bảng phụ đề
 * ĐANG có trên trang — không gian chỉ số DUY NHẤT của bus. Hai
 * nguồn phát đều đã ở không gian này: nhịp của `Player` đọc thẳng bảng sống;
 * `dongBo` báo segment của manifest và `Player` quy sang hàng sống bằng
 * `chiSoHangSong` trước khi lên bus. `DubtrackSegment.i` (số hàng đóng băng
 * lúc lồng tiếng) KHÔNG bao giờ được phát thẳng lên đây.
 */
export type ChiSoHangSong = number

export function yeuCauSeek(ms: number): void {
  for (const fn of nguoiNgheSeek) fn(ms)
}

export function onYeuCauSeek(fn: (ms: number) => void): () => void {
  nguoiNgheSeek.add(fn)
  return () => nguoiNgheSeek.delete(fn)
}

export function baoDoanDangPhat(i: ChiSoHangSong | null): void {
  for (const fn of nguoiNgheDoan) fn(i)
}

export function onDoanDangPhat(fn: (i: ChiSoHangSong | null) => void): () => void {
  nguoiNgheDoan.add(fn)
  return () => nguoiNgheDoan.delete(fn)
}
