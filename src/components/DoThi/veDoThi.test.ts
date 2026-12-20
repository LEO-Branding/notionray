import { describe, expect, it } from 'vitest'
import type { KetQuaCum } from './cumDoThi'
import type { TrangThaiNhin } from './rendererDoThi'
import {
  ALPHA_MO,
  ALPHA_MO_CO_LAP,
  alphaLapLanh,
  alphaNhanTheoZoom,
  alphaMuot,
  alphaNode,
  chonNhan,
  chonNhan3D,
  noiChuoiMo,
  TRAN_CHUOI_MO,
  heSoTho,
  tapSang,
  THOI_GIAN_MO_MS,
  type TrangThaiSang,
  type UngVienNhan,
} from './veDoThi'

const keCan = new Map<string, Set<string>>([
  ['a', new Set(['b', 'c'])],
  ['b', new Set(['a'])],
  ['c', new Set(['a'])],
  ['d', new Set(['e'])],
  ['e', new Set(['d'])],
])

const kq = {
  cheDoCum: 'tuDong',
  cumCua: new Map([['a', 0], ['b', 0], ['d', 1], ['e', 1]]),
  cum: [],
  hubIds: new Set<string>(),
} as unknown as KetQuaCum

const tt = (p: Partial<TrangThaiNhin> = {}): TrangThaiNhin => ({
  hoverId: null,
  tapTrungId: null,
  cumCoLap: null,
  ...p,
})

describe('tapSang', () => {
  it('trả null khi không có gì hoạt động', () => {
    expect(tapSang(tt(), keCan, kq)).toBeNull()
  })

  it('hover a sáng a và các láng giềng', () => {
    expect([...tapSang(tt({ hoverId: 'a' }), keCan, kq)!].sort()).toEqual(['a', 'b', 'c'])
  })

  it('hover thắng tập trung', () => {
    const s = tapSang(tt({ hoverId: 'd', tapTrungId: 'a' }), keCan, kq)!
    expect([...s].sort()).toEqual(['d', 'e'])
  })

  it('tập trung dùng khi không hover', () => {
    const s = tapSang(tt({ tapTrungId: 'a' }), keCan, kq)!
    expect([...s].sort()).toEqual(['a', 'b', 'c'])
  })

  it('cô lập cụm 1 sáng đúng thành viên', () => {
    expect([...tapSang(tt({ cumCoLap: 1 }), keCan, kq)!].sort()).toEqual(['d', 'e'])
  })

  it('hover + cô lập lấy giao', () => {
    const s = tapSang(tt({ hoverId: 'a', cumCoLap: 0 }), keCan, kq)!
    expect([...s].sort()).toEqual(['a', 'b'])
  })

  it('tâm nằm ngoài cụm đang cô lập → sáng cả cụm, không mờ hết', () => {
    // Focus a (cluster 0), legend isolates cluster 1: {a,b,c} ∩ {d,e} would be empty.
    expect([...tapSang(tt({ tapTrungId: 'a', cumCoLap: 1 }), keCan, kq)!].sort()).toEqual(['d', 'e'])
    // A neighbour inside the cluster does not shrink it to that neighbour either.
    expect([...tapSang(tt({ hoverId: 'c', cumCoLap: 0 }), keCan, kq)!].sort()).toEqual(['a', 'b'])
  })
})

describe('alphaNode', () => {
  it('node sáng thì 1', () => {
    expect(alphaNode('a', null, tt())).toBe(1)
    expect(alphaNode('a', new Set(['a']), tt({ hoverId: 'a' }))).toBe(1)
  })

  it('mờ do hover thì 0.18', () => {
    expect(alphaNode('z', new Set(['a']), tt({ hoverId: 'a' }))).toBe(ALPHA_MO)
    expect(ALPHA_MO).toBe(0.18)
  })

  it('mờ chỉ do cô lập thì 0.1', () => {
    expect(alphaNode('z', new Set(['a']), tt({ cumCoLap: 0 }))).toBe(ALPHA_MO_CO_LAP)
    expect(ALPHA_MO_CO_LAP).toBe(0.1)
  })

  it('hover + cô lập: node ngoài cả hai vẫn 0.18', () => {
    const t = tt({ hoverId: 'd', cumCoLap: 1 })
    expect(alphaNode('a', tapSang(t, keCan, kq), t)).toBe(ALPHA_MO)
  })

  it('tâm tập trung nằm ngoài cụm cô lập: cô lập một mình làm mờ nó', () => {
    // tapSang ignores a centre outside the isolated cluster, yet alphaNode still sees
    // tapTrungId !== null and picks the harder 0.18 over ALPHA_MO_CO_LAP. Pinned as-is.
    const t = tt({ tapTrungId: 'a', cumCoLap: 1 })
    const sang = tapSang(t, keCan, kq)
    expect(sang).toEqual(new Set(['d', 'e']))
    expect(alphaNode('b', sang, t)).toBe(ALPHA_MO)
  })
})

