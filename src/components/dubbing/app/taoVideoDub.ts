import type * as Y from 'yjs'
import type { PartialBlock } from '../../../blocknote/schema'
import { LoiAi } from '../../../ai/goiAiStream'
import { thongDiepLoiTask } from '../../../ai/taskApi'
import { cauChamTranTrang } from '../../../appShell/useCheDoDub'
import { t } from '../../../i18n/dich'
import { ghiNguonYoutube } from '../../../blocknote/blocks/youtube/youtubeModel'
import type { CollabDoc } from '../../../collab/docManager'
import { upsertPageMeta, type PageMeta } from '../../../collab/workspace'
import type { ThongTinNguoiDung } from '../../../sync/nguoiDungStore'
import { getTemplate } from '../../../templates/registry'

export interface DepsTaoVideo {
  workspace: CollabDoc
  pages: readonly PageMeta[]
  nguoiDung: ThongTinNguoiDung | null
  moDoc(name: string): CollabDoc
  choGhiLenMayChu(h: readonly CollabDoc[], ms: number): Promise<boolean>
  // Injected so this module never statically reaches `collab/conversion` (keeps it out of the dub bundle).
  ghiThan(fragment: Y.XmlFragment, blocks: PartialBlock[]): Promise<void>
  guiPhuDe(pageId: string, url: string, videoId: string, giong: string): Promise<{ id: string; longTiengSau: boolean }>
  taoId(): string
  bayGio(): string
}

/** `loai` names the task `taskId` belongs to; absent means the subtitle task that starts a page. */
export type KetQuaGuiVideo =
  | { ket: 'dang_chay'; taskId: string; loai?: 'phu_de' | 'long_tieng' }
  | { ket: 'may_chu_cu'; taskId: string }
  | { ket: 'chua_dong_bo' }
  | { ket: 'loi'; ma: string | null; thongBao: string }

export const HAN_GHI_MAY_CHU_MS = 10_000

export function choTai(p: Promise<void>, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const h = setTimeout(() => resolve(false), ms)
    void p.then(() => {
      clearTimeout(h)
      resolve(true)
    })
  })
}

/** A page that never got its body (the load timed out first) gets the youtube block; a page with one is left alone. */
export async function ghiKhoiYoutubeNeuRong(
  ghiThan: DepsTaoVideo['ghiThan'], trang: CollabDoc, y: { url: string; videoId: string },
): Promise<void> {
  const frag = trang.doc.getXmlFragment('document-store')
  // The page id is fresh, so only local state can already hold a body; never add a second root blockGroup to it.
  if (frag.length > 0) return
  await ghiThan(frag, [{ type: 'youtube', props: { source: ghiNguonYoutube({ url: y.url, videoId: y.videoId }) } }])
}

async function chay(
  deps: DepsTaoVideo, trang: CollabDoc, id: string, y: { url: string; videoId: string; giong: string },
): Promise<KetQuaGuiVideo> {
  try {
    const hanChot = Date.now() + HAN_GHI_MAY_CHU_MS
    // `whenLoaded` never rejects and has no bound of its own; load and ack share one deadline.
    if (!(await choTai(trang.whenLoaded, HAN_GHI_MAY_CHU_MS))) return { ket: 'chua_dong_bo' }
    await ghiKhoiYoutubeNeuRong(deps.ghiThan, trang, y)
    // The POST 404s on a page the server has not seen, and `/xong` would append into a second root group.
    if (!(await deps.choGhiLenMayChu([deps.workspace, trang], Math.max(0, hanChot - Date.now())))) return { ket: 'chua_dong_bo' }
    const t = await deps.guiPhuDe(id, y.url, y.videoId, y.giong)
    return { ket: t.longTiengSau ? 'dang_chay' : 'may_chu_cu', taskId: t.id }
  } catch (e) {
    if (e instanceof LoiAi) {
      return { ket: 'loi', ma: e.ma, thongBao: e.ma !== null ? thongDiepLoiTask(e.ma) : e.thongBao }
    }
    console.error('[dubbing]', e)
    return { ket: 'loi', ma: null, thongBao: t('khung.dub.khongTaoVideo') }
  } finally {
    trang.release()
  }
}

/** Title a video page gets when no better one is known; the shell renames only a page that still carries it. */
export function tenMacDinhVideo(): string {
  return getTemplate('learn')?.name ?? t('khung.trang.tieuDeMoi')
}

export function taoVideoDub(
  deps: DepsTaoVideo, y: { url: string; videoId: string; giong: string; tieuDe?: string },
): { ok: true; pageId: string; xong: Promise<KetQuaGuiVideo> } | { ok: false; thongBao: string } {
  const nd = deps.nguoiDung
  if (nd !== null && nd.role !== 'admin' && nd.daDung.trang >= nd.tran.trang) {
    return { ok: false, thongBao: cauChamTranTrang(nd.tran.trang) }
  }
  const mau = getTemplate('learn')
  const id = deps.taoId()
  upsertPageMeta(deps.workspace.doc, {
    id,
    title: y.tieuDe?.trim() || tenMacDinhVideo(),
    order: deps.pages.filter((p) => p.parentId === undefined).length,
    createdAt: deps.bayGio(),
    ...(mau !== undefined ? { icon: mau.icon } : {}),
    ...(mau?.layout !== undefined ? { layout: mau.layout } : {}),
    nhan: ['learn'],
    videoId: y.videoId,
  })
  const trang = deps.moDoc(`page:${id}`)
  return { ok: true, pageId: id, xong: chay(deps, trang, id, y) }
}
