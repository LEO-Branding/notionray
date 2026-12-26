import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ThanhPhatNen, { dinhDangThoiGian } from './ThanhPhatNen'
import {
  baoTrangThai,
  dangKyDieuKhien,
  dong,
  giao,
  layPhatNen,
  phat as phatStore,
  type DuLieuPhatNen,
  type TrangThaiPlayer,
} from '../../blocknote/blocks/youtube/phatNen'
import type { PlayerProps } from '../../blocknote/blocks/youtube/Player'
import { ghiCheDo } from '../../blocknote/blocks/youtube/tuyChonNoi'
import type { Dubtrack } from '../../blocknote/blocks/youtube/youtubeModel'

interface DkGia {
  layThoiGianMs: ReturnType<typeof vi.fn>
  tamDung: ReturnType<typeof vi.fn>
  tua: ReturnType<typeof vi.fn>
  phat: ReturnType<typeof vi.fn>
  datAmLuongGoc: ReturnType<typeof vi.fn>
}

const mo = vi.hoisted(() => ({
  montaj: 0,
  propsCuoi: null as unknown,
  dk: null as unknown,
}))

vi.mock('../../blocknote/blocks/youtube/Player', async () => {
  const { useEffect } = await import('react')
  return {
    default: function PlayerGia(p: PlayerProps) {
      mo.propsCuoi = p
      useEffect(() => {
        mo.montaj += 1
        const dk = {
          layThoiGianMs: vi.fn(() => 0),
          tamDung: vi.fn(),
          tua: vi.fn(),
          phat: vi.fn(),
          datAmLuongGoc: vi.fn(),
          chonBan: vi.fn(),
        }
        mo.dk = dk
        if (p.dieuKhienRef) p.dieuKhienRef.current = dk
        return () => {
          if (p.dieuKhienRef) p.dieuKhienRef.current = null
        }
      }, [p.dieuKhienRef])
      return <div data-testid="player-gia" />
    },
  }
})

const DOAN = [
  { batDauMs: 1_000, ketThucMs: 3_000, goc: 'hello', viet: 'xin chao' },
  { batDauMs: 5_000, ketThucMs: 7_000, goc: 'bye', viet: 'tam biet' },
]

function duLieu(them: Partial<DuLieuPhatNen> = {}): DuLieuPhatNen {
  return {
    pageId: 'p1',
    videoId: 'v1',
    giong: 'g1',
    nhanGiong: 'Ngọc · VieNeu',
    dubtrack: {} as Dubtrack,
    doan: DOAN,
    batDauMs: 12_000,
    ...them,
  }
}

function tt(them: Partial<TrangThaiPlayer> = {}): TrangThaiPlayer {
  return { dangChay: false, thoiGianMs: 0, thoiLuongMs: 190_000, coLongTieng: true, amBiChan: false, ...them }
}

function dung(them: { tieuDe?: string | null; onVeTrang?: (id: string) => void } = {}) {
  const onVeTrang = them.onVeTrang ?? vi.fn()
  act(() => giao(duLieu()))
  const tieuDe = them.tieuDe === undefined ? 'Bài của tôi' : them.tieuDe
  const r = render(<ThanhPhatNen tieuDeTrang={() => tieuDe} onVeTrang={onVeTrang} />)
  return { onVeTrang, ...r }
}

const dk = () => mo.dk as DkGia

describe('dinhDangThoiGian', () => {
  it.each([
    [65_000, '1:05'],
    [3_725_000, '1:02:05'],
    [Number.NaN, '0:00'],
    [-5, '0:00'],
    [0, '0:00'],
  ])('%s -> %s', (ms, ra) => {
    expect(dinhDangThoiGian(ms)).toBe(ra)
  })
})

