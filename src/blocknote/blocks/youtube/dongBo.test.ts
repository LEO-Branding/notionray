import { describe, expect, it, vi } from 'vitest'
import { CHO_TOI_DA_MS, CHO_TRUOC_MS, taoDongBo, timDoan } from './dongBo'
import type { NguonAm } from './dongBo'
import type { DubtrackSegment } from './youtubeModel'

const seg = (i: number, playStart: number, playDur: number, file = 0, offset = 0): DubtrackSegment => ({
  i, file, offset, dur: playDur, playStart, playDur,
})

/** Recording nguon: `phat` is a spy, each call returns a fresh `stop` spy. */
function taoNguonGhiAm(): NguonAm & { phat: ReturnType<typeof vi.fn> } {
  const phat = vi.fn((_file: number, _offsetMs: number, _durMs: number): (() => void) => vi.fn())
  return { phat }
}

describe('timDoan', () => {
  const segments = [seg(0, 0, 2000), seg(1, 2100, 1500)]

  it('tìm đúng đoạn, -1 ở khe hở', () => {
    expect(timDoan(segments, 0)).toBe(0)
    expect(timDoan(segments, 1999)).toBe(0)
    expect(timDoan(segments, 2000)).toBe(-1) // biên trên không bao gồm
    expect(timDoan(segments, 2050)).toBe(-1) // khe hở giữa hai đoạn
    expect(timDoan(segments, 2100)).toBe(1)
    expect(timDoan(segments, 3599)).toBe(1)
    expect(timDoan(segments, 3600)).toBe(-1)
    expect(timDoan(segments, 999999)).toBe(-1)
    expect(timDoan([], 0)).toBe(-1)
  })
})

