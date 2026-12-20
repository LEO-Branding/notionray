import type { DubtrackFile, DubtrackSegment } from './youtubeModel'

export const CUA_SO_TRUOC_MS = 120_000
export const TAI_DONG_THOI = 2
export const GIU_SAU_MS = 60_000
/** Times a failed file is fetched again on a return of the playhead, per session. */
export const THU_LAI_LOI_TOI_DA = 3

export interface NguonBufferDeps {
  /** Fetch the sprite bytes; throws `Error('HTTP 404')` for a deleted file. Abortable through `signal`. */
  tai(url: string, signal: AbortSignal): Promise<ArrayBuffer>
  /** decodeAudioData cannot be cancelled, so once it starts the scheduler stops aborting that job. */
  giaiMa(bytes: ArrayBuffer): Promise<AudioBuffer>
  onLoi(loi: unknown, fileIndex: number): void
  onSanSang(fileIndex: number): void
}

export interface NguonBufferDan {
  datManifest(files: readonly DubtrackFile[], segments: readonly DubtrackSegment[]): void
  capNhatViTri(ms: number): void
  layBuffer(file: number): AudioBuffer | undefined
  /** A failed file counts as ready: its segments play silent instead of making the player wait.
   *  It is fetched again when the playhead leaves its window and comes back (not after a 404). */
  coAm(i: number): boolean
  huy(): void
}

/** File indexes in load order: the file under the playhead (or next after it), then files starting within the window. */
export function xepHang(
  files: readonly DubtrackFile[],
  segments: readonly DubtrackSegment[],
  ms: number,
): number[] {
  const theoGio = [...segments].sort((a, b) => a.playStart - b.playStart)
  const ra: number[] = []
  const them = (f: number): void => {
    if (f >= 0 && f < files.length && !ra.includes(f)) ra.push(f)
  }
  const hienTai = theoGio.find((s) => s.playStart + s.playDur > ms)
  if (hienTai !== undefined) them(hienTai.file)
  for (const s of theoGio) {
    if (s.playStart > ms && s.playStart <= ms + CUA_SO_TRUOC_MS) them(s.file)
  }
  return ra
}

/** `mat` = 404, the file is gone for good; `loi` can be tried again. */
type TrangThai = 'chua' | 'xong' | 'loi' | 'mat'

interface Job {
  ac: AbortController
  dangGiaiMa: boolean
}

export function taoNguonBufferDan(d: NguonBufferDeps): NguonBufferDan {
  let files: readonly DubtrackFile[] = []
  let segments: readonly DubtrackSegment[] = []
  let ms = 0
  let daHuy = false
  const trangThai: TrangThai[] = []
  const buffers: (AudioBuffer | undefined)[] = []
  const jobs = new Map<number, Job>()
  const soLanThuLai: number[] = []
  /** Failed files the ranking dropped since they failed: a return to them is a new try. */
  const loiDaRoi = new Set<number>()

  function cuoiFile(f: number): number {
    let cuoi = -Infinity
    for (const s of segments) if (s.file === f) cuoi = Math.max(cuoi, s.playStart + s.playDur)
    return cuoi
  }

  async function chay(f: number, job: Job): Promise<void> {
    let thu = 0
    for (;;) {
      try {
        job.dangGiaiMa = false
        const bytes = await d.tai(files[f]!.url, job.ac.signal)
        if (daHuy || jobs.get(f) !== job) return
        job.dangGiaiMa = true
        const buffer = await d.giaiMa(bytes)
        if (daHuy || jobs.get(f) !== job) return
        jobs.delete(f)
        buffers[f] = buffer
        trangThai[f] = 'xong'
        d.onSanSang(f)
        sapXep()
        return
      } catch (loi) {
        // A job aborted by re-rank or huy() is no longer current: not a failure.
        if (daHuy || jobs.get(f) !== job || job.ac.signal.aborted) return
        const het404 = loi instanceof Error && loi.message === 'HTTP 404'
        if (!het404 && thu === 0) {
          thu++
          continue
        }
        jobs.delete(f)
        trangThai[f] = het404 ? 'mat' : 'loi'
        d.onLoi(loi, f)
        sapXep()
        return
      }
    }
  }

  function sapXep(): void {
    if (daHuy) return
    for (let f = 0; f < files.length; f++) {
      if (trangThai[f] === 'xong' && cuoiFile(f) < ms - GIU_SAU_MS) {
        buffers[f] = undefined
        trangThai[f] = 'chua'
      }
    }
    const hang = xepHang(files, segments, ms)
    for (let f = 0; f < files.length; f++) {
      if (trangThai[f] !== 'loi') continue
      if (!hang.includes(f)) loiDaRoi.add(f)
      else if (loiDaRoi.has(f) && (soLanThuLai[f] ?? 0) < THU_LAI_LOI_TOI_DA) {
        loiDaRoi.delete(f)
        soLanThuLai[f] = (soLanThuLai[f] ?? 0) + 1
        trangThai[f] = 'chua'
      }
    }
    for (const [f, job] of jobs) {
      if (!hang.includes(f) && !job.dangGiaiMa) {
        job.ac.abort()
        jobs.delete(f)
      }
    }
    for (const f of hang) {
      if (trangThai[f] !== 'chua' || jobs.has(f)) continue
      if (jobs.size >= TAI_DONG_THOI) {
        // Running jobs must be the top ranks: free a slot from the lowest-ranked job that is not decoding.
        let thap = -1
        for (const [g, j] of jobs) {
          if (!j.dangGiaiMa && hang.indexOf(g) > hang.indexOf(f) && (thap < 0 || hang.indexOf(g) > hang.indexOf(thap))) thap = g
        }
        if (thap < 0) break
        jobs.get(thap)!.ac.abort()
        jobs.delete(thap)
      }
      const job: Job = { ac: new AbortController(), dangGiaiMa: false }
      jobs.set(f, job)
      void chay(f, job)
    }
  }

  return {
    datManifest(f, s) {
      if (daHuy) return
      files = f
      segments = s
      for (let i = 0; i < f.length; i++) trangThai[i] ??= 'chua'
      sapXep()
    },
    capNhatViTri(m) {
      ms = m
      sapXep()
    },
    layBuffer: (f) => buffers[f],
    coAm(i) {
      const seg = segments[i]
      if (seg === undefined) return false
      const t = trangThai[seg.file]
      return t === 'xong' || t === 'loi' || t === 'mat'
    },
    huy() {
      daHuy = true
      for (const job of jobs.values()) job.ac.abort()
      jobs.clear()
      buffers.length = 0
      trangThai.length = 0
      loiDaRoi.clear()
    },
  }
}
