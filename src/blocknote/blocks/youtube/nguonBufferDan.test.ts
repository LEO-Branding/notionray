import { describe, expect, it, vi } from 'vitest'
import type { DubtrackFile, DubtrackSegment } from './youtubeModel'
import { CUA_SO_TRUOC_MS, GIU_SAU_MS, TAI_DONG_THOI, THU_LAI_LOI_TOI_DA, taoNguonBufferDan, xepHang } from './nguonBufferDan'

const file = (n: number): DubtrackFile => ({ id: `f${n}`, url: `/f/${n}`, ms: 10_000 })
const seg = (i: number, f: number, playStart: number, playDur = 2000): DubtrackSegment => ({
  i,
  file: f,
  offset: 0,
  dur: playDur,
  playStart,
  playDur,
})

interface Ch {
  url: string
  signal: AbortSignal
  xong(): void
  hong(e: unknown): void
  /** Resolves this job's decode step; undefined until the fetch has finished. */
  giaiMaXong?: () => void
}

function dung() {
  const chs: Ch[] = []
  const theoBytes = new WeakMap<ArrayBuffer, Ch>()
  const onLoi = vi.fn()
  const onSanSang = vi.fn()
  const nguon = taoNguonBufferDan({
    tai: (url, signal) =>
      new Promise<ArrayBuffer>((res, rej) => {
        signal.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')))
        const bytes = new ArrayBuffer(0)
        const ch: Ch = { url, signal, xong: () => res(bytes), hong: rej }
        theoBytes.set(bytes, ch)
        chs.push(ch)
      }),
    giaiMa: (bytes) =>
      new Promise<AudioBuffer>((res) => {
        theoBytes.get(bytes)!.giaiMaXong = () => res({} as AudioBuffer)
      }),
    onLoi,
    onSanSang,
  })
  /** Fetch and decode finish for job `n`. */
  const hoanTat = async (n: number) => {
    chs[n]!.xong()
    await tick()
    chs[n]!.giaiMaXong!()
    await tick()
  }
  return { nguon, chs, onLoi, onSanSang, hoanTat }
}
const tick = () => new Promise((r) => setTimeout(r, 0))

const files3 = [file(0), file(1), file(2)]
const segs3 = [seg(0, 0, 0), seg(1, 1, 30_000), seg(2, 2, 100_000)]

describe('xepHang', () => {
  it('orders the current file, then files starting inside the window by time', () => {
    expect(xepHang(files3, segs3, 0)).toEqual([0, 1, 2])
    expect(xepHang(files3, segs3, 31_000)).toEqual([1, 2])
  })
  it('excludes files beyond the window', () => {
    expect(xepHang(files3, [seg(0, 0, 0), seg(1, 1, 30_000), seg(2, 2, 31_000 + CUA_SO_TRUOC_MS + 1)], 31_000)).toEqual([1])
  })
  it('uses the next segment when the playhead is in a gap', () => {
    expect(xepHang(files3, segs3, 10_000)).toEqual([1, 2])
  })
})

