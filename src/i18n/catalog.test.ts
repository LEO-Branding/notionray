import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { duyet } from '../test/doThiImport'
import type { Vung } from './kieu'
import { CAC_VUNG_APP } from './vungApp'
import { CAC_VUNG_CONG_KHAI } from './vungCongKhai'

// Kiểu chỉ khoá cây khoá của vi theo en; tham số {ten} và việc file vi có mặt thì
// typecheck không thấy — test này đứng thay.

type La = Map<string, string>

function phang(nut: unknown, tienTo = '', ra: La = new Map()): La {
  for (const [k, v] of Object.entries(nut as Record<string, unknown>)) {
    const duong = tienTo + k
    if (typeof v === 'string') ra.set(duong, v)
    else phang(v, duong + '.', ra)
  }
  return ra
}

const thamSo = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

const VUNG = Object.keys(CAC_VUNG_APP) as Vung[]

describe('catalog en/vi', () => {
  it.each(VUNG)('vùng %s: cùng cây khoá (vi được bỏ .one) và cùng tham số {ten}', async (vung) => {
    const en = phang((await CAC_VUNG_APP[vung]('en')).default)
    const vi = phang((await CAC_VUNG_APP[vung]('vi')).default)
    expect(en.size).toBeGreaterThan(0)
    const thieu = [...en.keys()].filter((k) => !vi.has(k) && !k.endsWith('.one'))
    const thua = [...vi.keys()].filter((k) => !en.has(k))
    expect({ thieu, thua }).toEqual({ thieu: [], thua: [] })
    for (const [k, chuoiVi] of vi) {
      expect(thamSo(chuoiVi), k).toEqual(thamSo(en.get(k)!))
    }
  })

  it('không khoá nào chứa dấu chấm (t() tách đường theo dấu chấm)', async () => {
    for (const vung of VUNG) {
      for (const lang of ['en', 'vi'] as const) {
        const ten: string[] = []
        const duyet = (nut: unknown) => {
          for (const [k, v] of Object.entries(nut as Record<string, unknown>)) {
            ten.push(k)
            if (typeof v !== 'string') duyet(v)
          }
        }
        duyet((await CAC_VUNG_APP[vung](lang)).default)
        expect(ten.filter((k) => k.includes('.')), `${lang}/${vung}`).toEqual([])
      }
    }
  })

  it('nhóm có `one` thì có `other` (tSo rơi về `other`, thiếu thì hiện khoá thô)', async () => {
    for (const vung of VUNG) {
      for (const lang of ['en', 'vi'] as const) {
        const thieu: string[] = []
        const duyetNhom = (nut: Record<string, unknown>, duong: string) => {
          for (const [k, v] of Object.entries(nut)) {
            if (typeof v === 'string') continue
            const con = v as Record<string, unknown>
            if ('one' in con && !('other' in con)) thieu.push(duong + k)
            duyetNhom(con, duong + k + '.')
          }
        }
        duyetNhom((await CAC_VUNG_APP[vung](lang)).default as Record<string, unknown>, '')
        expect(thieu, `${lang}/${vung}`).toEqual([])
      }
    }
  })
})

/** Vùng của mọi lời gọi t()/tSo() trong `ma` mà không nằm trong `choPhep`. */
function vungNgoai(ma: string, choPhep: Set<string>): string[] {
  return [...ma.matchAll(/\btS?o?\(\s*['"`]([\w-]+)\./g)].map((m) => m[1]).filter((v) => !choPhep.has(v))
}

describe('/p/ chỉ dùng vùng nó nạp', () => {
  it('phép quét bắt được lời gọi sang vùng chưa nạp', () => {
    const choPhep = new Set(['congKhai'])
    expect(vungNgoai("t('khung.sidebar.moi')", choPhep)).toEqual(['khung'])
    expect(vungNgoai("tSo('khung.trang.soTrang', n)", choPhep)).toEqual(['khung'])
    expect(vungNgoai('t(`khung.seo.loi.${ma}`)', choPhep)).toEqual(['khung'])
    expect(vungNgoai("t('congKhai.khungTai.dangTai')", choPhep)).toEqual([])
  })

  const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

  // duyet() không đi theo import.meta.glob nên plugins/*/public.ts nằm ngoài phép duyệt này;
  // hiện không file nào trong đó gọi t().
  it('mọi file trong đồ thị import của main-public (kể cả import()) chỉ gọi t()/tSo() với khoá của CAC_VUNG_CONG_KHAI', () => {
    const choPhep = new Set(Object.keys(CAC_VUNG_CONG_KHAI))
    const sai: string[] = []
    let soLoiGoi = 0
    const daTham = [...duyet(path.join(SRC, 'public', 'main-public.tsx'))].map((f) => path.relative(SRC, f).replace(/\\/g, '/'))
    for (const rel of daTham) {
      if (!/\.tsx?$/.test(rel)) continue
      const ma = readFileSync(path.join(SRC, rel), 'utf8')
      soLoiGoi += [...ma.matchAll(/\btS?o?\(\s*['"`]([\w-]+)\./g)].length
      for (const v of vungNgoai(ma, choPhep)) sai.push(`${rel}: ${v}`)
    }
    expect(soLoiGoi).toBeGreaterThan(50)
    for (const f of ['components/Skeleton.tsx', 'components/LazyChunkBoundary.tsx', 'components/Editor.tsx']) {
      expect(daTham, f).toContain(f)
    }
    // Barrel `../i18n` kéo vungApp, mà import.meta.glob của nó gói mọi vùng app (kể cả khung) vào /p/.
    expect(daTham).not.toContain('i18n/vungApp.ts')
    expect(sai).toEqual([])
  })
})
