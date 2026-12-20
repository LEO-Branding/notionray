import { useEffect, useRef, useState } from 'react'
import type * as Y from 'yjs'
import type { CollabDoc } from '../../../collab/docManager'
import { capNhatTieuDeBookmark, coBookmark, listBookmark, themBookmark, xoaBookmark } from '../../../collab/dubBookmark'
import { listPages, renamePageMeta, type PageMeta } from '../../../collab/workspace'
import { livePages } from '../../../utils/pageTree'
import type { ManDub } from './manDub'
import { layOembed } from './oembedApi'
import { tenMacDinhVideo } from './taoVideoDub'
import { useBookmarkDub } from './useBookmarkDub'

const YT_RE = /^[A-Za-z0-9_-]{11}$/

type TieuDeOembed = { tieuDe: string; kenh: string }

/** `xong` settles once the hand-off of the new page settled; it never rejects. */
export type TaoVideo = (
  link: string, videoId: string, giong: string, tuyChon?: { tieuDe?: string; thay?: boolean },
) => { pageId: string; xong: Promise<void> } | null

/** The doc, not a `pages` closure: a page made by another device (or by a tap whose render is pending) counts. */
export function trangSongCuaVideo(doc: Y.Doc, videoId: string): PageMeta | undefined {
  return livePages(listPages(doc)).find((p) => p.videoId === videoId)
}

async function dienTieuDeBookmark(doc: Y.Doc, videoId: string): Promise<void> {
  const kq = await layOembed(videoId)
  if (kq !== null) capNhatTieuDeBookmark(doc, videoId, kq)
}

/** Renames a new video page to its YouTube title, unless the user renamed it while the answer was on its way. */
export async function datTenTuOembed(doc: Y.Doc, pageId: string, videoId: string): Promise<void> {
  const kq = await layOembed(videoId)
  const ten = kq?.tieuDe.trim()
  if (!ten) return
  // Read at answer time: the title the page had when it was created says nothing about a rename since.
  const hienTai = listPages(doc).find((p) => p.id === pageId)
  if (hienTai?.title === tenMacDinhVideo()) renamePageMeta(doc, pageId, ten)
}

interface DepsBookmark {
  workspace: CollabDoc | null
  pages: readonly PageMeta[]
  daNap: boolean
  man: ManDub
  dieuHuong(m: ManDub, tuyChon?: { thay?: boolean }): void
  moVideo(pageId: string): void
  tao: TaoVideo
  giongChon: string | null
  loiThemVideo: string | null
}