describe('alphaMuot', () => {
  const truoc = { sang: null, tt: tt() }
  const nay = { sang: new Set(['a']) as ReadonlySet<string>, tt: tt({ hoverId: 'a' }) }
  it('mờ dần từ alpha cũ về 0.18 trong 150 ms', () => {
    expect(THOI_GIAN_MO_MS).toBe(150)
    expect(alphaMuot('z', nay, truoc, 1000, 1000, false)).toBe(1)
    const giua = alphaMuot('z', nay, truoc, 1075, 1000, false)
    expect(giua).toBeGreaterThan(ALPHA_MO)
    expect(giua).toBeLessThan(1)
    expect(alphaMuot('z', nay, truoc, 1150, 1000, false)).toBe(ALPHA_MO)
    expect(alphaMuot('z', nay, truoc, 5000, 1000, false)).toBe(ALPHA_MO)
  })
  it('sáng lại dần khi rời hover; node luôn sáng giữ nguyên 1', () => {
    expect(alphaMuot('z', truoc, nay, 1075, 1000, false)).toBeGreaterThan(ALPHA_MO)
    expect(alphaMuot('a', nay, truoc, 1075, 1000, false)).toBe(1)
  })
  it('đổi đích giữa chừng bắt đầu từ alpha đang hiển thị, không giật về đích cũ', () => {
    // Fade to dim began at 1000; at 1075 the pointer leaves: the way back starts from the mid value.
    const giua = alphaMuot('z', nay, truoc, 1075, 1000, false)
    const daMo = { ...nay, truoc, t0: 1000 }
    expect(alphaMuot('z', truoc, daMo, 1075, 1075, false)).toBeCloseTo(giua)
    expect(alphaMuot('z', truoc, daMo, 1100, 1075, false)).toBeGreaterThan(giua)
    expect(alphaMuot('z', truoc, daMo, 1225, 1075, false)).toBe(1)
  })
  it('giảm chuyển động hoặc không có trạng thái trước → đích ngay', () => {
    expect(alphaMuot('z', nay, truoc, 1000, 1000, true)).toBe(ALPHA_MO)
    expect(alphaMuot('z', nay, null, 1000, 1000, false)).toBe(ALPHA_MO)
  })
  it('đồng hồ lùi hoặc không hữu hạn không ném và không vượt khoảng [đích, đầu]', () => {
    expect(alphaMuot('z', nay, truoc, 900, 1000, false)).toBe(1)
    expect(alphaMuot('z', nay, truoc, NaN, 1000, false)).toBe(ALPHA_MO)
  })
})

describe('noiChuoiMo', () => {
  const doSau = (s: { truoc?: unknown } | null | undefined): number => {
    let n = 0
    for (let c = s; c && (c as { truoc?: unknown }).truoc; c = (c as { truoc: { truoc?: unknown } }).truoc) n++
    return n
  }
  it('quét liên tục >= 4 lần trong 150 ms: chuỗi không vượt trần, alpha vẫn trong khoảng', () => {
    const dsTt = ['a', 'b', 'c', 'a', 'b', 'c', 'a'].map((h) => ({
      sang: new Set([h]) as ReadonlySet<string>, tt: tt({ hoverId: h }),
    }))
    let mo: { truoc: TrangThaiSang | null; t0: number } = { truoc: null, t0: 0 }
    for (let i = 1; i < dsTt.length; i++) {
      const now = 1000 + i * 10
      mo = { truoc: noiChuoiMo(mo, dsTt[i - 1]!, now), t0: now }
      expect(doSau(mo.truoc)).toBeLessThanOrEqual(TRAN_CHUOI_MO)
    }
    for (const id of ['a', 'b', 'c', 'z']) {
      for (const now of [1060, 1100, 1160, 1300]) {
        const v = alphaMuot(id, dsTt.at(-1)!, mo.truoc, now, mo.t0, false)
        expect(v).toBeGreaterThanOrEqual(ALPHA_MO)
        expect(v).toBeLessThanOrEqual(1)
      }
    }
  })
  it('fade đã xong thì chuỗi cũ bị bỏ', () => {
    const x = { sang: null, tt: tt() }
    const dang = { truoc: x, t0: 1000 }
    expect(noiChuoiMo(dang, x, 1200).truoc).toBeNull()
  })
})

describe('alphaNhanTheoZoom', () => {
  it('0 dưới ngưỡng, tuyến tính tới 1 tại 1.5x ngưỡng', () => {
    expect(alphaNhanTheoZoom(1)).toBe(0)
    expect(alphaNhanTheoZoom(1.4)).toBe(0)
    expect(alphaNhanTheoZoom(2.1)).toBe(1)
    expect(alphaNhanTheoZoom(5)).toBe(1)
    expect(alphaNhanTheoZoom(1.75)).toBeCloseTo(0.5, 5)
  })
})

