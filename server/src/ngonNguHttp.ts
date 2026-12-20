export type NgonNguHttp = 'vi' | 'en'

/**
 * Chọn ngôn ngữ cho HTML server tự dựng (vỏ /p/, trang 429). Phần header khớp
 * `chonNgonNgu` ở client: có thẻ bắt đầu bằng `vi` (không phân biệt hoa thường,
 * bỏ thẻ `q=0`) thì vi, còn lại en. Khác client: client còn đọc localStorage,
 * server không thấy được nên người đã chọn vi trong app mà trình duyệt là en
 * vẫn nhận vỏ en. Server không import từ src/ nên luật được chép lại; hai bên
 * khớp nhau qua test chẵn lẻ tiêu đề.
 */
export function chonNgonNguHttp(url: URL, acceptLanguage: string | undefined): NgonNguHttp {
  const ep = url.searchParams.get('lang')
  if (ep === 'vi' || ep === 'en') return ep
  if (acceptLanguage === undefined) return 'en'
  for (const phan of acceptLanguage.split(',')) {
    const [tag = '', ...tham] = phan.trim().split(';')
    if (!tag.trim().toLowerCase().startsWith('vi')) continue
    const q = tham.map((p) => /^\s*q\s*=\s*([\d.]+)/i.exec(p)).find((m) => m !== null)
    if (q !== undefined && Number(q[1]) === 0) continue
    return 'vi'
  }
  return 'en'
}
