// Pure module, shared with the prompt importer script: the importer and the editor
// must serialise the same model to the same bytes, otherwise a re-import
// cannot recognise its own cards.

// Only pure modules may be imported here: this file sits on the schema graph
// of the PUBLIC bundle, which src/publicBundleIsolation.test.ts keeps clear of
// collab/sync/persistence/store.
import { isSafeBlockUrl } from '../../../lib/safeUrl'
import { t } from '../../../i18n/dich'

export type LoaiPrompt = 'anh' | 'video' | 'chat'

export const CAC_LOAI: readonly LoaiPrompt[] = ['anh', 'video', 'chat']

// Getter: nhãn tra lúc đọc, vì module này nạp trước khi catalog sẵn sàng (xem khoiDongNgonNgu).
export const NHAN_LOAI: Record<LoaiPrompt, string> = {
  get anh() { return t('editor.prompt.loai.anh') },
  get video() { return t('editor.prompt.loai.video') },
  get chat() { return t('editor.prompt.loai.chat') },
}

/**
 * Every thumbnail on the Kho prompt page was generated with this model, and
 * those cards predate the `moHinh` field. Reading the default for a MISSING
 * key (not for '') labels them without rewriting 528 cards on production,
 * while an image card someone explicitly cleared stays unlabelled.
 */
export const MO_HINH_ANH_MAC_DINH = 'Nano Banana 3 Pro'

export interface PromptModel {
  tieuDe: string
  loai: LoaiPrompt
  prompt: string
  /** Thumbnail URL, normally `/api/files/<id>`; '' = no thumbnail. */
  anh: string
  /** Blur placeholder data URI; '' = none. */
  anhMo: string
  /**
   * Tags. `the[0]` is the GROUP: it decides the card's tab in the
   * `promptluoi` grid (`nhomCua` in nhomPrompt.ts) and is the leo-studio
   * feature slug for imported cards; the rest are ratios or formats.
   */
  the: string[]
  /** Provenance key such as `leo-studio/generate-001`; '' = created by hand. */
  nguon: string
  /** Model that generated the thumbnail, e.g. `Nano Banana 3 Pro`; '' = not stated. */
  moHinh: string
}

/** A fresh empty model, arrays included: callers spread `{...base, ...patch}`
 *  and would otherwise share one `the` array across every unparsable card on
 *  the page. */
function rong(): PromptModel {
  return { tieuDe: '', loai: 'anh', prompt: '', anh: '', anhMo: '', the: [], nguon: '', moHinh: '' }
}

function chuoi(x: unknown): string {
  return typeof x === 'string' ? x : ''
}

/**
 * `anh`/`anhMo` go straight into `href`/`src`/`background-image`, and a card's
 * `source` is untrusted: it arrives from an imported JSON backup, a pasted
 * markdown fence or the agent API. Same allowlist as imported block URLs —
 * see src/lib/safeUrl.ts. Rejected values become '' (= no thumbnail) rather
 * than a broken link.
 */
function urlAnToan(x: unknown): string {
  const v = chuoi(x)
  return isSafeBlockUrl(v) ? v : ''
}

/**
 * `hopLe` is false when `source` is not a JSON object — including `''`, the
 * value a freshly inserted block carries. The editor needs the distinction:
 * committing a field over text it could not parse would replace the raw
 * (rescuable) content with an empty card on the first blur.
 */
export function docPromptAnToan(source: string): { model: PromptModel; hopLe: boolean } {
  let raw: unknown
  try {
    raw = JSON.parse(source)
  } catch {
    return { model: rong(), hopLe: false }
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { model: rong(), hopLe: false }
  const r = raw as Record<string, unknown>
  const loai = (CAC_LOAI as readonly string[]).includes(chuoi(r.loai)) ? (r.loai as LoaiPrompt) : 'anh'
  const the = Array.isArray(r.the) ? r.the.filter((t): t is string => typeof t === 'string') : []
  const anh = urlAnToan(r.anh)
  const moHinh = 'moHinh' in r ? chuoi(r.moHinh) : loai === 'anh' && anh !== '' ? MO_HINH_ANH_MAC_DINH : ''
  return {
    model: {
      tieuDe: chuoi(r.tieuDe), loai, prompt: chuoi(r.prompt),
      anh, anhMo: urlAnToan(r.anhMo), the, nguon: chuoi(r.nguon), moHinh,
    },
    hopLe: true,
  }
}

export function docPrompt(source: string): PromptModel {
  return docPromptAnToan(source).model
}

/** Key order is fixed on purpose — see the module comment. */
export function ghiPrompt(m: PromptModel): string {
  return JSON.stringify({
    tieuDe: m.tieuDe, loai: m.loai, prompt: m.prompt, anh: m.anh, anhMo: m.anhMo, the: m.the, nguon: m.nguon, moHinh: m.moHinh,
  })
}
