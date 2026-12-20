export type DichChatId = 'chatgpt' | 'claude' | 'gemini' | 'grok' | 'perplexity'

export interface DichChat {
  id: DichChatId
  ten: string
  trangChu: string
  /** null: the site has no prompt-in-URL parameter, so the card always copies
   *  the prompt and opens the home page. */
  url: ((q: string) => string) | null
}

export const DICH_CHAT: readonly DichChat[] = [
  { id: 'chatgpt', ten: 'ChatGPT', trangChu: 'https://chatgpt.com/', url: (q) => `https://chatgpt.com/?q=${encodeURIComponent(q)}` },
  { id: 'claude', ten: 'Claude', trangChu: 'https://claude.ai/new', url: (q) => `https://claude.ai/new?q=${encodeURIComponent(q)}` },
  { id: 'gemini', ten: 'Gemini', trangChu: 'https://gemini.google.com/app', url: null },
  { id: 'grok', ten: 'Grok', trangChu: 'https://grok.com/', url: (q) => `https://grok.com/?q=${encodeURIComponent(q)}` },
  { id: 'perplexity', ten: 'Perplexity', trangChu: 'https://www.perplexity.ai/', url: (q) => `https://www.perplexity.ai/search?q=${encodeURIComponent(q)}` },
]

/** Above this the target sites truncate or reject the `?q=` value; the card
 *  copies to the clipboard and opens the home page instead. */
export const TRAN_KY_TU_URL = 1500

export const KHOA_DICH = 'kho-prompt.dich'

const MAC_DINH: DichChatId = 'chatgpt'

function laDichId(x: unknown): x is DichChatId {
  return DICH_CHAT.some((d) => d.id === x)
}

export function docDichCuoi(storage: Pick<Storage, 'getItem'>): DichChatId {
  try {
    const v = storage.getItem(KHOA_DICH)
    return laDichId(v) ? v : MAC_DINH
  } catch {
    return MAC_DINH
  }
}

export function ghiDichCuoi(storage: Pick<Storage, 'setItem'>, id: DichChatId): void {
  try {
    storage.setItem(KHOA_DICH, id)
  } catch {
    // Storage disabled: forgetting the preference is the acceptable outcome.
  }
}

export function quyetDinhGui(prompt: string, id: DichChatId): { url: string; chepTruoc: boolean } {
  const dich = DICH_CHAT.find((d) => d.id === id) ?? DICH_CHAT[0]
  if (dich.url === null || prompt.length > TRAN_KY_TU_URL) return { url: dich.trangChu, chepTruoc: true }
  return { url: dich.url(prompt), chepTruoc: false }
}