/** Bookmark actions of the signed-in `/dubbing` shell: save, toggle, list, the bare `yt` screen, "Lồng tiếng". */
export function useBookmarkHanhDong(d: DepsBookmark) {
  const doc = d.workspace?.doc ?? null
  const bookmarks = useBookmarkDub(doc)

  // Video ids whose dub creation is in flight. The ref is the synchronous guard: two taps land before a
  // render, and `tao` writes the page meta at once while `pages` only catches up on a later render.
  const [dangGui, setDangGui] = useState<ReadonlySet<string>>(new Set())
  const dangGuiRef = useRef(new Set<string>())
  const giai = (videoId: string) => {
    dangGuiRef.current.delete(videoId)
    setDangGui(new Set(dangGuiRef.current))
  }

  const [loiDanhSach, setLoiDanhSach] = useState<string | null>(null)
  useEffect(() => setLoiDanhSach(null), [d.man.man])

  /** `false` when nothing was saved (workspace not open yet, bad id): the caller keeps the link. */
  function luu(videoId: string): boolean {
    // `themBookmark` ignores a bad id silently; checking here keeps the screen and the fetch from following it.
    if (doc === null || !YT_RE.test(videoId)) return false
    // Re-saving keeps a title already known (possibly the user's renamed page title); only an untitled one asks oEmbed.
    const daCoTieuDe = listBookmark(doc).some((b) => b.videoId === videoId && b.tieuDe !== '')
    themBookmark(doc, { videoId, tieuDe: '', taoLuc: Date.now() })
    if (d.man.man !== 'bookmark') d.dieuHuong({ man: 'bookmark' })
    if (!daCoTieuDe) void dienTieuDeBookmark(doc, videoId).catch((e) => console.warn('[dubbing] bookmark title failed', e))
    return true
  }

  function doiLuu(videoId: string, biet: { tieuDe: string; kenh?: string } | null) {
    if (doc === null || !YT_RE.test(videoId)) return
    // Read the doc: a second tap before the re-render must toggle back, not save twice.
    if (coBookmark(doc, videoId)) {
      xoaBookmark(doc, videoId)
      return
    }
    // A page still carrying the template name has no real title yet (created before oEmbed titles, or its answer
    // is pending or failed): treat it as unknown and ask oEmbed, or the bookmark keeps the template name for good.
    const ten = biet?.tieuDe.trim() ?? ''
    const tieuDe = ten !== tenMacDinhVideo() ? ten : ''
    themBookmark(doc, { videoId, tieuDe, ...(tieuDe !== '' && biet?.kenh ? { kenh: biet.kenh } : {}), taoLuc: Date.now() })
    if (tieuDe === '') void dienTieuDeBookmark(doc, videoId).catch((e) => console.warn('[dubbing] bookmark title failed', e))
  }

  function xoa(videoId: string) {
    if (doc !== null) xoaBookmark(doc, videoId)
  }

  /** `thay`: the `yt` screen hands its history entry to the video, which it would redirect to anyway. */
  function longTieng(videoId: string, tieuDe: string | undefined, thay: boolean) {
    if (doc === null || dangGuiRef.current.has(videoId)) return
    const coSan = trangSongCuaVideo(doc, videoId)
    if (coSan !== undefined) {
      if (thay) d.dieuHuong({ man: 'video', pageId: coSan.id }, { thay: true })
      else d.moVideo(coSan.id)
      return
    }
    if (d.giongChon === null || d.loiThemVideo !== null) {
      setLoiDanhSach(d.loiThemVideo)
      return
    }
    dangGuiRef.current.add(videoId)
    setDangGui(new Set(dangGuiRef.current))
    let r: ReturnType<TaoVideo>
    try {
      r = d.tao(`https://www.youtube.com/watch?v=${videoId}`, videoId, d.giongChon, {
        ...(tieuDe ? { tieuDe } : {}), thay,
      })
    } catch (e) {
      // Release first: a throw would otherwise leave the button disabled until remount.
      giai(videoId)
      throw e
    }
    // Once `tao` succeeded the page exists, so a later tap finds it above and opens it.
    if (r === null) giai(videoId)
    else void r.xong.then(() => giai(videoId), () => giai(videoId))
  }

  // The bare-video screen: a video the user already dubbed opens its page instead, once pages are known.
  const ytId = d.man.man === 'yt' ? d.man.videoId : null
  const trangYt = ytId === null ? undefined : d.pages.find((p) => p.videoId === ytId)
  const { daNap, dieuHuong } = d
  const idTrangYt = trangYt?.id
  useEffect(() => {
    if (daNap && idTrangYt !== undefined) dieuHuong({ man: 'video', pageId: idTrangYt }, { thay: true })
  }, [daNap, idTrangYt, dieuHuong])

  const bookmarkYt = ytId === null ? undefined : bookmarks.find((b) => b.videoId === ytId)
  // Display only: the title is not saved unless the user bookmarks the video.
  const [oembedYt, setOembedYt] = useState<{ videoId: string; kq: TieuDeOembed | null } | null>(null)
  const ytRef = useRef<string | null>(null)
  const daHoiRef = useRef<string | null>(null)
  useEffect(() => {
    ytRef.current = ytId
    if (ytId === null) daHoiRef.current = null
  }, [ytId])
  const canTieuDe = ytId !== null && daNap && idTrangYt === undefined && !bookmarkYt?.tieuDe
  useEffect(() => {
    if (ytId === null || !canTieuDe || daHoiRef.current === ytId) return
    daHoiRef.current = ytId
    void layOembed(ytId).then((kq) => {
      // The user may have moved to another video meanwhile; its answer must not land on that screen.
      if (ytRef.current === ytId) setOembedYt({ videoId: ytId, kq })
    })
  }, [ytId, canTieuDe])
  const oembedHienTai = oembedYt !== null && oembedYt.videoId === ytId ? oembedYt.kq : null
  const tieuDeYt: TieuDeOembed | null = bookmarkYt?.tieuDe
    ? { tieuDe: bookmarkYt.tieuDe, kenh: bookmarkYt.kenh ?? '' }
    : oembedHienTai

  const daLuu = (videoId: string | undefined) => videoId !== undefined && bookmarks.some((b) => b.videoId === videoId)

  return {
    bookmarks,
    dangGui,
    loiDanhSach,
    luu,
    doiLuu,
    xoa,
    longTieng,
    daLuu,
    /** `yt` screen: a live page for its video exists (a redirect is due). */
    coTrangYt: trangYt !== undefined,
    tieuDeYt,
  }
}