describe('ThanhPhatNen', () => {
  beforeEach(() => {
    mo.montaj = 0
    mo.dk = null
    localStorage.clear()
  })
  afterEach(() => {
    act(() => dong())
    dangKyDieuKhien(null)
  })

  it('loi am cua Player hien o dai phu de; null thi xoa; phien moi khong thua huong', () => {
    dung()
    const baoLoi = (thongBao: string | null) => act(() => (mo.propsCuoi as PlayerProps).onLoiAm?.(thongBao))
    expect(screen.queryByTestId('phat-nen-loi-am')).toBeNull()
    baoLoi('Âm thanh lồng tiếng bị lỗi')
    expect(screen.getByTestId('phat-nen-loi-am')).toHaveTextContent('Âm thanh lồng tiếng bị lỗi')
    expect(screen.getByTestId('phat-nen-loi-am')).toHaveAttribute('role', 'alert')
    baoLoi(null)
    expect(screen.queryByTestId('phat-nen-loi-am')).toBeNull()
    expect(screen.getByTestId('phat-nen-phu-de')).toBeInTheDocument()
    baoLoi('Lỗi khác')
    act(() => giao(duLieu({ batDauMs: 0 })))
    expect(screen.queryByTestId('phat-nen-loi-am')).toBeNull()
  })

  it('hien tieu de trang va nhan giong', () => {
    dung()
    expect(screen.getByTestId('phat-nen-tieu-de')).toHaveTextContent('Bài của tôi')
    expect(screen.getByTestId('phat-nen-giong')).toHaveTextContent('Ngọc · VieNeu')
  })

  it('tieu de rong hien Không có tiêu đề', () => {
    dung({ tieuDe: '' })
    expect(screen.getByTestId('phat-nen-tieu-de')).toHaveTextContent('Không có tiêu đề')
  })

  it('nut phat doi nhan theo dangChay va goi phat/tamDung', async () => {
    dung()
    const nut = screen.getByTestId('phat-nen-phat')
    expect(nut).toHaveTextContent('Phát')
    await userEvent.click(nut)
    expect(dk().phat).toHaveBeenCalledTimes(1)
    act(() => baoTrangThai(tt({ dangChay: true })))
    expect(screen.getByTestId('phat-nen-phat')).toHaveTextContent('Tạm dừng')
    await userEvent.click(screen.getByTestId('phat-nen-phat'))
    expect(dk().tamDung).toHaveBeenCalledTimes(1)
  })

  it('thanh tien do: max = thoiLuongMs, doi -> tua(ms); thoi gian 0:42 / 3:10', () => {
    dung()
    act(() => baoTrangThai(tt({ thoiGianMs: 42_000 })))
    const r = screen.getByTestId('phat-nen-tien-do')
    expect(r).toHaveAttribute('max', '190000')
    expect(screen.getByTestId('phat-nen-thoi-gian')).toHaveTextContent('0:42 / 3:10')
    fireEvent.change(r, { target: { value: '60000' } })
    expect(dk().tua).toHaveBeenCalledWith(60_000)
  })

  it('tieng goc bat dau o gia tri da luu va doi -> datAmLuongGoc tren ref cua thanh', () => {
    localStorage.setItem('youtube.amLuongGoc', '35')
    dung()
    const r = screen.getByTestId('phat-nen-am-luong-goc') as HTMLInputElement
    expect(r.value).toBe('35')
    fireEvent.change(r, { target: { value: '60' } })
    expect(dk().datAmLuongGoc).toHaveBeenCalledWith(60)
    expect((screen.getByTestId('phat-nen-am-luong-goc') as HTMLInputElement).value).toBe('60')
  })

  // The 768-1023px rule in phatNen.css hides the label by this class; without it that rule is dead.
  it('nhan Tieng goc mang class an o tablet va van dat ten cho thanh am luong', () => {
    dung()
    expect(screen.getByText('Tiếng gốc').classList.contains('phat-nen-am-luong-ten')).toBe(true)
    expect(screen.getByLabelText('Tiếng gốc')).toBe(screen.getByTestId('phat-nen-am-luong-goc'))
  })

  it('phu de la viet cua doan hien tai, rong ngoai doan', () => {
    dung()
    expect(screen.getByTestId('phat-nen-phu-de')).toBeEmptyDOMElement()
    act(() => baoTrangThai(tt({ thoiGianMs: 1_500 })))
    expect(screen.getByTestId('phat-nen-phu-de')).toHaveTextContent('xin chao')
    act(() => baoTrangThai(tt({ thoiGianMs: 4_000 })))
    expect(screen.getByTestId('phat-nen-phu-de')).toBeEmptyDOMElement()
  })

  it('Về trang video goi onVeTrang(pageId)', async () => {
    const { onVeTrang } = dung()
    await userEvent.click(screen.getByTestId('phat-nen-ve-trang'))
    expect(onVeTrang).toHaveBeenCalledWith('p1')
  })

  it('ve trang bi tat khi trang khong con; thanh van hien', () => {
    dung({ tieuDe: null })
    expect(screen.getByTestId('phat-nen-ve-trang')).toBeDisabled()
    expect(screen.getByTestId('phat-nen')).toBeInTheDocument()
  })

  it('dong lam rong kho', async () => {
    dung()
    await userEvent.click(screen.getByTestId('phat-nen-dong'))
    expect(layPhatNen()).toBeNull()
  })

  it('bam de nghe tiep: amBiChan thay nut phat; bam -> phat()', async () => {
    dung()
    act(() => baoTrangThai(tt({ amBiChan: true })))
    expect(screen.queryByTestId('phat-nen-phat')).toBeNull()
    const nut = screen.getByTestId('phat-nen-bam-nghe')
    expect(nut).toHaveTextContent('▶ Bấm để nghe tiếp')
    await userEvent.click(nut)
    expect(dk().phat).toHaveBeenCalledTimes(1)
  })

  it('phien moi mount lai Player', () => {
    dung()
    expect(mo.montaj).toBe(1)
    act(() => giao(duLieu({ batDauMs: 0 })))
    expect(mo.montaj).toBe(2)
  })

  it('Player nhan batDauMs, tuPhat, trongNen', () => {
    dung()
    expect(mo.propsCuoi).toMatchObject({ batDauMs: 12_000, tuPhat: true, trongNen: true, videoId: 'v1' })
  })

  it('dang ky dieu khien khi mount, huy khi unmount', () => {
    const { unmount } = dung()
    const gia = dk()
    act(() => phatStore())
    expect(gia.phat).toHaveBeenCalledTimes(1)
    unmount()
    act(() => phatStore())
    expect(gia.phat).toHaveBeenCalledTimes(1)
  })
})