describe('chonNhan', () => {
  const nhan = (id: string, x: number, uuTien: number) => ({ id, x, y: 0, rong: 10, cao: 10, uuTien })

  it('bỏ nhãn ưu tiên thấp khi hai hộp chồng nhau', () => {
    const r = chonNhan([nhan('thap', 5, 1), nhan('cao', 0, 9)])
    expect([...r]).toEqual(['cao'])
  })

  it('giữ cả hai khi rời nhau', () => {
    expect(chonNhan([nhan('a', 0, 1), nhan('b', 50, 2)])).toEqual(new Set(['a', 'b']))
  })

  it('ưu tiên bằng nhau: giữ nhãn đứng trước trong đầu vào', () => {
    expect([...chonNhan([nhan('truoc', 0, 3), nhan('sau', 5, 3)])]).toEqual(['truoc'])
    expect([...chonNhan([nhan('sau', 5, 3), nhan('truoc', 0, 3)])]).toEqual(['sau'])
  })

  it('hai hộp chạm đúng cạnh không tính là chồng', () => {
    expect(chonNhan([nhan('a', 0, 2), nhan('b', 10, 1)])).toEqual(new Set(['a', 'b']))
    const duoi = { id: 'd', x: 0, y: 10, rong: 10, cao: 10, uuTien: 1 }
    expect(chonNhan([nhan('a', 0, 2), duoi])).toEqual(new Set(['a', 'd']))
  })

  it('tương đương bản ngây thơ cũ trên 200 tập ứng viên ngẫu nhiên (thứ tự giữ cũng khớp)', () => {
    const chonNhanCu = (ungVien: readonly UngVienNhan[]): Set<string> => {
      const giu: UngVienNhan[] = []
      for (const u of [...ungVien].sort((a, b) => b.uuTien - a.uuTien)) {
        const chong = giu.some(
          (k) => u.x < k.x + k.rong && k.x < u.x + u.rong && u.y < k.y + k.cao && k.y < u.y + u.cao,
        )
        if (!chong) giu.push(u)
      }
      return new Set(giu.map((u) => u.id))
    }
    let seed = 12345
    const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296
    for (let lan = 0; lan < 200; lan++) {
      const n = 1 + Math.floor(rnd() * 80)
      const ds: UngVienNhan[] = Array.from({ length: n }, (_, i) => ({
        id: `n${i}`,
        x: Math.round(rnd() * 400 - 200),
        y: Math.round(rnd() * 200 - 100),
        rong: Math.round(rnd() * 60),
        cao: Math.round(rnd() * 14),
        uuTien: Math.floor(rnd() * 5),
      }))
      expect([...chonNhan(ds)]).toEqual([...chonNhanCu(ds)])
    }
  })
})

describe('chuyển động', () => {
  it('giảm chuyển động thì hệ số thở bằng 1', () => {
    expect(heSoTho(1234, 0.5, true)).toBe(1)
  })

  it('hệ số thở nằm trong 1 ± 0.08', () => {
    for (let i = 0; i < 100; i++) {
      const h = heSoTho(i * 97, 1, false)
      expect(h).toBeGreaterThanOrEqual(0.92 - 1e-9)
      expect(h).toBeLessThanOrEqual(1.08 + 1e-9)
    }
  })

  it('alphaLapLanh nằm trong [0.78, 1]', () => {
    for (let i = 0; i < 100; i++) {
      const a = alphaLapLanh(i * 131, 2, false)
      expect(a).toBeGreaterThanOrEqual(0.78 - 1e-9)
      expect(a).toBeLessThanOrEqual(1)
    }
    expect(alphaLapLanh(500, 2, true)).toBe(1)
  })
})

describe('chonNhan3D', () => {
  const u = (id: string, x: number, y: number, uuTien: number) => ({ id, x, y, rong: 50, cao: 10, uuTien })
  it('chồng nhau giữ ưu tiên cao hơn', () => {
    expect([...chonNhan3D([u('thap', 0, 0, 1), u('cao', 10, 0, 9)], 400, 300)]).toEqual(['cao'])
  })
  it('hộp lọt ra ngoài [0, rong]×[0, cao] bị bỏ, kể cả khi ưu tiên cao', () => {
    const r = chonNhan3D([u('trai', -1, 50, 9), u('phai', 360, 50, 9), u('tren', 50, -1, 9), u('duoi', 50, 295, 9), u('ok', 100, 100, 1)], 400, 300)
    expect([...r]).toEqual(['ok'])
  })
  it('toạ độ NaN bị bỏ', () => {
    expect(chonNhan3D([u('nan', NaN, 0, 1)], 400, 300).size).toBe(0)
  })
})