describe('taoDongBo', () => {
  it('tick vào đoạn 0 → phat(file, offset, dur) một lần, duck(true), onDoan(0); tick lại trong cùng đoạn KHÔNG phát lại', () => {
    let t = 0
    const nguon = taoNguonGhiAm()
    const duck = vi.fn()
    const onDoan = vi.fn()
    const bo = taoDongBo({ segments: [seg(0, 0, 2000)], layThoiGianMs: () => t, nguon, duck, onDoan })

    bo.tick()
    expect(nguon.phat).toHaveBeenCalledTimes(1)
    expect(nguon.phat).toHaveBeenCalledWith(0, 0, 2000)
    expect(duck).toHaveBeenCalledTimes(1)
    expect(duck).toHaveBeenCalledWith(true)
    expect(onDoan).toHaveBeenCalledTimes(1)
    expect(onDoan).toHaveBeenCalledWith(expect.objectContaining({ i: 0, playStart: 0 }))

    t = 500
    bo.tick()
    expect(nguon.phat).toHaveBeenCalledTimes(1) // không phát lại
    expect(duck).toHaveBeenCalledTimes(1)
    expect(onDoan).toHaveBeenCalledTimes(1)
  })

  it('vào giữa đoạn → offset và dur bù phần đã trôi', () => {
    const t = 500
    const nguon = taoNguonGhiAm()
    const duck = vi.fn()
    const onDoan = vi.fn()
    const bo = taoDongBo({ segments: [seg(0, 0, 2000)], layThoiGianMs: () => t, nguon, duck, onDoan })

    bo.tick()
    expect(nguon.phat).toHaveBeenCalledWith(0, 500, 1500)
  })

  // `playDur` (cửa sổ trên video) và `dur` (độ dài clip trong sprite) do worker
  // tính độc lập; sprite ghép liền không đệm nên phát quá `dur` là đọc lấn
  // sang clip kế trong cùng file.
  it('playDur dài hơn dur → chỉ phát tới hết dur; đã trôi quá dur → không mở nguồn, vẫn duck', () => {
    let t = 0
    const nguon = taoNguonGhiAm()
    const duck = vi.fn()
    const onDoan = vi.fn()
    const segments: DubtrackSegment[] = [{ i: 0, file: 0, offset: 100, dur: 1000, playStart: 0, playDur: 3000 }]
    const bo = taoDongBo({ segments, layThoiGianMs: () => t, nguon, duck, onDoan })

    bo.tick()
    expect(nguon.phat).toHaveBeenCalledWith(0, 100, 1000)

    t = 2000 // seek tới giữa cửa sổ, sau khi clip đã hết
    bo.tick()
    expect(nguon.phat).toHaveBeenCalledTimes(1)
    expect(duck).toHaveBeenLastCalledWith(true)
    expect(onDoan).toHaveBeenLastCalledWith(expect.objectContaining({ i: 0 }))
  })

  // The default "Tiếng gốc" level is 0: lifting the original in a gap put the source voice into
  // every pause between lines.
  it('rời đoạn sang khe bất kể dài ngắn → onDoan(null), duck vẫn giữ', () => {
    let t = 0
    const nguon = taoNguonGhiAm()
    const duck = vi.fn()
    const onDoan = vi.fn()
    const segments = [seg(0, 0, 2000), seg(1, 2100, 1500), seg(2, 6500, 400), seg(3, 60_000, 400)]
    const bo = taoDongBo({ segments, layThoiGianMs: () => t, nguon, duck, onDoan })

    bo.tick() // vào đoạn 0
    expect(duck).toHaveBeenLastCalledWith(true)

    t = 2000 // khe 100 ms
    bo.tick()
    expect(onDoan).toHaveBeenLastCalledWith(null)

    t = 2100 // vào đoạn 1
    bo.tick()
    expect(onDoan).toHaveBeenLastCalledWith(expect.objectContaining({ i: 1 }))

    t = 3600 // khe 2900 ms
    bo.tick()
    expect(onDoan).toHaveBeenLastCalledWith(null)

    t = 6500 // vào đoạn 2
    bo.tick()

    t = 6900 // khe 53 s
    bo.tick()
    expect(onDoan).toHaveBeenLastCalledWith(null)
    expect(duck.mock.calls).toEqual([[true]])
  })

  it('bắt đầu phát trước đoạn đầu tiên → duck ngay, chưa phát nguồn', () => {
    const nguon = taoNguonGhiAm()
    const duck = vi.fn()
    const bo = taoDongBo({ segments: [seg(0, 30_000, 2000)], layThoiGianMs: () => 0, nguon, duck, onDoan: vi.fn() })

    bo.tick()
    expect(duck.mock.calls).toEqual([[true]])
    expect(nguon.phat).not.toHaveBeenCalled()
  })

  it('seek (nhảy > 1,5 s) → dừng nguồn cũ rồi phát đoạn mới', () => {
    let t = 100
    const nguon = taoNguonGhiAm()
    const duck = vi.fn()
    const onDoan = vi.fn()
    const bo = taoDongBo({ segments: [seg(0, 0, 2000)], layThoiGianMs: () => t, nguon, duck, onDoan })

    bo.tick() // vào đoạn 0 tại t=100
    expect(nguon.phat).toHaveBeenCalledWith(0, 100, 1900)
    const dung1 = nguon.phat.mock.results[0]?.value as ReturnType<typeof vi.fn>

    t = 1800 // vẫn trong đoạn 0 ([0,2000)) nhưng nhảy 1700 ms > 1500 ms → coi là seek
    bo.tick()
    expect(dung1).toHaveBeenCalledTimes(1) // nguồn cũ bị dừng
    expect(nguon.phat).toHaveBeenCalledTimes(2)
    expect(nguon.phat).toHaveBeenNthCalledWith(2, 0, 1800, 200) // offset/dur bù theo t mới
    expect(onDoan).toHaveBeenLastCalledWith(expect.objectContaining({ i: 0 }))
  })

  // Tab nền bóp `setInterval` xuống ≥ 1 s (tới 1 phút), nên hai
  // tick có thể cách xa nhau dù video chạy bình thường. Có đồng hồ âm thanh
  // thì "seek" là video nhảy LỆCH so với đồng hồ, không phải nhảy xa.
  it('tick trễ (tab nền) với layDongHoMs: video trôi đúng bằng đồng hồ → KHÔNG coi là seek', () => {
    let t = 100
    let dongHo = 50_000
    const nguon = taoNguonGhiAm()
    const bo = taoDongBo({ segments: [seg(0, 0, 10_000)], layThoiGianMs: () => t, layDongHoMs: () => dongHo, nguon, duck: vi.fn(), onDoan: vi.fn() })

    bo.tick()
    const dung1 = nguon.phat.mock.results[0]?.value as ReturnType<typeof vi.fn>
    t = 5100 // tick tới trễ 5 s, video cũng trôi 5 s
    dongHo = 55_000
    bo.tick()
    expect(dung1).not.toHaveBeenCalled()
    expect(nguon.phat).toHaveBeenCalledTimes(1)
  })

  it('với layDongHoMs: video nhảy lệch đồng hồ > 1,5 s → vẫn là seek', () => {
    let t = 100
    let dongHo = 50_000
    const nguon = taoNguonGhiAm()
    const bo = taoDongBo({ segments: [seg(0, 0, 10_000)], layThoiGianMs: () => t, layDongHoMs: () => dongHo, nguon, duck: vi.fn(), onDoan: vi.fn() })

    bo.tick()
    t = 7100 // video nhảy 7 s trong khi đồng hồ chỉ trôi 0,1 s
    dongHo = 50_100
    bo.tick()
    expect(nguon.phat).toHaveBeenCalledTimes(2)
    expect(nguon.phat).toHaveBeenNthCalledWith(2, 0, 7100, 2900)
  })

  it('layTocDo = 2: tick trễ, đồng hồ trôi 2000 ms và video trôi 4000 ms → KHÔNG coi là seek', () => {
    let t = 100
    let dongHo = 50_000
    const nguon = taoNguonGhiAm()
    const bo = taoDongBo({ segments: [seg(0, 0, 10_000)], layThoiGianMs: () => t, layDongHoMs: () => dongHo, layTocDo: () => 2, nguon, duck: vi.fn(), onDoan: vi.fn() })

    bo.tick()
    const dung1 = nguon.phat.mock.results[0]?.value as ReturnType<typeof vi.fn>
    t = 4100
    dongHo = 52_000
    bo.tick()
    expect(dung1).not.toHaveBeenCalled()
    expect(nguon.phat).toHaveBeenCalledTimes(1)
  })

  it('layTocDo = 2: đồng hồ trôi 50 ms mà video nhảy 3000 ms → vẫn là seek', () => {
    let t = 100
    let dongHo = 50_000
    const nguon = taoNguonGhiAm()
    const bo = taoDongBo({ segments: [seg(0, 0, 10_000)], layThoiGianMs: () => t, layDongHoMs: () => dongHo, layTocDo: () => 2, nguon, duck: vi.fn(), onDoan: vi.fn() })

    bo.tick()
    const dung1 = nguon.phat.mock.results[0]?.value as ReturnType<typeof vi.fn>
    t = 3100
    dongHo = 50_050
    bo.tick()
    expect(dung1).toHaveBeenCalledTimes(1)
    expect(nguon.phat).toHaveBeenCalledTimes(2)
  })

  it('onDoan báo CHÍNH segment (mang .i đóng băng của manifest), không phải vị trí mảng và không phải một chỉ số trần', () => {
    let t = 0
    const nguon = taoNguonGhiAm()
    const duck = vi.fn()
    const onDoan = vi.fn()
    // .i lệch với vị trí mảng: đoạn ở index 0 mang i=3, đoạn ở index 1 mang i=7.
    // Quy về hàng của bảng sống là việc của người gọi (Player + chiSoHangSong)
    // — dongBo không cầm bảng nên không được tự trả một số.
    const segments = [seg(3, 0, 2000), seg(7, 2100, 500)]
    const bo = taoDongBo({ segments, layThoiGianMs: () => t, nguon, duck, onDoan })

    bo.tick()
    expect(onDoan).toHaveBeenLastCalledWith(segments[0])

    t = 2100
    bo.tick()
    expect(onDoan).toHaveBeenLastCalledWith(segments[1])
  })

  it('seek rơi vào cùng một khe hở (gap-to-gap) → KHÔNG gọi lại onDoan(null)/duck', () => {
    let t = 0
    const nguon = taoNguonGhiAm()
    const duck = vi.fn()
    const onDoan = vi.fn()
    const segments = [seg(0, 0, 2000), seg(1, 50000, 500)] // khe rất rộng sau đoạn 0
    const bo = taoDongBo({ segments, layThoiGianMs: () => t, nguon, duck, onDoan })

    bo.tick() // vào đoạn 0
    const dung1 = nguon.phat.mock.results[0]?.value as ReturnType<typeof vi.fn>

    t = 2000 // rời sang khe rộng → onDoan(null)
    bo.tick()
    expect(onDoan).toHaveBeenCalledTimes(2)

    t = 48000 // vẫn trong CÙNG khe hở đó, nhưng nhảy 46 000 ms > 1,5 s → seek
    bo.tick()
    expect(onDoan).toHaveBeenCalledTimes(2) // không phát sinh lần gọi null thứ 3
    expect(duck.mock.calls).toEqual([[true]])
    expect(nguon.phat).toHaveBeenCalledTimes(1) // không dừng/phát lại nguồn không tồn tại
    expect(dung1).toHaveBeenCalledTimes(1) // nguồn cũ chỉ bị dừng đúng một lần (lúc rời đoạn)
  })

  it('seek lùi (< t trước) trong cùng đoạn vẫn dừng nguồn cũ rồi phát lại với offset mới', () => {
    let t = 1800
    const nguon = taoNguonGhiAm()
    const duck = vi.fn()
    const onDoan = vi.fn()
    const bo = taoDongBo({ segments: [seg(0, 0, 2000)], layThoiGianMs: () => t, nguon, duck, onDoan })

    bo.tick() // vào đoạn 0 tại t=1800
    expect(nguon.phat).toHaveBeenCalledWith(0, 1800, 200)
    const dung1 = nguon.phat.mock.results[0]?.value as ReturnType<typeof vi.fn>

    t = 100 // seek LÙI, nhảy 1700 ms > 1500 ms, vẫn trong đoạn 0 ([0,2000))
    bo.tick()
    expect(dung1).toHaveBeenCalledTimes(1)
    expect(nguon.phat).toHaveBeenCalledTimes(2)
    expect(nguon.phat).toHaveBeenNthCalledWith(2, 0, 100, 1900)
    expect(onDoan).toHaveBeenLastCalledWith(expect.objectContaining({ i: 0 }))
  })

  it('rời đoạn cuối cùng (không còn đoạn kế) → onDoan(null), duck vẫn giữ tới dung()', () => {
    let t = 0
    const nguon = taoNguonGhiAm()
    const duck = vi.fn()
    const onDoan = vi.fn()
    const bo = taoDongBo({ segments: [seg(0, 0, 2000)], layThoiGianMs: () => t, nguon, duck, onDoan })

    bo.tick()
    t = 2000
    bo.tick()
    expect(duck.mock.calls).toEqual([[true]])
    expect(onDoan).toHaveBeenLastCalledWith(null)
    bo.dung()
    expect(duck.mock.calls).toEqual([[true], [false]])
  })

  it('dung() → stop, duck(false), onDoan(null)', () => {
    const t = 0
    const nguon = taoNguonGhiAm()
    const duck = vi.fn()
    const onDoan = vi.fn()
    const bo = taoDongBo({ segments: [seg(0, 0, 2000)], layThoiGianMs: () => t, nguon, duck, onDoan })

    bo.tick()
    const dung1 = nguon.phat.mock.results[0]?.value as ReturnType<typeof vi.fn>

    bo.dung()
    expect(dung1).toHaveBeenCalledTimes(1)
    expect(duck).toHaveBeenLastCalledWith(false)
    expect(onDoan).toHaveBeenLastCalledWith(null)

    // sau dung(), trạng thái được reset — tick lại cùng đoạn phải phát lại từ đầu
    bo.tick()
    expect(nguon.phat).toHaveBeenCalledTimes(2)
  })
})