describe('ThanhPhatNen mobile', () => {
  const goc = window.matchMedia
  beforeEach(() => {
    mo.dk = null
    localStorage.clear()
    window.matchMedia = ((q: string) => ({
      matches: q === '(max-width: 767px)',
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia
  })
  afterEach(() => {
    window.matchMedia = goc
    act(() => dong())
    dangKyDieuKhien(null)
  })

  it('mobile thanh gon: seek, Tieng goc, Ve trang, x chi nam trong sheet sau khi mo rong', async () => {
    dung()
    expect(screen.getByTestId('phat-nen-tieu-de')).toHaveTextContent('Bài của tôi')
    expect(screen.getByTestId('phat-nen-phat')).toBeInTheDocument()
    for (const id of ['phat-nen-tien-do', 'phat-nen-am-luong-goc', 'phat-nen-ve-trang', 'phat-nen-dong'])
      expect(screen.queryByTestId(id)).toBeNull()
    await userEvent.click(screen.getByTestId('phat-nen-mo-rong'))
    const sheet = screen.getByTestId('phat-nen-sheet')
    for (const id of ['phat-nen-tien-do', 'phat-nen-am-luong-goc', 'phat-nen-ve-trang', 'phat-nen-dong'])
      expect(sheet).toContainElement(screen.getByTestId(id))
    await userEvent.click(screen.getByTestId('phat-nen-mo-rong'))
    expect(screen.queryByTestId('phat-nen-sheet')).toBeNull()
  })

  it('thu gon thi tam dung va an o; phat thi hien lai o roi phat()', async () => {
    dung()
    const gia = dk()
    expect(screen.getByTestId('phat-nen-o')).not.toHaveAttribute('hidden')
    await userEvent.click(screen.getByTestId('phat-nen-thu-gon'))
    expect(gia.tamDung).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('phat-nen-o')).toHaveAttribute('hidden')
    expect(screen.getByTestId('player-gia')).toBeInTheDocument()
    expect(mo.montaj).toBeGreaterThan(0)
    await userEvent.click(screen.getByTestId('phat-nen-phat'))
    expect(gia.phat).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('phat-nen-o')).not.toHaveAttribute('hidden')
  })

  it('thu gon truoc khi co dieu khien: bao dangChay sau do van tam dung, o van an', async () => {
    dung()
    const gia = dk()
    // Controller not registered yet, as before the Player is ready.
    dangKyDieuKhien(null)
    await userEvent.click(screen.getByTestId('phat-nen-thu-gon'))
    expect(gia.tamDung).not.toHaveBeenCalled()
    dangKyDieuKhien({ current: gia as never })
    act(() => baoTrangThai(tt({ dangChay: true })))
    expect(gia.tamDung).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('phat-nen-o')).toHaveAttribute('hidden')
  })

  it('thu gon thi go cho danh san cho o; phat lai hoac dong thanh thi tra ve', async () => {
    dung()
    expect(document.documentElement.dataset.phatNenAn).toBeUndefined()
    await userEvent.click(screen.getByTestId('phat-nen-thu-gon'))
    expect(document.documentElement.dataset.phatNenAn).toBe('co')
    await userEvent.click(screen.getByTestId('phat-nen-phat'))
    expect(document.documentElement.dataset.phatNenAn).toBeUndefined()
    await userEvent.click(screen.getByTestId('phat-nen-thu-gon'))
    act(() => dong())
    expect(document.documentElement.dataset.phatNenAn).toBeUndefined()
  })

  it('Bam de nghe tiep cung hien lai o', async () => {
    dung()
    await userEvent.click(screen.getByTestId('phat-nen-thu-gon'))
    act(() => baoTrangThai(tt({ amBiChan: true })))
    await userEvent.click(screen.getByTestId('phat-nen-bam-nghe'))
    expect(screen.getByTestId('phat-nen-o')).not.toHaveAttribute('hidden')
  })

  it('phien moi hien lai o da thu gon', async () => {
    dung()
    await userEvent.click(screen.getByTestId('phat-nen-thu-gon'))
    act(() => giao(duLieu({ batDauMs: 0 })))
    expect(screen.getByTestId('phat-nen-o')).not.toHaveAttribute('hidden')
  })

  it('nut thu gon nam ngoai khung video, cung dai voi phu de', () => {
    dung()
    const nut = screen.getByTestId('phat-nen-thu-gon')
    expect(nut.closest('.phat-nen-video')).toBeNull()
    expect(nut.parentElement).toHaveClass('phat-nen-chan')
    expect(nut.parentElement).toContainElement(screen.getByTestId('phat-nen-phu-de'))
  })

  it('mobile: xem nghe chi trong sheet', async () => {
    dung()
    const bar = screen.getByTestId('phat-nen')
    expect(screen.queryByTestId('phat-nen-che-do')).toBeNull()
    await userEvent.click(screen.getByTestId('phat-nen-mo-rong'))
    const nhom = screen.getByTestId('phat-nen-che-do')
    expect(bar.querySelectorAll('[data-testid="phat-nen-che-do"]')).toHaveLength(1)
    const hanhDong = screen.getByTestId('phat-nen-sheet').querySelector('.phat-nen-hanh-dong')
    expect(hanhDong).toContainElement(nhom)
    expect(hanhDong).toContainElement(screen.getByTestId('phat-nen-ve-trang'))
    expect(hanhDong).toContainElement(screen.getByTestId('phat-nen-dong'))
  })

  it('mobile nghe khong doi cho phu de', () => {
    dung()
    act(() => ghiCheDo('nghe'))
    expect(screen.getByTestId('phat-nen-o')).toContainElement(screen.getByTestId('phat-nen-phu-de'))
    expect(screen.getByTestId('phat-nen-giong').closest('.phat-nen-thongtin')).not.toBeNull()
    expect(screen.getByTestId('phat-nen-o')).not.toContainElement(screen.getByTestId('phat-nen-giong'))
  })

  it('mobile nghe: thu gon van tam dung', async () => {
    dung()
    act(() => ghiCheDo('nghe'))
    const gia = dk()
    await userEvent.click(screen.getByTestId('phat-nen-thu-gon'))
    expect(gia.tamDung).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('phat-nen-o')).toHaveAttribute('hidden')
  })

  it('desktop khong co nut thu gon hay mo rong', () => {
    window.matchMedia = goc
    dung()
    expect(screen.queryByTestId('phat-nen-thu-gon')).toBeNull()
    expect(screen.queryByTestId('phat-nen-mo-rong')).toBeNull()
  })
})

