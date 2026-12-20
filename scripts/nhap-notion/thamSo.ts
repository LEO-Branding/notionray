// Phân tích tham số dòng lệnh cho CLI điều phối năm pha (nhap-notion.ts).

export interface ThamSo {
  nguon: string
  dot: string
  thu: boolean
  gioiHan: number | null
  envFile: string | null
  baseUrl: string
}

export function phanTichThamSo(argv: string[]): ThamSo {
  const lay = (ten: string): string | null => {
    const i = argv.indexOf(ten)
    return i === -1 || i + 1 >= argv.length ? null : argv[i + 1]
  }
  const nguon = lay('--nguon')
  const dot = lay('--dot')
  if (nguon === null) throw new Error('Thiếu --nguon <đường dẫn thư mục export>')
  if (dot === null) throw new Error('Thiếu --dot <tên đợt> — ledger đặt tên theo đợt')
  const gioiHanTho = lay('--gioi-han')
  // `Number('abc')` = NaN, và `mang.slice(0, NaN)` (dùng ở nhap-notion.ts để
  // áp giới hạn) ra MẢNG RỖNG chứ không ném — CLI sẽ chạy 0 trang rồi thoát
  // exit 0 như THÀNH CÔNG, dạng "xanh rỗng ruột" nguy hiểm nhất vì không có
  // gì báo lỗi.
  let gioiHan: number | null = null
  if (gioiHanTho !== null) {
    const so = Number(gioiHanTho)
    if (!Number.isInteger(so) || so <= 0) {
      throw new Error(`--gioi-han phải là số nguyên dương, nhận "${gioiHanTho}"`)
    }
    gioiHan = so
  }
  const baseUrl = lay('--base-url')
  if (baseUrl === null) throw new Error('Thiếu --base-url <URL server>')
  return {
    nguon,
    dot,
    thu: argv.includes('--thu'),
    gioiHan,
    envFile: lay('--env-file'),
    baseUrl,
  }
}
