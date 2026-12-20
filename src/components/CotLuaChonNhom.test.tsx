import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import CotLuaChonNhom, { THONG_DIEP_KHONG_KHOP } from './CotLuaChonNhom'
import {
  MAX_COT_LUA_CHON,
  MAX_KY_TU,
  MAX_LUA_CHON,
  parseCauHinhCot,
  serializeCauHinhCot,
  type CauHinhCot,
} from '../blocknote/cot/cotModel'

const LUAT_MAU = {
  cot: 'Hạn',
  phep: 'truocHomNay' as const,
  giaTri: '',
  giaTri2: '',
  mau: '#d92d20',
  to: 'nen' as const,
}

function dung(cauHinh: CauHinhCot, tenCotTrongTrang: string[] | null = null, biKhoa = false) {
  const onGhi = vi.fn()
  const { container } = render(
    <CotLuaChonNhom
      cauHinh={cauHinh}
      tenCotTrongTrang={tenCotTrongTrang}
      biKhoa={biKhoa}
      onGhi={onGhi}
    />,
  )
  return { onGhi, container }
}

const MOT_COT: CauHinhCot = { luat: [], luaChon: [{ cot: 'Trạng thái', luaChon: ['Xong'] }] }

describe('CotLuaChonNhom', () => {
  it('chưa khai cột nào → hiện lời mời, không dòng nào', () => {
    dung({ luat: [], luaChon: [] })
    expect(screen.getByTestId('cot-lua-chon-trong')).toBeTruthy()
    expect(screen.queryAllByTestId('cot-lua-chon-dong')).toHaveLength(0)
  })

  it('hiện đủ số cột và đủ số mục của từng cột', () => {
    dung({ luat: [], luaChon: [{ cot: 'A', luaChon: ['x', 'y'] }, { cot: 'B', luaChon: [] }] })
    expect(screen.getAllByTestId('cot-lua-chon-dong')).toHaveLength(2)
    expect(screen.getAllByTestId('cot-muc')).toHaveLength(2)
  })

  it('"Thêm cột" giữ nguyên luật màu và các cột đang có', () => {
    const { onGhi } = dung({ luat: [LUAT_MAU], luaChon: [{ cot: 'A', luaChon: [] }] })
    screen.getByTestId('cot-them-cot-lua-chon').click()
    expect(onGhi).toHaveBeenCalledTimes(1)
    const moi = onGhi.mock.calls[0][0] as CauHinhCot
    expect(moi.luat).toHaveLength(1)
    expect(moi.luaChon).toHaveLength(2)
    expect(moi.luaChon[1]).toEqual({ cot: '', luaChon: [''] })
  })

  it('sửa tên cột báo lên NGAY, không đợi rời ô', async () => {
    const { onGhi } = dung(MOT_COT)
    await userEvent.type(screen.getByTestId('cot-lua-chon-ten-cot'), 'X')
    expect((onGhi.mock.calls[0][0] as CauHinhCot).luaChon[0].cot).toBe('Trạng tháiX')
  })

  it('gõ dấu cách qua đúng vòng lưu-đọc thật: KHÔNG bị nuốt', async () => {
    // Vòng thật của app: onGhi → serialize → parse → prop mới. Ca này là lưới
    // duy nhất bắt được `.trim()` lẻn vào tầng model.
    let cauHinh: CauHinhCot = { luat: [], luaChon: [{ cot: '', luaChon: [] }] }
    const onGhi = vi.fn((c: CauHinhCot) => {
      cauHinh = parseCauHinhCot(serializeCauHinhCot(c)!)
      rerender(
        <CotLuaChonNhom cauHinh={cauHinh} tenCotTrongTrang={null} biKhoa={false} onGhi={onGhi} />,
      )
    })
    const { rerender } = render(
      <CotLuaChonNhom cauHinh={cauHinh} tenCotTrongTrang={null} biKhoa={false} onGhi={onGhi} />,
    )
    await userEvent.type(screen.getByTestId('cot-lua-chon-ten-cot'), 'Hạng mục')
    expect(cauHinh.luaChon[0].cot).toBe('Hạng mục')
  })

  it('sửa một mục chỉ đụng đúng mục đó', async () => {
    const { onGhi } = dung({ luat: [], luaChon: [{ cot: 'A', luaChon: ['x', 'y'] }] })
    await userEvent.type(screen.getAllByTestId('cot-muc')[1], 'z')
    expect((onGhi.mock.calls[0][0] as CauHinhCot).luaChon[0].luaChon).toEqual(['x', 'yz'])
  })

  it('xoá một mục giữ nguyên các mục còn lại', () => {
    const { onGhi } = dung({ luat: [], luaChon: [{ cot: 'A', luaChon: ['x', 'y', 'z'] }] })
    screen.getAllByTestId('cot-xoa-muc')[1].click()
    expect((onGhi.mock.calls[0][0] as CauHinhCot).luaChon[0].luaChon).toEqual(['x', 'z'])
  })

  it('xoá một cột giữ nguyên các cột còn lại và luật màu', () => {
    const { onGhi } = dung({
      luat: [LUAT_MAU],
      luaChon: [{ cot: 'A', luaChon: [] }, { cot: 'B', luaChon: [] }],
    })
    screen.getAllByTestId('cot-xoa-cot-lua-chon')[0].click()
    const moi = onGhi.mock.calls[0][0] as CauHinhCot
    expect(moi.luaChon.map((c) => c.cot)).toEqual(['B'])
    expect(moi.luat).toHaveLength(1)
  })

  it('ô nhập chặn ở ĐÚNG trần ký tự của model, không phải số chép tay', () => {
    dung(MOT_COT)
    expect(screen.getByTestId('cot-lua-chon-ten-cot').getAttribute('maxlength')).toBe(String(MAX_KY_TU))
    expect(screen.getAllByTestId('cot-muc')[0].getAttribute('maxlength')).toBe(String(MAX_KY_TU))
  })

  it('đủ trần CỘT → nút "Thêm cột" tắt và nói rõ lý do', () => {
    const day = Array.from({ length: MAX_COT_LUA_CHON }, (_, i) => ({ cot: `c${i}`, luaChon: [] }))
    dung({ luat: [], luaChon: day })
    expect((screen.getByTestId('cot-them-cot-lua-chon') as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByTestId('cot-lua-chon-day').textContent).toContain(String(MAX_COT_LUA_CHON))
  })

  it('đủ trần MỤC của một cột → nút "Thêm lựa chọn" của CHÍNH cột đó tắt, cột khác không', () => {
    const day = Array.from({ length: MAX_LUA_CHON }, (_, i) => `m${i}`)
    dung({ luat: [], luaChon: [{ cot: 'A', luaChon: day }, { cot: 'B', luaChon: [] }] })
    const nut = screen.getAllByTestId('cot-them-muc') as HTMLButtonElement[]
    expect(nut[0].disabled).toBe(true)
    expect(nut[1].disabled).toBe(false)
    expect(screen.getByTestId('cot-muc-day').textContent).toContain(String(MAX_LUA_CHON))
  })

  it('cột trỏ tên không có trong trang → cảnh báo tại dòng đó, ĐÚNG câu dùng chung', () => {
    dung(MOT_COT, ['Hạng mục'])
    // Xem lý do ở ca cùng tên trong `CauHinhCotPanel.test.tsx`.
    expect(screen.getByTestId('cot-lua-chon-khong-khop')).toHaveTextContent(THONG_DIEP_KHONG_KHOP())
  })

  it('cột trỏ đúng (khác hoa/thường, khác dạng Unicode) → KHÔNG cảnh báo', () => {
    dung(MOT_COT, ['  trạng thái  '.normalize('NFD')])
    expect(screen.queryByTestId('cot-lua-chon-khong-khop')).toBeNull()
  })

  it('chưa biết trang có cột nào (null) → KHÔNG cảnh báo', () => {
    dung(MOT_COT, null)
    expect(screen.queryByTestId('cot-lua-chon-khong-khop')).toBeNull()
  })

  it('cột chưa điền tên → KHÔNG cảnh báo (đang soạn, không phải trỏ hụt)', () => {
    dung({ luat: [], luaChon: [{ cot: '  ', luaChon: [] }] }, [])
    expect(screen.queryByTestId('cot-lua-chon-khong-khop')).toBeNull()
  })

  it('mỗi dòng cột có tên cho trình đọc màn hình', () => {
    dung(MOT_COT)
    expect(screen.getByRole('group', { name: 'Cột có lựa chọn 1' })).toBeTruthy()
  })

  // Vế đối xứng của `CauHinhCotPanel.test.tsx`: `biKhoa` phải khoá CẢ cụm
  // này, không chỉ cụm luật màu — hai cụm cùng sống trong một `cauHinhCot`.
  describe('biKhoa — cấu hình do bản mới hơn đặt', () => {
    // N6: liệt kê `data-testid` bằng tay từng bị bỏ sót ô mới thêm về sau —
    // suy thẳng từ DOM thay vì danh sách cứng, chốt danh sách KHÔNG RỖNG trước
    // khi lặp để tránh xanh rỗng ruột.
    function dieuKhien(container: HTMLElement): HTMLElement[] {
      const ds = Array.from(container.querySelectorAll<HTMLElement>('input, select, button'))
      expect(ds.length, 'phải có ít nhất một ô nhập/nút để ca này có ý nghĩa').toBeGreaterThan(0)
      return ds
    }

    // N3: CotLuaChonNhom CỐ Ý KHÔNG tự vẽ dải thông báo — nó luôn sống trong
    // `CauHinhCotPanel`, và dải của panel đó đã phủ cả cụm này. Component này
    // chỉ còn phải `disabled` đúng mọi ô nhập/nút của nó.
    it('bật → KHÔNG tự vẽ dải thông báo, nhưng khoá MỌI ô nhập/nút', () => {
      const { container } = dung(MOT_COT, null, true)
      expect(screen.queryByTestId('cot-lua-chon-bi-khoa')).not.toBeInTheDocument()
      for (const el of dieuKhien(container)) {
        expect(el, el.outerHTML).toBeDisabled()
      }
    })

    it('tắt → không ô nào bị khoá', () => {
      const { container } = dung(MOT_COT)
      expect(screen.queryByTestId('cot-lua-chon-bi-khoa')).not.toBeInTheDocument()
      for (const el of dieuKhien(container)) {
        expect(el, el.outerHTML).not.toBeDisabled()
      }
    })
  })
})
