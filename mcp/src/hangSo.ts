/** Shared between `index.ts` and `login.ts` to avoid a circular import (`index.ts` imports `login.ts`).
 *  There is no default server: the key goes over the wire, so the URL must be an explicit choice. */
export const LOI_THIEU_URL_MCP = 'NOTION_AGENT_URL is required (the base URL of your NotionRay server, e.g. https://notes.example.com)'
export const LOI_THIEU_URL_LOGIN = '--url is required (the base URL of your NotionRay server, e.g. https://notes.example.com), or set NOTION_AGENT_URL'

/** Shared between `docCauHinh` (index.ts) and `docThamSoLogin` (login.ts):
 *  `new URL('http://[::1]:8787').hostname` keeps the brackets, so the
 *  allowlist must include `'[::1]'` alongside the bracket-less `'::1'`. */
export function laHostCucBo(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]'
}

/** Validate + normalize a base URL. Shared by `docCauHinh` (NOTION_AGENT_URL,
 *  used for the Bearer header on every tool call) and `docThamSoLogin` (--url,
 *  used for the device login flow) — both send a key over the wire and both
 *  echo the URL back in error text, so both need the same https/query/userinfo
 *  gates. `nhan` is the name shown in messages (e.g. `NOTION_AGENT_URL` vs
 *  `--url`) so the caller-specific source of the value stays identifiable. */
export function kiemTraBaseUrl(tho: string, nhan: string): { baseUrl: string } | { loi: string } {
  let u: URL
  try { u = new URL(tho) }
  catch { return { loi: `${nhan} không phải URL hợp lệ: ${tho}` } }
  // Key (header Authorization, hoặc key sắp được cấp qua vòng poll của login)
  // đi qua mạng; chỉ nới http cho máy cục bộ (dev chạy server không TLS).
  const cucBo = laHostCucBo(u.hostname)
  if (u.protocol !== 'https:' && !cucBo) {
    return { loi: `${nhan} phải dùng https (key đi qua mạng, http là gửi cleartext): ${tho}` }
  }
  // `goi` (server.ts) và `dangNhap` (login.ts) đều ghép thẳng
  // `${baseUrl}${path}`, nên query/fragment ở base sẽ đẩy phần path thật ra
  // SAU dấu `?` — request đi lạc và trả 404, người đọc lỗi kết luận nhầm
  // nguyên nhân khác.
  if (u.search !== '' || u.hash !== '') {
    return { loi: `${nhan} không được có query hay fragment: ${tho}` }
  }
  // `baseUrl` bị echo nguyên văn trong lỗi (`khong_goi_duoc`, hay thông báo
  // login), nên userinfo trong URL là mật khẩu rò ra text agent/người dùng
  // đọc. Thông báo cố ý KHÔNG in URL.
  if (u.username !== '' || u.password !== '') {
    return { loi: `${nhan} không được chứa user:password@ (giá trị đó sẽ bị echo trong text lỗi) — chỉ dùng scheme://host[:port][/path].` }
  }
  return { baseUrl: tho.replace(/\/+$/, '') }
}