describe('ThanhPhatNen — Xem / Nghe', () => {
  beforeEach(() => {
    mo.montaj = 0
    mo.dk = null
    localStorage.clear()
    ghiCheDo('xem')
  })
  afterEach(() => {
    act(() => dong())
    dangKyDieuKhien(null)
    localStorage.clear()
    ghiCheDo('xem')
  })

  it('nut xem nghe tren thanh desktop', async () => {
    dung()
    const nhom = screen.getByTestId('phat-nen-che-do')
    expect(nhom).toHaveAttribute('role', 'group')
    expect(nhom).toHaveAttribute('aria-label', 'Chế độ xem')
    expect(nhom.parentElement).toHaveClass('phat-nen-hanh-dong')
    expect(nhom.nextElementSibling).toBe(screen.getByTestId('phat-nen-ve-trang'))
    expect(screen.getByTestId('phat-nen-che-do-xem')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('phat-nen-che-do-nghe')).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(screen.getByTestId('phat-nen-che-do-nghe'))
    expect(localStorage.getItem('youtube.cheDo')).toBe('nghe')
    expect(screen.getByTestId('phat-nen').dataset.cheDo).toBe('nghe')
    expect(document.documentElement.dataset.phatNenCheDo).toBe('nghe')
    expect(screen.getByTestId('phat-nen-che-do-nghe')).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByTestId('phat-nen-che-do-xem'))
    expect(screen.getByTestId('phat-nen').dataset.cheDo).toBe('xem')
    expect(document.documentElement.dataset.phatNenCheDo).toBeUndefined()
  })

  it('nghe: phu de thay giong tren thanh', () => {
    dung()
    act(() => baoTrangThai(tt({ thoiGianMs: 1_500 })))
    act(() => ghiCheDo('nghe'))
    const phuDe = screen.getByTestId('phat-nen-phu-de')
    expect(phuDe).toHaveTextContent('xin chao')
    expect(phuDe).toHaveClass('phat-nen-phu-de-thanh')
    expect(phuDe.closest('.phat-nen-thongtin')).not.toBeNull()
    const giong = screen.getByTestId('phat-nen-giong')
    expect(giong).toHaveTextContent('Ngọc · VieNeu')
    expect(giong.closest('[data-testid="phat-nen-o"]')).not.toBeNull()
    expect(giong.closest('.phat-nen-chan')).not.toBeNull()
  })

  it('loi am van o dai duoi o khi nghe', () => {
    dung()
    act(() => ghiCheDo('nghe'))
    act(() => (mo.propsCuoi as PlayerProps).onLoiAm?.('Âm thanh lỗi'))
    const loi = screen.getByTestId('phat-nen-loi-am')
    expect(loi.closest('[data-testid="phat-nen-o"]')).not.toBeNull()
    expect(screen.getByTestId('phat-nen-o').querySelector('.phat-nen-chan [data-testid="phat-nen-giong"]')).toBeNull()
  })

  it('dong thanh thi go co che do', () => {
    localStorage.setItem('youtube.cheDo', 'nghe')
    ghiCheDo('nghe')
    dung()
    expect(document.documentElement.dataset.phatNenCheDo).toBe('nghe')
    act(() => dong())
    expect(document.documentElement.dataset.phatNenCheDo).toBeUndefined()
  })

  it('doi o block thi thanh doi theo', () => {
    dung()
    expect(screen.getByTestId('phat-nen').dataset.cheDo).toBe('xem')
    act(() => ghiCheDo('nghe'))
    expect(screen.getByTestId('phat-nen').dataset.cheDo).toBe('nghe')
  })

  it('doi che do khong mount lai Player', async () => {
    dung()
    expect(mo.montaj).toBe(1)
    await userEvent.click(screen.getByTestId('phat-nen-che-do-nghe'))
    await userEvent.click(screen.getByTestId('phat-nen-che-do-xem'))
    expect(mo.montaj).toBe(1)
  })
})
