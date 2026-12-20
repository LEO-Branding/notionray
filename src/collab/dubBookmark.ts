// Saved YouTube links of /dubbing, kept in the user's workspace Y.Doc so they
// sync across devices. Must import only `yjs`: the file may end up on the
// workspace/agent import graph, which must not pull in app code.
//
// One Y.Map entry per videoId, written with a single `set` of a plain object,
// so concurrent writes are last-writer-wins per key and a remove cannot be
// half-applied.
import * as Y from 'yjs'

export interface DubBookmark {
  videoId: string
  tieuDe: string
  kenh?: string
  taoLuc: number
}

const TEN_MAP = 'dubBookmark'
const TRAN_TIEU_DE = 300
const TRAN_KENH = 200
const RE_VIDEO_ID = /^[A-Za-z0-9_-]{11}$/

function mapBookmark(doc: Y.Doc): Y.Map<unknown> {
  return doc.getMap(TEN_MAP)
}

/** Lenient reader: a corrupt entry (written by another client or version) is
 *  dropped, never repaired, so one bad key cannot break the whole list. */
function docMuc(key: string, v: unknown): DubBookmark | null {
  if (typeof v !== 'object' || v === null) return null
  const r = v as Record<string, unknown>
  if (r.videoId !== key || !RE_VIDEO_ID.test(key)) return null
  if (typeof r.taoLuc !== 'number' || !Number.isFinite(r.taoLuc)) return null
  const tieuDe = typeof r.tieuDe === 'string' ? r.tieuDe.slice(0, TRAN_TIEU_DE) : ''
  const ra: DubBookmark = { videoId: key, tieuDe, taoLuc: r.taoLuc }
  if (typeof r.kenh === 'string' && r.kenh !== '') ra.kenh = r.kenh.slice(0, TRAN_KENH)
  return ra
}

export function listBookmark(doc: Y.Doc): DubBookmark[] {
  const ra: DubBookmark[] = []
  for (const [k, v] of mapBookmark(doc)) {
    const m = docMuc(k, v)
    if (m) ra.push(m)
  }
  return ra.sort((a, b) => b.taoLuc - a.taoLuc || (a.videoId < b.videoId ? -1 : a.videoId > b.videoId ? 1 : 0))
}

export function coBookmark(doc: Y.Doc, videoId: string): boolean {
  return docMuc(videoId, mapBookmark(doc).get(videoId)) !== null
}

function ghi(doc: Y.Doc, m: DubBookmark): void {
  const v: DubBookmark = { videoId: m.videoId, tieuDe: m.tieuDe.slice(0, TRAN_TIEU_DE), taoLuc: m.taoLuc }
  if (m.kenh) v.kenh = m.kenh.slice(0, TRAN_KENH)
  mapBookmark(doc).set(m.videoId, v)
}

export function themBookmark(doc: Y.Doc, b: DubBookmark): void {
  if (!RE_VIDEO_ID.test(b.videoId)) return
  const cu = docMuc(b.videoId, mapBookmark(doc).get(b.videoId))
  if (!cu) {
    ghi(doc, b)
    return
  }
  // Re-saving keeps the original taoLuc; an empty title/channel never wipes a known one.
  ghi(doc, {
    videoId: cu.videoId,
    taoLuc: cu.taoLuc,
    tieuDe: b.tieuDe !== '' ? b.tieuDe : cu.tieuDe,
    kenh: b.kenh ? b.kenh : cu.kenh,
  })
}

/** Does nothing for an absent id: a late oEmbed answer must not bring back a
 *  bookmark the user already removed. */
export function capNhatTieuDeBookmark(doc: Y.Doc, videoId: string, t: { tieuDe: string; kenh: string }): void {
  if (t.tieuDe === '') return
  const cu = docMuc(videoId, mapBookmark(doc).get(videoId))
  if (!cu) return
  ghi(doc, { ...cu, tieuDe: t.tieuDe, kenh: t.kenh !== '' ? t.kenh : cu.kenh })
}

// A concurrent set from another device (e.g. a late title update) wins over a delete under Yjs map LWW,
// so a removed bookmark can come back across devices; the local guard in capNhatTieuDeBookmark only covers this device.
export function xoaBookmark(doc: Y.Doc, videoId: string): void {
  mapBookmark(doc).delete(videoId)
}

export function observeBookmark(doc: Y.Doc, cb: () => void): () => void {
  const map = mapBookmark(doc)
  const h = () => cb()
  map.observe(h)
  return () => map.unobserve(h)
}