describe('taoDongBo — tocDoVideo (video slowed over a segment)', () => {
  /** A 2000 ms clip slowed to `v` covers ceil(2000 × v) ms of video. */
  const cham = (i: number, playStart: number, dur = 2000, file = 0, offset = 0, v = 0.75): DubtrackSegment => ({
    i, file, offset, dur, playStart, playDur: Math.ceil(dur * v), tocDoVideo: v,
  })
  /** YouTube's own rule: any rate runs floored to its 0.05 step. */
  const buoc = (v: number) => Math.floor(v * 20 + 1e-9) / 20

  /** `chay`: the rate the player says it will run for a request (default: exactly the one asked). */
  function dung(segments: DubtrackSegment[], opts: { tocDo?: number; chay?: (v: number) => number | null; dongHo?: () => number } = {}) {
    const s = { t: 0, tocDo: opts.tocDo ?? 1 }
    const nguon = taoNguonGhiAm()
    const duck = vi.fn()
    const datTocDoVideo = vi.fn((v: number) => (opts.chay ? opts.chay(v) : v))
    const bo = taoDongBo({
      segments, layThoiGianMs: () => s.t, layTocDo: () => s.tocDo, layDongHoMs: opts.dongHo,
      datTocDoVideo, nguon, duck, onDoan: vi.fn(),
    })
    const dungCua = (k: number) => nguon.phat.mock.results[k]?.value as ReturnType<typeof vi.fn>
    return { s, nguon, duck, datTocDoVideo, bo, dungCua }
  }

  it('entering a slowed segment at viewer rate 1 → rate 0.75, clip from its start for its full dur', () => {
    const { s, nguon, datTocDoVideo, bo } = dung([cham(0, 1000)])
    s.t = 1000
    bo.tick()
    expect(datTocDoVideo).toHaveBeenCalledExactlyOnceWith(0.75)
    expect(nguon.phat).toHaveBeenCalledWith(0, 0, 2000)
  })

  it('first entry in the middle of a slowed segment → audio offset (t − playStart) / 0.75', () => {
    const { s, nguon, bo } = dung([cham(0, 1000, 2000, 0, 300)])
    s.t = 1750
    bo.tick()
    expect(nguon.phat).toHaveBeenCalledWith(0, 300 + 1000, 1000)
  })

  it('a real seek inside the same slowed segment → clip replayed at the mapped offset, rate not asked again', () => {
    let dongHo = 0
    const { s, nguon, datTocDoVideo, bo, dungCua } = dung([cham(0, 0, 4000)], { dongHo: () => dongHo })
    bo.tick()
    s.t = 2400
    dongHo = 50
    bo.tick()
    expect(dungCua(0)).toHaveBeenCalledTimes(1)
    expect(nguon.phat).toHaveBeenLastCalledWith(0, 3200, 800)
    expect(datTocDoVideo.mock.calls).toEqual([[0.75]])
  })

  it('a seek from one slowed segment into another keeps 0.75 and maps the offset', () => {
    let dongHo = 0
    const { s, nguon, datTocDoVideo, bo } = dung([cham(0, 0), cham(1, 5000, 2000, 1, 2000)], { dongHo: () => dongHo })
    bo.tick()
    s.t = 5750
    dongHo = 50
    bo.tick()
    expect(nguon.phat).toHaveBeenLastCalledWith(1, 3000, 1000)
    expect(datTocDoVideo.mock.calls).toEqual([[0.75]])
  })

  it('leaving the segment restores rate 1; a contiguous slowed segment keeps 0.75 without a round trip', () => {
    const { s, datTocDoVideo, bo } = dung([cham(0, 0), cham(1, 1500, 2000, 0, 2000), cham(2, 6000, 2000, 0, 4000)])
    bo.tick()
    s.t = 1500
    bo.tick()
    expect(datTocDoVideo.mock.calls).toEqual([[0.75]])
    s.t = 3000
    bo.tick()
    expect(datTocDoVideo.mock.calls).toEqual([[0.75], [1]])
  })

  it('segment with tocDoVideo 1 or absent → no rate change', () => {
    const { s, datTocDoVideo, bo } = dung([{ ...seg(0, 0, 1000), tocDoVideo: 1 }, seg(1, 2000, 1000)])
    bo.tick()
    s.t = 2000
    bo.tick()
    expect(datTocDoVideo).not.toHaveBeenCalled()
  })

  it('odd v = 0.88 the player floors to 0.85 → the offset is mapped with 0.85, the rate actually running', () => {
    const { s, nguon, datTocDoVideo, bo } = dung([cham(0, 0, 2000, 0, 0, 0.88)], { chay: buoc })
    s.t = 850
    bo.tick()
    expect(datTocDoVideo.mock.calls).toEqual([[0.88]])
    expect(nguon.phat).toHaveBeenCalledWith(0, expect.closeTo(1000), expect.closeTo(1000))
  })

  it('viewer rate not 1 → tocDoVideo ignored: no rate change, offset 1:1, the clip still plays to its end', () => {
    const { s, nguon, datTocDoVideo, bo } = dung([cham(0, 1000)], { tocDo: 1.5 })
    s.t = 1300
    bo.tick()
    expect(datTocDoVideo).not.toHaveBeenCalled()
    expect(nguon.phat).toHaveBeenCalledWith(0, 300, 1700)
  })

  describe('no slowdown in force: the clip outruns its window', () => {
    it('leaving the window into a gap keeps the clip; its own end stops it, the duck stays', () => {
      const { s, duck, bo, dungCua } = dung([cham(0, 0)], { tocDo: 1.5 })
      // Steps under 1.5 s: without a clock, a bigger jump between ticks reads as a seek.
      for (const t of [0, 1000, 1600, 2500]) {
        s.t = t
        bo.tick()
      }
      // At 1.5x the 2000 ms clip spans 3000 ms of video, past the 1500 ms window.
      expect(dungCua(0)).not.toHaveBeenCalled()
      s.t = 3100
      bo.tick()
      expect(dungCua(0)).toHaveBeenCalledTimes(1)
      expect(duck.mock.calls).toEqual([[true]])
    })

    it('the next segment starting cuts the outrunning clip', () => {
      const { s, nguon, bo, dungCua } = dung([cham(0, 0), cham(1, 2000, 2000, 1)], { tocDo: 1.5 })
      bo.tick()
      s.t = 1000
      bo.tick()
      s.t = 1600
      bo.tick()
      expect(dungCua(0)).not.toHaveBeenCalled()
      s.t = 2000
      bo.tick()
      expect(dungCua(0)).toHaveBeenCalledTimes(1)
      expect(nguon.phat).toHaveBeenLastCalledWith(1, 0, 2000)
    })

    it('a seek during the overrun cuts the clip', () => {
      let dongHo = 0
      const { s, duck, bo, dungCua } = dung([cham(0, 0)], { tocDo: 1.5, dongHo: () => dongHo })
      bo.tick()
      s.t = 1650
      dongHo = 1100
      bo.tick()
      expect(dungCua(0)).not.toHaveBeenCalled()
      s.t = 9000
      dongHo = 1150
      bo.tick()
      expect(dungCua(0)).toHaveBeenCalledTimes(1)
      expect(duck.mock.calls).toEqual([[true]])
    })

    it('an old segment (no tocDoVideo) is still cut at its window, as before', () => {
      const segments: DubtrackSegment[] = [{ i: 0, file: 0, offset: 0, dur: 2000, playStart: 0, playDur: 1500 }]
      const { s, nguon, bo, dungCua } = dung(segments, { tocDo: 1.5 })
      bo.tick()
      expect(nguon.phat).toHaveBeenCalledWith(0, 0, 1500)
      s.t = 1600
      bo.tick()
      expect(dungCua(0)).toHaveBeenCalledTimes(1)
    })
  })

  describe('refusal (the player reports it later through tuChoiTocDo)', () => {
    it('odd v < 0.875 refused → snaps to 0.75 on the next tick without restarting the clip; later odd segments ask 0.75 directly', () => {
      const segs = [cham(0, 0, 2000, 0, 0, 0.8), cham(1, 5000, 2000, 0, 2000, 0.85)]
      const { s, nguon, datTocDoVideo, bo } = dung(segs)
      bo.tick()
      bo.tuChoiTocDo(0.8)
      s.t = 50
      bo.tick()
      expect(datTocDoVideo.mock.calls).toEqual([[0.8], [0.75]])
      expect(nguon.phat).toHaveBeenCalledTimes(1)
      expect(nguon.phat).toHaveBeenCalledWith(0, 0, 2000)
      s.t = 3000
      bo.tick()
      s.t = 5000
      bo.tick()
      expect(datTocDoVideo.mock.calls).toEqual([[0.8], [0.75], [1], [0.75]])
    })

    it('odd v >= 0.875 refused → slowdown skipped (rate 1), and the clip then outruns its window', () => {
      const { s, datTocDoVideo, bo, dungCua } = dung([cham(0, 0, 2000, 0, 0, 0.9)])
      bo.tick()
      bo.tuChoiTocDo(0.9)
      s.t = 50
      bo.tick()
      expect(datTocDoVideo.mock.calls).toEqual([[0.9], [1]])
      s.t = 1000
      bo.tick()
      s.t = 1850
      bo.tick()
      expect(dungCua(0)).not.toHaveBeenCalled()
    })

    it('0.75 refused → that segment plays at 1; the next slowed segment tries 0.75 again', () => {
      const { s, datTocDoVideo, bo } = dung([cham(0, 0), cham(1, 5000, 2000, 0, 2000)])
      bo.tick()
      bo.tuChoiTocDo(0.75)
      s.t = 50
      bo.tick()
      s.t = 100
      bo.tick()
      expect(datTocDoVideo.mock.calls).toEqual([[0.75], [1]])
      s.t = 5000
      bo.tick()
      expect(datTocDoVideo.mock.calls).toEqual([[0.75], [1], [0.75]])
    })

    it('a stale refusal (for a rate no longer in force) is ignored', () => {
      const { s, datTocDoVideo, bo } = dung([cham(0, 0)])
      bo.tick()
      s.t = 2000
      bo.tick()
      bo.tuChoiTocDo(0.75)
      s.t = 2050
      bo.tick()
      expect(datTocDoVideo.mock.calls).toEqual([[0.75], [1]])
    })

    it('no player to ask (null) → plays 1:1 and does not switch to steps only', () => {
      let coPlayer = false
      const segs = [cham(0, 0, 2000, 0, 0, 0.8), cham(1, 5000, 2000, 0, 2000, 0.8)]
      const { s, nguon, datTocDoVideo, bo } = dung(segs, { chay: (v) => (coPlayer ? v : null) })
      s.t = 300
      bo.tick()
      expect(nguon.phat).toHaveBeenCalledWith(0, 300, 1700)
      coPlayer = true
      s.t = 5000
      bo.tick()
      expect(datTocDoVideo).toHaveBeenLastCalledWith(0.8)
    })
  })

  it('dung() inside a slowed segment (pause, end, toggle off, unmount) restores 1; the next tick re-applies 0.75 at the mapped offset', () => {
    const { s, nguon, datTocDoVideo, bo } = dung([cham(0, 0)])
    bo.tick()
    bo.dung()
    expect(datTocDoVideo.mock.calls).toEqual([[0.75], [1]])
    s.t = 750
    bo.tick()
    expect(datTocDoVideo.mock.calls).toEqual([[0.75], [1], [0.75]])
    expect(nguon.phat).toHaveBeenLastCalledWith(0, 1000, 1000)
  })

  it('dung() with no slowdown applied does not touch the rate', () => {
    const { datTocDoVideo, bo } = dung([seg(0, 0, 1000)])
    bo.tick()
    bo.dung()
    expect(datTocDoVideo).not.toHaveBeenCalled()
  })

  it('late tick while slowed: video drifts 0.75 × clock → not a seek (no stop and replay)', () => {
    let dongHo = 0
    const { s, nguon, bo } = dung([cham(0, 0, 12_000)], { dongHo: () => dongHo })
    bo.tick()
    dongHo = 8000
    s.t = 6000
    bo.tick()
    expect(nguon.phat).toHaveBeenCalledTimes(1)
  })

  it('doiTocDoNguoiXem back to 1 while slowed → 0.75 asked again, the clip keeps playing (no rewind)', () => {
    const { s, nguon, datTocDoVideo, bo, dungCua } = dung([cham(0, 0)])
    bo.tick()
    s.t = 300
    bo.doiTocDoNguoiXem()
    bo.tick()
    expect(dungCua(0)).not.toHaveBeenCalled()
    expect(nguon.phat).toHaveBeenCalledTimes(1)
    expect(datTocDoVideo.mock.calls).toEqual([[0.75], [0.75]])
  })

  it('doiTocDoNguoiXem to 1.5 while slowed → no rate call (YouTube already runs 1.5), no rewind, no restore on dung', () => {
    const { s, nguon, datTocDoVideo, bo } = dung([cham(0, 0)])
    bo.tick()
    s.t = 300
    s.tocDo = 1.5
    bo.doiTocDoNguoiXem()
    bo.tick()
    expect(datTocDoVideo.mock.calls).toEqual([[0.75]])
    expect(nguon.phat).toHaveBeenCalledTimes(1)
    bo.dung()
    expect(datTocDoVideo.mock.calls).toEqual([[0.75]])
  })
})

