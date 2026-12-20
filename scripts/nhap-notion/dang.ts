// Pha 4-5 — gọi API agent. Mọi lượt ghi đi qua đây để retry và trần được áp
// một chỗ duy nhất.

/** Trần markdown của API là 1 MiB BYTE (tiếng Việt có dấu tốn 2-3 byte/ký tự,
 *  nên đếm ký tự là sai). Vượt trần thì API trả 413. */
export const TRAN_MARKDOWN_BYTE = 1024 * 1024

export interface Ledger {
  /** notionId → pageId trên workspace. */
  trang: Record<string, string>
  /** đường dẫn ảnh tuyệt đối → URL trên server. */
  anh: Record<string, string>
  /** notionId của trang đã vá xong link chéo. */
  vaLienKet: string[]
}

export function ledgerRong(): Ledger {
  return { trang: {}, anh: {}, vaLienKet: [] }
}

export interface BodyTaoTrang {
  title: string
  markdown: string
  parentId?: string
  nhan?: string[]
}

export interface DepsDang {
  fetchFn: typeof fetch
  baseUrl: string
  key: string
  /** Tiêm được để test không phải chờ thật. */
  nghi?: (ms: number) => Promise<void>
}

const SO_LAN_THU = 3

function nghiMacDinh(ms: number): Promise<void> {
  return new Promise((giaiQuyet) => setTimeout(giaiQuyet, ms))
}

/**
 * 503 `store_failed` nghĩa là lượt ghi KHÔNG xuống được Postgres — gọi lại an
 * toàn (POST sinh id mới, không để lại trang rác). Mọi mã lỗi khác không thử
 * lại: 400/413 gọi lại vẫn hỏng, 404 nghĩa là cha chưa tồn tại và đó là lỗi
 * thứ tự chứ không phải lỗi tạm thời.
 */
async function goiCoThuLai(
  url: string,
  init: RequestInit,
  deps: DepsDang,
): Promise<unknown> {
  const nghi = deps.nghi ?? nghiMacDinh
  let loiCuoi = ''
  for (let lan = 0; lan < SO_LAN_THU; lan += 1) {
    const res = await deps.fetchFn(url, init)
    if (res.ok) return await res.json()
    const than = (await res.json().catch(() => ({}))) as { error?: string }
    loiCuoi = than.error ?? `HTTP ${res.status}`
    if (res.status !== 503) throw new Error(loiCuoi)
    if (lan < SO_LAN_THU - 1) await nghi(1000 * 2 ** lan)
  }
  throw new Error(loiCuoi)
}

function kiemTran(markdown: string): void {
  const byte = new TextEncoder().encode(markdown).length
  if (byte > TRAN_MARKDOWN_BYTE) {
    throw new Error(`markdown ${byte} byte, quá 1 MiB — API sẽ trả 413`)
  }
}

export async function taoTrang(than: BodyTaoTrang, deps: DepsDang): Promise<string> {
  kiemTran(than.markdown)
  const ketQua = (await goiCoThuLai(
    `${deps.baseUrl}/api/agent/pages`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${deps.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(than),
    },
    deps,
  )) as { id: string }
  return ketQua.id
}

export async function thayNoiDung(pageId: string, markdown: string, deps: DepsDang): Promise<void> {
  kiemTran(markdown)
  await goiCoThuLai(
    `${deps.baseUrl}/api/agent/pages/${pageId}/content`,
    {
      method: 'PUT',
      headers: { Authorization: `Bearer ${deps.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ markdown }),
    },
    deps,
  )
}