describe('taoNguonBufferDan', () => {
  it('runs at most TAI_DONG_THOI jobs and starts the next when one finishes', async () => {
    const { nguon, chs, onSanSang, hoanTat } = dung()
    nguon.datManifest(files3, [seg(0, 0, 0), seg(1, 1, 10_000), seg(2, 2, 20_000)])
    expect(chs).toHaveLength(TAI_DONG_THOI)
    await hoanTat(0)
    expect(onSanSang).toHaveBeenCalledWith(0)
    expect(chs).toHaveLength(3)
    expect(chs[2]!.url).toBe('/f/2')
  })

  it('aborts an out-of-window fetch on seek and does not report it as an error', async () => {
    const { nguon, chs, onLoi } = dung()
    nguon.datManifest(files3, segs3)
    nguon.capNhatViTri(100_000)
    expect(chs[0]!.signal.aborted).toBe(true)
    await tick()
    expect(onLoi).not.toHaveBeenCalled()
    expect(nguon.coAm(0)).toBe(false)
    expect(chs.some((c) => c.url === '/f/2')).toBe(true)
  })

  it('does not abort a job that already reached decode', async () => {
    const { nguon, chs } = dung()
    nguon.datManifest(files3, segs3)
    chs[0]!.xong()
    await tick()
    nguon.capNhatViTri(100_000)
    expect(chs[0]!.signal.aborted).toBe(false)
  })

  it('an aborted file goes back to not-loaded and loads again when the playhead returns', async () => {
    const { nguon, chs } = dung()
    nguon.datManifest(files3, segs3)
    nguon.capNhatViTri(100_000)
    await tick()
    const truoc = chs.length
    nguon.capNhatViTri(0)
    expect(chs.length).toBeGreaterThan(truoc)
    expect(chs.slice(truoc).some((c) => c.url === '/f/0')).toBe(true)
  })

  it('evicts a file 60 s behind and re-fetches when seeking back', async () => {
    const { nguon, chs, hoanTat } = dung()
    nguon.datManifest([file(0)], [seg(0, 0, 0)])
    await hoanTat(0)
    expect(nguon.layBuffer(0)).toBeDefined()
    nguon.capNhatViTri(2000 + GIU_SAU_MS)
    expect(nguon.layBuffer(0)).toBeDefined()
    nguon.capNhatViTri(2000 + GIU_SAU_MS + 1)
    expect(nguon.layBuffer(0)).toBeUndefined()
    expect(nguon.coAm(0)).toBe(false)
    nguon.capNhatViTri(0)
    expect(chs).toHaveLength(2)
  })

  it('retries once on a generic error, then reports it', async () => {
    const { nguon, chs, onLoi } = dung()
    nguon.datManifest([file(0)], [seg(0, 0, 0)])
    chs[0]!.hong(new Error('boom'))
    await tick()
    expect(chs).toHaveLength(2)
    expect(onLoi).not.toHaveBeenCalled()
    const e = new Error('boom2')
    chs[1]!.hong(e)
    await tick()
    expect(onLoi).toHaveBeenCalledTimes(1)
    expect(onLoi).toHaveBeenCalledWith(e, 0)
    expect(nguon.coAm(0)).toBe(true)
  })

  it('does not retry a 404', async () => {
    const { nguon, chs, onLoi } = dung()
    nguon.datManifest([file(0)], [seg(0, 0, 0)])
    chs[0]!.hong(new Error('HTTP 404'))
    await tick()
    expect(chs).toHaveLength(1)
    expect(onLoi).toHaveBeenCalledTimes(1)
    expect(nguon.coAm(0)).toBe(true)
  })

  describe('a failed file is tried again when the playhead comes back to it', () => {
    const files2 = [file(0), file(1)]
    const segs2 = [seg(0, 0, 0), seg(1, 1, 30_000)]
    /** Both attempts of the newest job for `url` fail. */
    const hongHaiLan = async (chs: Ch[], url: string) => {
      chs.filter((c) => c.url === url).at(-1)!.hong(new Error('boom'))
      await tick()
      chs.filter((c) => c.url === url).at(-1)!.hong(new Error('boom'))
      await tick()
    }

    it('seek out and back in → a new fetch, and the file waits again', async () => {
      const { nguon, chs, onLoi } = dung()
      nguon.datManifest(files2, segs2)
      await hongHaiLan(chs, '/f/0')
      expect(onLoi).toHaveBeenCalledTimes(1)
      expect(nguon.coAm(0)).toBe(true)
      nguon.capNhatViTri(31_000)
      nguon.capNhatViTri(0)
      expect(chs.filter((c) => c.url === '/f/0')).toHaveLength(3)
      expect(nguon.coAm(0)).toBe(false)
    })

    it('no new fetch while the playhead stays in the window', async () => {
      const { nguon, chs } = dung()
      nguon.datManifest(files2, segs2)
      await hongHaiLan(chs, '/f/0')
      nguon.capNhatViTri(500)
      nguon.capNhatViTri(1000)
      expect(chs.filter((c) => c.url === '/f/0')).toHaveLength(2)
    })

    it('gives up after THU_LAI_LOI_TOI_DA returns', async () => {
      const { nguon, chs, onLoi } = dung()
      nguon.datManifest(files2, segs2)
      await hongHaiLan(chs, '/f/0')
      for (let k = 0; k < THU_LAI_LOI_TOI_DA; k++) {
        nguon.capNhatViTri(31_000)
        nguon.capNhatViTri(0)
        await hongHaiLan(chs, '/f/0')
      }
      expect(onLoi).toHaveBeenCalledTimes(1 + THU_LAI_LOI_TOI_DA)
      nguon.capNhatViTri(31_000)
      nguon.capNhatViTri(0)
      expect(chs.filter((c) => c.url === '/f/0')).toHaveLength(2 * (1 + THU_LAI_LOI_TOI_DA))
      expect(nguon.coAm(0)).toBe(true)
    })

    it('a 404 stays failed after seeking out and back', async () => {
      const { nguon, chs } = dung()
      nguon.datManifest(files2, segs2)
      chs[0]!.hong(new Error('HTTP 404'))
      await tick()
      nguon.capNhatViTri(31_000)
      nguon.capNhatViTri(0)
      expect(chs.filter((c) => c.url === '/f/0')).toHaveLength(1)
      expect(nguon.coAm(0)).toBe(true)
    })
  })

  it('keeps loaded buffers and in-flight jobs when the manifest is extended', async () => {
    const { nguon, chs, onLoi, hoanTat } = dung()
    nguon.datManifest([file(0), file(1)], [seg(0, 0, 0), seg(1, 1, 5000)])
    await hoanTat(0)
    const buf = nguon.layBuffer(0)
    nguon.datManifest([file(0), file(1), file(2)], [seg(0, 0, 0), seg(1, 1, 5000), seg(2, 2, 9000)])
    expect(nguon.layBuffer(0)).toBe(buf)
    expect(chs[1]!.signal.aborted).toBe(false)
    expect(chs.filter((c) => c.url === '/f/1')).toHaveLength(1)
    await hoanTat(1)
    expect(nguon.coAm(1)).toBe(true)
    expect(chs.some((c) => c.url === '/f/2')).toBe(true)
    expect(onLoi).not.toHaveBeenCalled()
  })

  it('huy aborts everything and silences later callbacks', async () => {
    const { nguon, chs, onLoi, onSanSang } = dung()
    nguon.datManifest(files3, segs3)
    nguon.huy()
    expect(chs.every((c) => c.signal.aborted)).toBe(true)
    chs[0]!.xong()
    chs[1]!.hong(new Error('x'))
    await tick()
    expect(onSanSang).not.toHaveBeenCalled()
    expect(onLoi).not.toHaveBeenCalled()
  })

  it('rewinding into an evicted file starts it at once and aborts the lowest-ranked fetch without retry', async () => {
    const { nguon, chs, hoanTat, onLoi } = dung()
    const fs = [file(0), file(1), file(2), file(3)]
    const sg = [seg(0, 0, 0), seg(1, 1, 100_000), seg(2, 2, 110_000), seg(3, 3, 120_000)]
    nguon.capNhatViTri(100_000)
    nguon.datManifest(fs, sg)
    // ranks at 100 s: 1, 2, 3 (+ file 0 is behind). Two slots: 1 and 2 running.
    expect(chs.map((c) => c.url)).toEqual(['/f/1', '/f/2'])
    nguon.capNhatViTri(0)
    // at 0 the ranking is 0, then files starting within 120 s: 1, 2 (120_000 is the window edge: 3 too)
    expect(chs[1]!.signal.aborted).toBe(true)
    expect(chs[0]!.signal.aborted).toBe(false)
    expect(chs.map((c) => c.url)).toEqual(['/f/1', '/f/2', '/f/0'])
    await tick()
    expect(chs).toHaveLength(3)
    expect(onLoi).not.toHaveBeenCalled()
    void hoanTat
  })

  it('huy drops decoded buffers; a decode finishing afterwards is ignored', async () => {
    const { nguon, chs, onSanSang } = dung()
    nguon.datManifest([file(0), file(1)], [seg(0, 0, 0), seg(1, 1, 5000)])
    chs[1]!.xong()
    await tick()
    nguon.huy()
    expect(chs[1]!.signal.aborted).toBe(true)
    chs[1]!.giaiMaXong!()
    await tick()
    expect(onSanSang).not.toHaveBeenCalled()
    expect(nguon.layBuffer(1)).toBeUndefined()
    expect(nguon.coAm(1)).toBe(false)
  })
})