describe('taoDongBo — waiting for late audio', () => {
  /** `s.chuaCo`: segment indexes whose buffer is not ready; `s.gio`: the wall clock. */
  function cho(segments: DubtrackSegment[], opts: { dongHo?: () => number; tocDo?: number } = {}) {
    const s = { t: 0, gio: 0, chuaCo: new Set<number>(), dangSinh: false }
    const nguon = taoNguonGhiAm()
    const choAm = vi.fn()
    const duck = vi.fn()
    const onDoan = vi.fn()
    const bo = taoDongBo({
      segments,
      layThoiGianMs: () => s.t,
      layDongHoMs: opts.dongHo,
      layTocDo: opts.tocDo === undefined ? undefined : () => opts.tocDo as number,
      coAm: (i) => !s.chuaCo.has(i),
      choAm,
      dangSinh: () => s.dangSinh,
      layGioMs: () => s.gio,
      nguon,
      duck,
      onDoan,
    })
    const tickTai = (...ts: number[]) => {
      for (const t of ts) {
        s.t = t
        bo.tick()
      }
    }
    return { s, nguon, choAm, duck, onDoan, bo, tickTai }
  }
  const haiDoan = () => [seg(0, 0, 1000), seg(1, 2000, 1000, 1, 500)]

  it('exports the wait thresholds', () => {
    expect(CHO_TRUOC_MS).toBe(300)
    expect(CHO_TOI_DA_MS).toBe(20_000)
  })

  it('audio of the next segment missing 200 ms before it → choAm(true) once, no phat; ready → choAm(false), then plays at its offset', () => {
    const { s, nguon, choAm, bo, tickTai } = cho(haiDoan())
    s.chuaCo.add(1)
    tickTai(0, 1000)
    expect(choAm).not.toHaveBeenCalled()
    tickTai(1800, 1800, 1800)
    expect(choAm.mock.calls).toEqual([[true]])
    expect(nguon.phat).toHaveBeenCalledTimes(1)
    s.chuaCo.delete(1)
    bo.tick()
    expect(choAm.mock.calls).toEqual([[true], [false]])
    tickTai(2000)
    expect(nguon.phat).toHaveBeenLastCalledWith(1, 500, 1000)
    expect(choAm).toHaveBeenCalledTimes(2)
  })

  it('a next segment further than CHO_TRUOC_MS away does not wait yet', () => {
    const { s, choAm, tickTai } = cho(haiDoan())
    s.chuaCo.add(1)
    tickTai(0, 1000, 1699)
    expect(choAm).not.toHaveBeenCalled()
    tickTai(1700)
    expect(choAm.mock.calls).toEqual([[true]])
  })

  it('seek into a segment without audio → waits with the old clip stopped; ready → plays from the mapped offset on that tick', () => {
    const { s, nguon, choAm, bo, tickTai } = cho([seg(0, 0, 1000), seg(1, 5000, 2000, 1, 300)])
    s.chuaCo.add(1)
    tickTai(0)
    const dung0 = nguon.phat.mock.results[0]?.value as ReturnType<typeof vi.fn>
    tickTai(5600)
    expect(choAm.mock.calls).toEqual([[true]])
    expect(dung0).toHaveBeenCalledTimes(1)
    expect(nguon.phat).toHaveBeenCalledTimes(1)
    s.chuaCo.delete(1)
    bo.tick()
    expect(choAm.mock.calls).toEqual([[true], [false]])
    expect(nguon.phat).toHaveBeenLastCalledWith(1, 900, 1400)
  })

  it('the wait still applies at a viewer rate other than 1', () => {
    const { s, choAm, tickTai } = cho(haiDoan(), { tocDo: 1.5 })
    s.chuaCo.add(1)
    tickTai(0, 1000, 1800)
    expect(choAm.mock.calls).toEqual([[true]])
  })

  it('nguoiXemPhat during a wait → no resume call, the segment plays (silent) and is never waited again', () => {
    const { s, nguon, choAm, bo, tickTai } = cho(haiDoan())
    s.chuaCo.add(1)
    tickTai(0, 1000, 1800)
    bo.nguoiXemPhat()
    tickTai(1800, 2000)
    expect(nguon.phat).toHaveBeenLastCalledWith(1, 500, 1000)
    // Seek back before it and come up to it again, audio still missing.
    tickTai(0, 1000, 1800, 2000)
    expect(choAm.mock.calls).toEqual([[true]])
  })

  it('nguoiXemDung during a wait, then the audio arrives → no choAm(false): only a wait we started resumes itself', () => {
    const { s, choAm, bo, tickTai } = cho(haiDoan())
    s.chuaCo.add(1)
    tickTai(0, 1000, 1800)
    bo.nguoiXemDung()
    tickTai(1800)
    s.chuaCo.delete(1)
    tickTai(1800, 1800)
    s.gio = 30_000
    tickTai(1800)
    expect(choAm.mock.calls).toEqual([[true]])
  })

  it('abandons after CHO_TOI_DA_MS of wall time → choAm(false, true) once; the segment then plays silent without a second wait', () => {
    const { s, nguon, choAm, tickTai } = cho(haiDoan())
    s.chuaCo.add(1)
    tickTai(0, 1000, 1800)
    s.gio = 20_000
    tickTai(1800)
    expect(choAm.mock.calls).toEqual([[true]])
    s.gio = 20_001
    tickTai(1800)
    expect(choAm.mock.calls).toEqual([[true], [false, true]])
    s.gio = 50_000
    tickTai(1800, 2000)
    expect(nguon.phat).toHaveBeenLastCalledWith(1, 500, 1000)
    expect(choAm).toHaveBeenCalledTimes(2)
  })

  describe('generation behind (dangSinh)', () => {
    it('past the last segment while generating → choAm(true); not generating → no wait', () => {
      const a = cho([seg(0, 0, 1000)])
      a.tickTai(0, 1000, 1200)
      expect(a.choAm).not.toHaveBeenCalled()

      const b = cho([seg(0, 0, 1000)])
      b.s.dangSinh = true
      b.tickTai(0, 999)
      expect(b.choAm).not.toHaveBeenCalled()
      b.tickTai(1000)
      expect(b.choAm.mock.calls).toEqual([[true]])
    })

    it('themDoan with a ready segment just ahead → choAm(false), and it plays when reached', () => {
      const { s, nguon, choAm, bo, tickTai } = cho([seg(0, 0, 1000)])
      s.dangSinh = true
      tickTai(0, 1000)
      bo.themDoan([seg(1, 1100, 1000, 1)])
      tickTai(1000)
      expect(choAm.mock.calls).toEqual([[true], [false]])
      tickTai(1100)
      expect(nguon.phat).toHaveBeenLastCalledWith(1, 0, 1000)
    })

    it('themDoan with a segment just ahead whose audio is not ready → the same wait goes on, abandoned 20 s after it began', () => {
      const { s, choAm, bo, tickTai } = cho([seg(0, 0, 1000)])
      s.dangSinh = true
      s.chuaCo.add(1)
      tickTai(0, 1000)
      s.gio = 10_000
      bo.themDoan([seg(1, 1100, 1000, 1)])
      tickTai(1000)
      s.gio = 20_000
      tickTai(1000)
      expect(choAm.mock.calls).toEqual([[true]])
      s.gio = 20_001
      tickTai(1000)
      expect(choAm.mock.calls).toEqual([[true], [false, true]])
    })

    it('themDoan whose first segment is far ahead → resume now; that segment still gets its own wait if its audio is late', () => {
      const { s, choAm, bo, tickTai } = cho([seg(0, 0, 1000)])
      s.dangSinh = true
      s.chuaCo.add(1)
      tickTai(0, 1000)
      bo.themDoan([seg(1, 9000, 1000, 1)])
      tickTai(1000)
      expect(choAm.mock.calls).toEqual([[true], [false]])
      tickTai(2000, 3000, 4000, 5000, 6000, 7000, 8000, 8700)
      expect(choAm.mock.calls).toEqual([[true], [false], [true]])
    })

    it('generation wait abandoned, then themDoan whose first segment has late audio → that segment gets its own wait', () => {
      const { s, choAm, bo, tickTai } = cho([seg(0, 0, 1000)])
      s.dangSinh = true
      tickTai(0, 1000)
      s.gio = 20_001
      tickTai(1000)
      expect(choAm.mock.calls).toEqual([[true], [false, true]])
      tickTai(2000, 3000)
      s.chuaCo.add(1)
      bo.themDoan([seg(1, 5000, 1000, 1)])
      tickTai(4000, 4800)
      expect(choAm.mock.calls).toEqual([[true], [false, true], [true]])
    })

    it('a seek far past the generated part waits and is abandoned after 20 s, never silent forever', () => {
      let dongHo = 0
      const { s, choAm, tickTai } = cho([seg(0, 0, 1000)], { dongHo: () => dongHo })
      s.dangSinh = true
      tickTai(0)
      dongHo = 50
      tickTai(60_000)
      expect(choAm.mock.calls).toEqual([[true]])
      s.gio = 20_001
      tickTai(60_000)
      expect(choAm.mock.calls).toEqual([[true], [false, true]])
      s.gio = 25_000
      tickTai(60_100, 60_200)
      expect(choAm).toHaveBeenCalledTimes(2)
    })
  })

  describe('themDoan', () => {
    it('appends without mutating the caller array; a later segment plays', () => {
      const segments = haiDoan()
      const { nguon, bo, tickTai } = cho(segments)
      bo.themDoan([seg(2, 4000, 1000, 2, 100)])
      expect(segments).toHaveLength(2)
      tickTai(4000)
      expect(nguon.phat).toHaveBeenLastCalledWith(2, 100, 1000)
    })

    it('throws on a playStart below the last one, or on a batch that does not ascend, and appends nothing', () => {
      const { nguon, bo, tickTai } = cho(haiDoan())
      expect(() => bo.themDoan([seg(2, 1500, 500)])).toThrow('themDoan: playStart decreased')
      expect(() => bo.themDoan([seg(2, 4000, 500), seg(3, 3500, 500)])).toThrow('themDoan: playStart decreased')
      tickTai(4000)
      expect(nguon.phat).not.toHaveBeenCalled()
    })
  })

  it('a throttled tick (wall clock and video both jump 5 s) landing > CHO_TRUOC_MS before a segment without audio → no wait', () => {
    let dongHo = 0
    const { s, nguon, choAm, tickTai } = cho([seg(0, 0, 9000), seg(1, 10_000, 1000, 1)], { dongHo: () => dongHo })
    s.chuaCo.add(1)
    tickTai(4600)
    dongHo = 5000
    s.gio = 5000
    // 9600 is 400 ms before segment 1: a wall-time look-ahead (5 s more ticks of delay) would wait here.
    tickTai(9600)
    expect(choAm).not.toHaveBeenCalled()
    expect(nguon.phat).toHaveBeenCalledTimes(1)
  })

  it('wall clock jumps alone never start or abandon anything while video time is inside a segment with audio', () => {
    const { s, choAm, tickTai } = cho([seg(0, 0, 10_000), seg(1, 10_000, 1000, 1)])
    s.chuaCo.add(1)
    tickTai(100)
    for (const gio of [5000, 30_000, 120_000]) {
      s.gio = gio
      tickTai(100)
    }
    expect(choAm).not.toHaveBeenCalled()
  })

  describe('a pause we caused keeps the duck and the highlight', () => {
    /** Back to back: the look-ahead never fires inside segment 0, so the wait starts inside segment 1. Next one far. */
    const lienNhau = () => [seg(0, 0, 1000), seg(1, 1000, 1000, 1, 200), seg(2, 9000, 1000, 2), seg(3, 20_000, 1000, 3)]

    it('a wait starting inside a segment right after the previous one: no duck(false), no onDoan(null) until it resumes', () => {
      const { s, nguon, choAm, duck, onDoan, bo, tickTai } = cho(lienNhau())
      s.chuaCo.add(1)
      tickTai(0, 500)
      const dung0 = nguon.phat.mock.results[0]?.value as ReturnType<typeof vi.fn>
      const duckTruoc = duck.mock.calls.length
      const onDoanTruoc = onDoan.mock.calls.length
      // The first tick inside segment 1 lands 100 ms in (ticks are not aligned to playStart).
      tickTai(1100)
      expect(choAm.mock.calls).toEqual([[true]])
      expect(dung0).toHaveBeenCalledTimes(1)
      tickTai(1100, 1100)
      s.chuaCo.delete(1)
      bo.tick()
      expect(choAm.mock.calls).toEqual([[true], [false]])
      expect(duck.mock.calls.slice(duckTruoc)).not.toContainEqual([false])
      expect(onDoan.mock.calls.slice(onDoanTruoc)).not.toContainEqual([null])
      expect(onDoan).toHaveBeenLastCalledWith(expect.objectContaining({ i: 1 }))
      expect(nguon.phat).toHaveBeenLastCalledWith(1, 300, 900)
    })

    it('a seek during a wait to a segment with audio → resume, and it plays', () => {
      const { s, nguon, choAm, tickTai } = cho(lienNhau())
      s.chuaCo.add(1)
      tickTai(0, 500, 1000)
      tickTai(9500)
      expect(choAm.mock.calls).toEqual([[true], [false]])
      expect(nguon.phat).toHaveBeenLastCalledWith(2, 500, 500)
    })

    it('a seek during a wait to another segment without audio → the same wait, 20 s counted from its start', () => {
      const { s, nguon, choAm, tickTai } = cho(lienNhau())
      s.chuaCo.add(1)
      s.chuaCo.add(3)
      tickTai(0, 500, 1000)
      s.gio = 15_000
      tickTai(20_100)
      expect(choAm.mock.calls).toEqual([[true]])
      expect(nguon.phat).toHaveBeenCalledTimes(1)
      s.gio = 20_001
      tickTai(20_100)
      expect(choAm.mock.calls).toEqual([[true], [false, true]])
    })
  })

  it('dung() during a wait drops it: the audio arriving later does not resume the video', () => {
    const { s, choAm, bo, tickTai } = cho(haiDoan())
    s.chuaCo.add(1)
    tickTai(0, 1000, 1800)
    bo.dung()
    s.chuaCo.delete(1)
    tickTai(1800, 2000)
    expect(choAm.mock.calls).toEqual([[true]])
  })

  it('coAm given but no choAm → no waiting at all, segments play as before', () => {
    const nguon = taoNguonGhiAm()
    let t = 0
    const bo = taoDongBo({ segments: haiDoan(), layThoiGianMs: () => t, coAm: () => false, dangSinh: () => true, nguon, duck: vi.fn(), onDoan: vi.fn() })
    for (const x of [0, 1000, 1800, 2000]) {
      t = x
      bo.tick()
    }
    expect(nguon.phat).toHaveBeenLastCalledWith(1, 500, 1000)
  })
})
