import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as Y from 'yjs'
import { openDoc, waitProviderSynced } from '../../../collab/docManager'
import type { PageMeta } from '../../../collab/workspace'
import { layTasksTrang, theoDoiTaskAi, thongDiepLoiTask } from '../../../ai/taskApi'
import type { TaskTrang } from '../../../ai/taskTrang'
import { useBanPhat } from '../../../blocknote/blocks/youtube/useBanPhat'
import {
  docDoanPhuDe, KHONG_DOAN, layHang, timDuLieu, type BlockLike, type DoanPhuDe,
} from '../../../blocknote/blocks/youtube/timDuLieu'
import { docNguonYoutube, type Dubtrack } from '../../../blocknote/blocks/youtube/youtubeModel'
import type { BanLongTieng } from '../../../blocknote/blocks/youtube/Player'
import { cacBanLongTieng, type GiongChon } from '../giongDub'
import { t } from '../../../i18n/dich'

export type NguonVideo = { loai: 'trang'; pageId: string }
export type LyDoKhongMo = 'rong_sau_dong_bo' | 'het_gio' | 'loi_doc'
export type TrangThaiTaskVideo =
  | { loai: 'khong' }
  | { loai: 'phu_de' }
  | { loai: 'long_tieng'; tienDo: { xong: number; tong: number } | null }
  | { loai: 'loi'; loaiTask: 'phu_de' | 'long_tieng'; ma: string | null; thongBao: string }

export interface DuLieuVideo {
  dangTai: boolean
  loi: 'khong_mo_duoc' | 'khong_co_video' | null
  /**
   * Why `loi` is `khong_mo_duoc`. Only `rong_sau_dong_bo` proves the page body is empty (the provider synced
   * and there is still nothing); a timeout or a failed read says nothing about what the page holds.
   */
  lyDoLoi: LyDoKhongMo | null
  videoId: string | null
  tieuDe: string
  kenh?: string
  doan: readonly DoanPhuDe[] | null
  cacBan: readonly BanLongTieng[]
  dubtrackPhat: Dubtrack | null
  dangSinh: boolean
  /** Partial manifest of the dub being generated, even while another voice is selected. */
  dubtrackDangSinh: Dubtrack | null
  trangThaiTask: TrangThaiTaskVideo
  /** Id of the newest phu_de / long_tieng row; null while there is none. */
  idTaskMoiNhat: string | null
  /** Ids of every row the last read returned. */
  idCacTask: readonly string[]
  /** The first task read of this page has landed. */
  daDocTask: boolean
  /** The task list could not be read several times in a row: progress and failures are invisible until a retry works. */
  matKetNoiTask: boolean
  chonBan(giong: string): void
  lamMoiTask(): void
}

export const HAN_TAI_TRANG_MS = 15_000
/** Câu chung khi task lỗi mà server không trả mã. */
export const copyLoiChung = () => t('khung.dub.loiChung')
export const NHIP_POLL_TASK_MS = 5_000
const TRE_DOC_LAI_MS = 300
const TRAN_HONG_DOC_TASK = 3

interface TrangDoc {
  videoId: string
  doan: readonly DoanPhuDe[] | null
  dubtracks: readonly Dubtrack[]
}
type KetQuaDoc = { loi: 'khong_mo_duoc'; ly: LyDoKhongMo } | { loi: 'khong_co_video' } | { loi: null; trang: TrangDoc }

const KHONG_DUBTRACK: readonly Dubtrack[] = []
const KHONG_TASK: readonly TaskTrang[] = []

function khoaGiong(pageId: string): string {
  return `dub.giong.${pageId}`
}

function docGiongDaChon(pageId: string): string | null {
  try {
    return localStorage.getItem(khoaGiong(pageId))
  } catch {
    return null
  }
}

function docTrang(blocks: readonly BlockLike[]): TrangDoc | null {
  for (const b of blocks) {
    const source = b.props?.source
    if (b.type !== 'youtube' || typeof source !== 'string') continue
    const nguon = docNguonYoutube(source)
    if (nguon === null) continue
    const { bangId, dubtracks } = timDuLieu(blocks, b.id, nguon.videoId)
    const bang = bangId === null ? undefined : blocks.find((x) => x.id === bangId)
    return {
      videoId: nguon.videoId,
      doan: bang === undefined ? null : docDoanPhuDe(layHang(bang.content)),
      dubtracks,
    }
  }
  return null
}

/**
 * Reads a page for the media app without mounting the editor. The live fragment is never converted:
 * y-prosemirror deletes (and syncs the deletion of) elements this build cannot render, so every read
 * converts a scratch copy, and nothing here writes the page doc.
 */
export function useDuLieuVideo(
  nguon: NguonVideo,
  ngoai: { trang: PageMeta | null; daNapTrang: boolean; giongLocal: readonly GiongChon[] },
): DuLieuVideo {
  const { pageId } = nguon
  // State is tagged with its page so a switch in place never shows (or acts on) the previous page's data
  // for the render before the effects reset.
  const [ketDe, setKetDe] = useState<{ pageId: string; ket: KetQuaDoc | null }>({ pageId, ket: null })
  const [tasksDe, setTasksDe] = useState<{ pageId: string; ds: readonly TaskTrang[]; da: boolean }>({ pageId, ds: [], da: false })
  const ket = ketDe.pageId === pageId ? ketDe.ket : null
  const tasks = tasksDe.pageId === pageId ? tasksDe.ds : KHONG_TASK
  const daDocTask = tasksDe.pageId === pageId && tasksDe.da
  const setKet = useCallback((k: KetQuaDoc | null) => setKetDe({ pageId, ket: k }), [pageId])
  const setTasks = useCallback((ds: readonly TaskTrang[]) => setTasksDe({ pageId, ds, da: true }), [pageId])
  const [lanLamMoi, setLanLamMoi] = useState(0)
  const [giongDau] = useState(() => docGiongDaChon(pageId))

  useEffect(() => {
    let daThao = false
    setKet(null)
    const h = openDoc(`page:${pageId}`)
    // An empty fragment only means "not loaded yet"; it becomes "no data" after IndexedDB and the
    // provider both reported in.
    let daChot = false
    let daDongBo = false
    let hen: ReturnType<typeof setTimeout> | undefined
    let lanDoc = 0

    const doc = async (): Promise<void> => {
      const lan = ++lanDoc
      const truc = h.doc.getXmlFragment('document-store')
      if (truc.length === 0) {
        if (daChot) setKet({ loi: 'khong_mo_duoc', ly: daDongBo ? 'rong_sau_dong_bo' : 'het_gio' })
        return
      }
      const tam = new Y.Doc()
      let blocks: BlockLike[]
      try {
        Y.applyUpdate(tam, Y.encodeStateAsUpdate(h.doc))
        const { fragmentToBlocks } = await import('../../../collab/conversion')
        blocks = fragmentToBlocks(tam.getXmlFragment('document-store')) as unknown as BlockLike[]
      } catch (loi) {
        console.error('[dubbing] Could not read the page', loi)
        if (daChot && !daThao && lan === lanDoc) setKet({ loi: 'khong_mo_duoc', ly: 'loi_doc' })
        return
      } finally {
        tam.destroy()
      }
      if (daThao || lan !== lanDoc) return
      const trang = docTrang(blocks)
      if (trang !== null) setKet({ loi: null, trang })
      // A youtube block may still be on its way until the provider has synced.
      else if (daChot) setKet({ loi: 'khong_co_video' })
    }

    const len = (): void => {
      clearTimeout(hen)
      hen = setTimeout(() => void doc(), TRE_DOC_LAI_MS)
    }
    h.doc.on('update', len)

    void (async () => {
      await h.whenLoaded
      if (daThao) return
      await doc()
      const dongBo = await waitProviderSynced(h, HAN_TAI_TRANG_MS)
      if (daThao) return
      daDongBo = dongBo
      daChot = true
      await doc()
    })()

    return () => {
      daThao = true
      clearTimeout(hen)
      h.doc.off('update', len)
      h.release()
    }
  }, [pageId, setKet])

  const trang = ket !== null && ket.loi === null ? ket.trang : null
  const dubtracks = trang?.dubtracks ?? KHONG_DUBTRACK
  const macDinh = dubtracks.at(-1) ?? null
  const doan = trang?.doan ?? null
  const ban = useBanPhat(dubtracks, macDinh, doan ?? KHONG_DOAN, giongDau)
  const { nhanTam, xongTam, boTam, chonBan: chonBanPhat } = ban

  const lamMoiTask = useCallback(() => setLanLamMoi((n) => n + 1), [])

  // `tasks` is newest first; the media app only reports the two kinds it triggers.
  const task = useMemo(() => tasks.find((t) => t.loai === 'phu_de' || t.loai === 'long_tieng') ?? null, [tasks])
  const idCacTask = useMemo(() => tasks.map((t) => t.id), [tasks])
  const song = task !== null && (task.trangThai === 'cho' || task.trangThai === 'dang_chay')
  const idLongTiengSong = song && task.loai === 'long_tieng' ? task.id : null

  // Holds the page id that has given up reading its tasks; a switch in place never shows the old page's flag.
  const [matKetNoiDe, setMatKetNoiDe] = useState<string | null>(null)

  useEffect(() => {
    let daThao = false
    let hong = 0
    let henLai: ReturnType<typeof setTimeout> | undefined
    const lay = async (): Promise<void> => {
      try {
        const ds = await layTasksTrang(pageId)
        if (daThao) return
        hong = 0
        setMatKetNoiDe((p) => (p === pageId ? null : p))
        setTasks(ds)
      } catch (e) {
        if (daThao) return
        hong += 1
        // One transient failure is expected noise; only the give-up is an error (the e2e gate fails on those).
        if (hong >= TRAN_HONG_DOC_TASK) {
          console.error('[dubbing]', e)
          setMatKetNoiDe(pageId)
        } else {
          console.warn('[dubbing]', e)
          // While a task is live the interval below is the retry; otherwise nothing else would read again.
          if (!song) henLai = setTimeout(() => void lay(), NHIP_POLL_TASK_MS)
        }
      }
    }
    void lay()
    const nhip = song ? setInterval(() => void lay(), NHIP_POLL_TASK_MS) : undefined
    return () => {
      daThao = true
      clearInterval(nhip)
      clearTimeout(henLai)
    }
  }, [pageId, lanLamMoi, song, setTasks])

  // `/xong` marks the subtitle task done and writes the page before it creates the chained dub row, so a
  // poll in that window sees no live task and polling stops. One more read after a beat catches the row.
  const idTask = task?.id ?? null
  const loaiTask = task?.loai ?? null
  const trangThaiRow = task?.trangThai ?? null
  const truocTask = useRef<{ pageId: string; id: string; song: boolean } | null>(null)
  useEffect(() => {
    const truoc = truocTask.current
    truocTask.current = idTask === null ? null : { pageId, id: idTask, song }
    if (
      truoc === null || !truoc.song || truoc.pageId !== pageId || truoc.id !== idTask ||
      loaiTask !== 'phu_de' || trangThaiRow !== 'xong'
    ) return
    const hen = setTimeout(lamMoiTask, NHIP_POLL_TASK_MS)
    return () => clearTimeout(hen)
  }, [pageId, idTask, loaiTask, trangThaiRow, song, lamMoiTask])

  // The chain starts once the subtitles are on the page; the first task read may predate them.
  const coDoan = doan !== null
  const daCoDoan = useRef(false)
  useEffect(() => {
    if (coDoan && !daCoDoan.current) lamMoiTask()
    daCoDoan.current = coDoan
  }, [coDoan, lamMoiTask])

  // One watcher per live dub id for the whole page life: it must survive the task list flipping the row
  // to `xong` first, because its end callback is what holds or drops the partial manifest. A page switch
  // cancels them all so the old page's dub never feeds the new page's player.
  const dangTheoDoi = useRef(new Map<string, () => void>())
  useEffect(() => {
    const map = dangTheoDoi.current
    return () => {
      for (const huy of map.values()) huy()
      map.clear()
    }
  }, [pageId])

  // Switching pages in place keeps this hook's `useBanPhat` state: drop the old partial and voice pick, and
  // seed the new page's saved voice (`''` matches no dub, so the default plays).
  const pageTruoc = useRef(pageId)
  useEffect(() => {
    if (pageTruoc.current === pageId) return
    pageTruoc.current = pageId
    // The pick first: it still reads the old partial, and `boTam` must have the last word on `tamBoQua`.
    chonBanPhat(docGiongDaChon(pageId) ?? '')
    boTam()
  }, [pageId, boTam, chonBanPhat])
  useEffect(() => {
    if (idLongTiengSong === null || dangTheoDoi.current.has(idLongTiengSong)) return
    const huy = theoDoiTaskAi(
      idLongTiengSong,
      (kq) => {
        if (kq.loai === 'xong') xongTam()
        else {
          // `boTheoDoi` means the watcher gave up on a dub that may still be running; say why.
          if (kq.loai === 'boTheoDoi') console.error('[dubbing]', kq.maHttp === undefined ? kq.viSao : `${kq.viSao} ${kq.maHttp}`)
          boTam()
        }
        lamMoiTask()
      },
      NHIP_POLL_TASK_MS,
      nhanTam,
    )
    dangTheoDoi.current.set(idLongTiengSong, huy)
  }, [idLongTiengSong, nhanTam, xongTam, boTam, lamMoiTask])

  const trangThaiTask = useMemo<TrangThaiTaskVideo>(() => {
    if (task === null) return { loai: 'khong' }
    if (song) return task.loai === 'phu_de' ? { loai: 'phu_de' } : { loai: 'long_tieng', tienDo: ban.tienDo }
    if (task.trangThai === 'loi') {
      return {
        loai: 'loi',
        loaiTask: task.loai === 'phu_de' ? 'phu_de' : 'long_tieng',
        ma: task.loi, thongBao: task.loi === null ? copyLoiChung() : thongDiepLoiTask(task.loi),
      }
    }
    return { loai: 'khong' }
  }, [task, song, ban.tienDo])

  const cacBan = useMemo(() => cacBanLongTieng(dubtracks, ngoai.giongLocal), [dubtracks, ngoai.giongLocal])

  const chonBan = useCallback(
    (giong: string) => {
      try {
        localStorage.setItem(khoaGiong(pageId), giong)
      } catch {
        // Private mode: the pick still applies for this session.
      }
      chonBanPhat(giong)
    },
    [pageId, chonBanPhat],
  )

  const metaLoi = ngoai.trang?.deletedAt !== undefined || (ngoai.daNapTrang && ngoai.trang === null)
  const loi: DuLieuVideo['loi'] = metaLoi ? 'khong_mo_duoc' : ket === null ? null : ket.loi
  const lyDoLoi: LyDoKhongMo | null = metaLoi ? 'loi_doc' : ket !== null && ket.loi === 'khong_mo_duoc' ? ket.ly : null

  return {
    dangTai: loi === null && trang === null,
    loi,
    lyDoLoi,
    videoId: trang?.videoId ?? null,
    tieuDe: ngoai.trang?.title ?? '',
    doan,
    cacBan,
    dubtrackPhat: ban.dubtrackPhat,
    dangSinh: ban.dangSinh,
    dubtrackDangSinh: ban.dubtrackDangSinh,
    trangThaiTask,
    idTaskMoiNhat: task?.id ?? null,
    idCacTask,
    daDocTask,
    matKetNoiTask: matKetNoiDe === pageId,
    chonBan,
    lamMoiTask,
  }
}

/**
 * Whether the page already holds a subtitles table for its first youtube block. Reads a scratch copy, never
 * the live fragment (see the hook above); `collab/conversion` stays a dynamic import.
 */
export async function trangDaCoPhuDe(doc: Y.Doc): Promise<boolean> {
  const tam = new Y.Doc()
  try {
    Y.applyUpdate(tam, Y.encodeStateAsUpdate(doc))
    const { fragmentToBlocks } = await import('../../../collab/conversion')
    const blocks = fragmentToBlocks(tam.getXmlFragment('document-store')) as unknown as BlockLike[]
    return docTrang(blocks)?.doan != null
  } finally {
    tam.destroy()
  }
}
