import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import CauHinhCotPanel from './CauHinhCotPanel'
import { THONG_DIEP_KHONG_KHOP } from './CotLuaChonNhom'
import {
  CAU_HINH_RONG,
  LA_PHEP_HOP_LE,
  MAX_KY_TU,
  MAX_LUAT,
  parseCauHinhCot,
  serializeCauHinhCot,
  type CauHinhCot,
  type LuatMau,
} from '../blocknote/cot/cotModel'

const luat: LuatMau = {
  cot: 'Hạn',
  phep: 'truocHomNay',
  giaTri: '',
  giaTri2: '',
  mau: '#d92d20',
  to: 'nen',
}

/** Cấu hình chỉ gồm mấy luật truyền vào — `luaChon` không thuộc phạm vi panel. */
function cauHinh(...ds: LuatMau[]): CauHinhCot {
  return { luat: ds, luaChon: [] }
}

function dung(over: Partial<React.ComponentProps<typeof CauHinhCotPanel>> = {}) {
  const onGhi = vi.fn()
  const onLoi = vi.fn()
  render(
    <CauHinhCotPanel
      cauHinh={CAU_HINH_RONG}
      tenCotTrongTrang={['Hạng mục', 'Hạn']}
      biKhoa={false}
      onGhi={onGhi}
      onGhiDe={vi.fn()}
      onLoi={onLoi}
      {...over}
    />,
  )
  return { onGhi, onLoi }
}

/** Cấu hình cuối cùng mà panel báo lên ở lượt gọi thứ `lan` (0 = lượt đầu). */
function ghiLan(onGhi: ReturnType<typeof vi.fn>, lan = 0): CauHinhCot {
  return onGhi.mock.calls[lan][0] as CauHinhCot
}

describe('CauHinhCotPanel', () => {
  it('chưa có luật nào → hiện lời mời, không hiện dòng luật', () => {
    dung()
    expect(screen.getByTestId('cot-trong')).toBeInTheDocument()
    expect(screen.queryAllByTestId('cot-luat-dong')).toHaveLength(0)
  })

  it('cụm và từng dòng luật đều có tên cho trình đọc màn hình', () => {
    // Mọi dòng dùng chung một bộ nhãn ô ("Tên cột", "Điều kiện"…): không có tên
    // nhóm thì nghe xong cả panel vẫn không biết đang ở luật nào.
    dung({ cauHinh: cauHinh(luat) })
    expect(screen.getByRole('group', { name: 'Tô màu ô trong bảng' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Luật 1' })).toBeInTheDocument()
  })

  it('hiện đủ số dòng luật đang có, không còn lời mời', () => {
    dung({ cauHinh: cauHinh(luat, { ...luat, cot: 'Hạng mục' }) })
    expect(screen.getAllByTestId('cot-luat-dong')).toHaveLength(2)
    expect(screen.queryByTestId('cot-trong')).not.toBeInTheDocument()
  })

  it('bấm "Thêm luật" gọi onGhi với một luật mới', () => {
    const { onGhi } = dung()
    fireEvent.click(screen.getByTestId('cot-them-luat'))
    expect(onGhi).toHaveBeenCalledTimes(1)
    expect(ghiLan(onGhi).luat).toHaveLength(1)
  })

  // `bang` với `giaTri` rỗng
  // khớp MỌI ô rỗng của cột, nên luật mới mặc định `bang` làm màu nhảy ra ở các
  // ô trống ngay khi người dùng vừa gõ xong tên cột — trước cả khi họ kịp khai
  // điều kiện. `khongRong` không có bẫy đó.
  it('luật mới mặc định phép "khongRong", KHÔNG phải "bang"', () => {
    const { onGhi } = dung()
    fireEvent.click(screen.getByTestId('cot-them-luat'))
    expect(ghiLan(onGhi).luat[0].phep).toBe('khongRong')
  })

  it('"Thêm luật" giữ nguyên các luật đang có và cả danh sách lựa chọn', () => {
    const { onGhi } = dung({
      cauHinh: { luat: [luat], luaChon: [{ cot: 'Trạng thái', luaChon: ['Xong'] }] },
    })
    fireEvent.click(screen.getByTestId('cot-them-luat'))
    const c = ghiLan(onGhi)
    expect(c.luat).toHaveLength(2)
    expect(c.luat[0]).toEqual(luat)
    // `luaChon` không có mặt trong panel này, nhưng nó SỐNG trong cùng một
    // `cauHinhCot`: đánh rơi ở đây là xoá dữ liệu người dùng không nhìn thấy.
    expect(c.luaChon).toEqual([{ cot: 'Trạng thái', luaChon: ['Xong'] }])
  })

  it('xoá một luật gọi onGhi với danh sách còn lại', () => {
    const { onGhi } = dung({ cauHinh: cauHinh(luat, { ...luat, cot: 'Trạng thái' }) })
    fireEvent.click(screen.getAllByTestId('cot-xoa-luat')[0])
    const c = ghiLan(onGhi)
    expect(c.luat).toHaveLength(1)
    expect(c.luat[0].cot).toBe('Trạng thái')
  })

  it('sửa tên cột báo lên ngay, không đợi rời ô', () => {
    const { onGhi } = dung({ cauHinh: cauHinh(luat) })
    fireEvent.change(screen.getByTestId('cot-ten-cot'), { target: { value: 'Hạn chót' } })
    expect(ghiLan(onGhi).luat[0].cot).toBe('Hạn chót')
  })

  // Ca DUY NHẤT đi qua đúng vòng của production. Mọi ca khác trong file này nối
  // `onGhi` vào `vi.fn()` hoặc `setState` thô, nên chúng mù với mọi thứ mà tầng
  // lưu trữ làm với giá trị trên đường chảy ngược về ô nhập — đúng chỗ đã lọt
  // lỗi "gõ dấu cách bị nuốt".
  //
  // `fireEvent.change` từng ký tự chứ không set nguyên chuỗi: lỗi chỉ lộ ra ở
  // lượt gõ ngay SAU dấu cách, một lượt set cả cụm sẽ xanh giả.
  it('gõ từng ký tự "Hạng mục" qua đúng vòng lưu-đọc thật: không nuốt dấu cách', () => {
    function Vo() {
      const [c, setC] = useState<CauHinhCot>(cauHinh({ ...luat, cot: '' }))
      return (
        <CauHinhCotPanel
          cauHinh={c}
          tenCotTrongTrang={null}
          biKhoa={false}
          // Đúng đường App đi: serialize vào CRDT rồi parse ra lại làm prop.
          onGhi={(moi) => setC(parseCauHinhCot(serializeCauHinhCot(moi)))}
          onGhiDe={vi.fn()}
          onLoi={vi.fn()}
        />
      )
    }
    render(<Vo />)
    const o = screen.getByTestId('cot-ten-cot')
    const dich = 'Hạng mục'
    for (let i = 1; i <= dich.length; i += 1) {
      // Giá trị mà trình duyệt gửi lên là "nội dung ô HIỆN TẠI + ký tự vừa gõ".
      // Nếu vòng lưu-đọc nuốt mất dấu cách thì ô hiện tại đã thiếu nó, và ký tự
      // kế tiếp nối vào chuỗi cụt — y hệt production.
      fireEvent.change(o, { target: { value: (o as HTMLInputElement).value + dich[i - 1] } })
    }
    expect(o).toHaveValue('Hạng mục')
  })

  it('đổi phép báo lên đúng mã phép', () => {
    const { onGhi } = dung({ cauHinh: cauHinh(luat) })
    fireEvent.change(screen.getByTestId('cot-phep'), { target: { value: 'giua' } })
    expect(ghiLan(onGhi).luat[0].phep).toBe('giua')
  })

  it('đổi phép sang "giua" KHÔNG tự hiện ô giá trị thứ hai — panel là controlled', () => {
    // Cấu hình chỉ đổi khi giá trị mới chảy ngược xuống thành prop. Panel tự
    // đổi state là dựng bản sao thứ hai, và bản sao đó lệch ngay khi máy khác
    // sửa rồi CRDT đồng bộ về.
    dung({ cauHinh: cauHinh(luat) })
    // Khẳng định dòng luật ĐANG HIỆN trước mọi phép phủ định: `queryByTestId
    // (...).not` một mình vẫn xanh cả khi panel không render gì.
    expect(screen.getAllByTestId('cot-luat-dong')).toHaveLength(1)
    expect(screen.queryByTestId('cot-gia-tri-2')).not.toBeInTheDocument()
    fireEvent.change(screen.getByTestId('cot-phep'), { target: { value: 'giua' } })
    expect(screen.getByTestId('cot-phep')).toHaveValue('truocHomNay')
    expect(screen.queryByTestId('cot-gia-tri-2')).not.toBeInTheDocument()
  })

  // `catChuoi` cắt ở 64 điểm mã lúc ĐỌC. Không chặn ở ô nhập thì ký tự thứ 65
  // gõ vào rồi biến mất ngay lúc chảy ngược về — ô "chết cứng" không nhận thêm
  // mà chẳng có gì báo. Cùng lớp lỗi với trần MAX_LUAT.
  it('ba ô chữ chặn ở đúng trần ký tự của model', () => {
    dung({ cauHinh: cauHinh({ ...luat, phep: 'giua' }) })
    for (const id of ['cot-ten-cot', 'cot-gia-tri', 'cot-gia-tri-2']) {
      expect(screen.getByTestId(id), id).toHaveAttribute('maxlength', String(MAX_KY_TU))
    }
  })

  it('luật "giua" có đủ hai ô giá trị', () => {
    dung({ cauHinh: cauHinh({ ...luat, phep: 'giua', giaTri: '1', giaTri2: '9' }) })
    expect(screen.getByTestId('cot-gia-tri')).toHaveValue('1')
    expect(screen.getByTestId('cot-gia-tri-2')).toHaveValue('9')
  })

  it('phép rong/khongRong/oLoi thì KHÔNG có ô giá trị', () => {
    for (const phep of ['rong', 'khongRong', 'oLoi'] as const) {
      const { unmount } = render(
        <CauHinhCotPanel
          cauHinh={cauHinh({ ...luat, phep })}
          tenCotTrongTrang={null}
          biKhoa={false}
          onGhi={vi.fn()}
          onGhiDe={vi.fn()}
          onLoi={vi.fn()}
        />,
      )
      // Dòng luật phải ĐANG HIỆN, nếu không ca này xanh cả khi panel rỗng.
      expect(screen.getAllByTestId('cot-luat-dong'), phep).toHaveLength(1)
      expect(screen.queryByTestId('cot-gia-tri'), phep).not.toBeInTheDocument()
      unmount()
    }
  })

  it('đổi tô nền ↔ tô chữ báo lên', () => {
    const { onGhi } = dung({ cauHinh: cauHinh(luat) })
    fireEvent.change(screen.getByTestId('cot-to'), { target: { value: 'chu' } })
    expect(ghiLan(onGhi).luat[0].to).toBe('chu')
  })

  it('ô xem trước tô nền kèm màu chữ tương phản, tô chữ thì chỉ đổi màu chữ', () => {
    const { unmount } = render(
      <CauHinhCotPanel
        cauHinh={cauHinh({ ...luat, mau: '#111827' })}
        tenCotTrongTrang={null}
        biKhoa={false}
        onGhi={vi.fn()}
        onGhiDe={vi.fn()}
        onLoi={vi.fn()}
      />,
    )
    // Nền tối `#111827` → chữ phải sáng, nếu không xem trước là ô đen kịt.
    expect(screen.getByTestId('cot-xem-truoc')).toHaveStyle({
      backgroundColor: '#111827',
      color: '#ffffff',
    })
    unmount()

    dung({ cauHinh: cauHinh({ ...luat, to: 'chu' }) })
    expect(screen.getByTestId('cot-xem-truoc')).toHaveStyle({ color: '#d92d20' })
  })

  // Phép thiếu trong dropdown thì người dùng không chọn được, dù model vẫn đọc nó.
  it('dropdown phép có đủ mọi phép model nhận', () => {
    dung({ cauHinh: cauHinh(luat) })
    const giaTri = [...screen.getByTestId('cot-phep').querySelectorAll('option')].map((o) => o.value)
    expect(giaTri.sort()).toEqual(Object.keys(LA_PHEP_HOP_LE).sort())
  })

  describe('cảnh báo luật trỏ cột không có trong trang', () => {
    it('luật trỏ cột KHÔNG có trong trang → cảnh báo tại dòng đó, ĐÚNG câu dùng chung', () => {
      dung({ cauHinh: cauHinh({ ...luat, cot: 'Không tồn tại' }) })
      // So với hằng dùng chung chứ không literal: hai component cảnh báo trỏ-hụt
      // phải nói cùng một câu, và câu đó phải chỉ hành động sửa (kiểm tay bắt
      // được người dùng tưởng nhãn toạ độ A/B/C là tên cột).
      expect(screen.getByTestId('cot-khong-khop')).toHaveTextContent(THONG_DIEP_KHONG_KHOP())
    })

    it('luật trỏ cột CÓ trong trang → không cảnh báo (so tên bỏ qua hoa/thường và khoảng trắng)', () => {
      dung({ cauHinh: cauHinh({ ...luat, cot: '  hạn  ' }) })
      // Tiền đề: dòng luật vẫn phải hiện — nếu không, phép phủ định dưới đây
      // xanh cả khi panel không render gì (rỗng ruột). Đây chính là lưới cho
      // bản vá Critical gỡ `.trim()` ở `docLuat`: khoá hành vi '  hạn  ' vẫn
      // khớp cột 'Hạn'.
      expect(screen.getAllByTestId('cot-luat-dong')).toHaveLength(1)
      expect(screen.queryByTestId('cot-khong-khop')).not.toBeInTheDocument()
    })

    // `null` = "chưa biết trang có cột nào" (chưa có editor nào chạy
    // qua `cotDecorations`). Cảnh báo lúc đó là vu oan — luật vẫn có thể đang
    // trỏ đúng.
    it('chưa biết trang có cột nào (null) → KHÔNG cảnh báo', () => {
      dung({ cauHinh: cauHinh({ ...luat, cot: 'Không tồn tại' }), tenCotTrongTrang: null })
      // Cùng tên cột này ở ca đầu tiên của cụm CÓ cảnh báo — khẳng định dòng
      // luật đang hiện để phép phủ định dưới đây nói về `null`, không phải về
      // một panel rỗng.
      expect(screen.getAllByTestId('cot-luat-dong')).toHaveLength(1)
      expect(screen.queryByTestId('cot-khong-khop')).not.toBeInTheDocument()
    })

    it('biết chắc trang không có cột nào (mảng rỗng) → CÓ cảnh báo', () => {
      dung({ cauHinh: cauHinh(luat), tenCotTrongTrang: [] })
      expect(screen.getByTestId('cot-khong-khop')).toBeInTheDocument()
    })

    // Luật vừa "Thêm luật" chưa kịp điền tên cột: đó là trạng thái ĐANG SOẠN,
    // không phải trỏ hụt. Mắng ngay khi người dùng vừa bấm thêm là vô nghĩa.
    it('luật chưa điền tên cột → KHÔNG cảnh báo (kể cả tên toàn khoảng trắng)', () => {
      // '   ' tới được đây thật: `docLuat` không còn `.trim()` (nó nuốt dấu
      // cách của ô nhập controlled), nên guard `.trim() === ''` của panel là
      // thứ duy nhất còn chặn.
      for (const cot of ['', '   ']) {
        const { unmount } = render(
          <CauHinhCotPanel
            cauHinh={cauHinh({ ...luat, cot })}
            tenCotTrongTrang={[]}
            biKhoa={false}
            onGhi={vi.fn()}
            onGhiDe={vi.fn()}
            onLoi={vi.fn()}
          />,
        )
        expect(screen.getAllByTestId('cot-luat-dong'), cot).toHaveLength(1)
        expect(screen.queryByTestId('cot-khong-khop'), cot).not.toBeInTheDocument()
        unmount()
      }
    })

    it('cột trong trang ở dạng NFD, luật gõ NFC → KHÔNG cảnh báo', () => {
      const ten = 'Hạng mục'
      dung({
        cauHinh: { luat: [{ ...luat, cot: ten }], luaChon: [] },
        tenCotTrongTrang: [ten.normalize('NFD')],
      })
      expect(screen.queryByTestId('cot-khong-khop')).toBeNull()
    })
  })

  describe('ô mã màu', () => {
    it('rời ô sau khi gõ mã đúng dạng → ghi màu mới', () => {
      const { onGhi } = dung({ cauHinh: cauHinh(luat) })
      const o = screen.getByTestId('cot-mau-hex')
      fireEvent.change(o, { target: { value: '#12b76a' } })
      fireEvent.blur(o)
      expect(ghiLan(onGhi).luat[0].mau).toBe('#12b76a')
    })

    it('Enter cũng áp màu, không bắt người dùng phải rời ô', () => {
      const { onGhi } = dung({ cauHinh: cauHinh(luat) })
      const o = screen.getByTestId('cot-mau-hex')
      fireEvent.change(o, { target: { value: '#12b76a' } })
      fireEvent.keyDown(o, { key: 'Enter' })
      expect(ghiLan(onGhi).luat[0].mau).toBe('#12b76a')
    })

    it('mã màu sai dạng → báo lỗi, KHÔNG ghi, và ô quay về màu CŨ', () => {
      const { onGhi, onLoi } = dung({ cauHinh: cauHinh(luat) })
      const o = screen.getByTestId('cot-mau-hex')
      fireEvent.change(o, { target: { value: 'đỏ tươi' } })
      fireEvent.blur(o)
      expect(onLoi).toHaveBeenCalled()
      expect(onGhi).not.toHaveBeenCalled()
      // Khẳng định GIÁ TRỊ của ô, không chỉ số lần gọi hàm: giữ chuỗi rác trong
      // ô là hiển thị một màu không hề được áp ở đâu, còn để ô TRỐNG (bug của
      // cách viết `nhapHex[index] ?? luat.mau` không bắt chuỗi
      // rỗng) là mất luôn màu đang dùng khỏi tầm mắt.
      expect(o).toHaveValue('#d92d20')
    })

    it('gõ mã sai rồi rời ô hai lần → chỉ báo lỗi MỘT lần', () => {
      // Không tiêu thụ bản nháp hỏng thì mọi lượt blur sau — kể cả chỉ bấm vào
      // ô rồi bấm ra — lại bắn đúng toast đó: người dùng bị mắng đi mắng lại vì
      // một lỗi họ đã bỏ qua từ lâu (đúng lỗi `SharePopover` đã vá).
      const { onLoi } = dung({ cauHinh: cauHinh(luat) })
      const o = screen.getByTestId('cot-mau-hex')
      fireEvent.change(o, { target: { value: 'đỏ tươi' } })
      fireEvent.blur(o)
      expect(onLoi).toHaveBeenCalledTimes(1)
      fireEvent.blur(o)
      expect(onLoi).toHaveBeenCalledTimes(1)
    })

    it('rời ô mà không gõ gì → không ghi, không báo lỗi', () => {
      const { onGhi, onLoi } = dung({ cauHinh: cauHinh(luat) })
      fireEvent.blur(screen.getByTestId('cot-mau-hex'))
      expect(onGhi).not.toHaveBeenCalled()
      expect(onLoi).not.toHaveBeenCalled()
    })

    it('gõ lại đúng màu đang lưu (khác hoa/thường) → không sinh lượt ghi thừa', () => {
      const { onGhi } = dung({ cauHinh: cauHinh(luat) })
      const o = screen.getByTestId('cot-mau-hex')
      fireEvent.change(o, { target: { value: '#D92D20' } })
      fireEvent.blur(o)
      expect(onGhi).not.toHaveBeenCalled()
    })

    // Bấm một nút NGAY SAU khi gõ mã màu là một cử chỉ duy nhất của người dùng:
    // trình duyệt phát `blur` (trong lúc xử lý mousedown) rồi mới tới `click`.
    // Cả hai handler đều tính cấu hình mới từ prop `cauHinh`, nên nếu lượt ghi
    // của `blur` chưa kịp chảy ngược xuống trước khi `click` chạy thì thao tác
    // sau đè lên thao tác trước — màu vừa gõ biến mất không một dòng báo.
    it('gõ màu rồi bấm "Xoá" của dòng khác ngay: cả hai thay đổi đều tới nơi', async () => {
      function Vo() {
        const [c, setC] = useState<CauHinhCot>(
          cauHinh(luat, { ...luat, cot: 'Trạng thái', mau: '#12b76a' }),
        )
        return (
          <CauHinhCotPanel
            cauHinh={c}
            tenCotTrongTrang={null}
            biKhoa={false}
            onGhi={setC}
            onGhiDe={vi.fn()}
            onLoi={vi.fn()}
          />
        )
      }
      render(<Vo />)
      const o = screen.getAllByTestId('cot-mau-hex')[0]
      await userEvent.clear(o)
      await userEvent.type(o, '#7f56d9')
      await userEvent.click(screen.getAllByTestId('cot-xoa-luat')[1])

      expect(screen.getAllByTestId('cot-luat-dong')).toHaveLength(1)
      expect(screen.getByTestId('cot-mau-hex')).toHaveValue('#7f56d9')
    })

    it('bản nháp của dòng này không rò sang ô màu của dòng kia', () => {
      dung({ cauHinh: cauHinh(luat, { ...luat, cot: 'Trạng thái', mau: '#12b76a' }) })
      const o = screen.getAllByTestId('cot-mau-hex')
      fireEvent.change(o[0], { target: { value: '#000000' } })
      expect(o[0]).toHaveValue('#000000')
      expect(o[1]).toHaveValue('#12b76a')
    })
  })

  // `parseCauHinhCot` cắt danh sách còn MAX_LUAT luật khi đọc lại. Không chặn ở
  // đây thì luật thứ 21 ghi được vào CRDT rồi BIẾN MẤT ở lượt đọc kế tiếp —
  // mất dữ liệu im lặng, không một dòng nào báo.
  it('đủ trần luật → nút "Thêm luật" tắt và nói rõ lý do', () => {
    const day = Array.from({ length: MAX_LUAT }, (_, i) => ({ ...luat, cot: `Cột ${i}` }))
    const { onGhi } = dung({ cauHinh: cauHinh(...day) })
    const nut = screen.getByTestId('cot-them-luat')
    expect(nut).toBeDisabled()
    expect(screen.getByTestId('cot-day')).toBeInTheDocument()
    fireEvent.click(nut)
    expect(onGhi).not.toHaveBeenCalled()
  })

  it('panel chứa cả cụm khai danh sách lựa chọn', () => {
    dung({ cauHinh: { luat: [], luaChon: [] }, tenCotTrongTrang: null })
    expect(screen.getByTestId('cot-lua-chon-nhom')).toBeTruthy()
  })

  // `setCauHinhCot` từ chối ghi khi `cauHinh` chứa thứ bản này không hiểu
  // (do bản mới hơn đặt), và `handleGhiCauHinhCot` không được bắn MỘT TOAST MỖI
  // PHÍM cho mọi ô — gõ "Trạng thái" là 10 toast xếp chồng, ô nhập đứng im mà
  // không một chữ nào trong panel giải thích tại sao. `biKhoa` thay thế đường
  // toast-theo-phím bằng trạng thái khoá HIỆN TRONG panel: một dải thông báo +
  // mọi ô nhập/nút bị `disabled`.
  describe('biKhoa — cấu hình do bản mới hơn đặt', () => {
    // Cấu hình có CẢ luật (kể cả phép 'giua' để ô giá trị thứ hai render) LẪN
    // một cột lựa chọn — `CauHinhCotPanel` vẽ `CotLuaChonNhom` bên trong nó,
    // nên khoá phải xuyên qua CẢ HAI cụm.
    const daySo: CauHinhCot = {
      luat: [{ ...luat, phep: 'giua' }],
      luaChon: [{ cot: 'Trạng thái', luaChon: ['Xong'] }],
    }

    // N6: liệt kê `data-testid` bằng tay từng bị bỏ sót ô mới thêm về sau —
    // suy thẳng từ DOM (mọi input/select/button trong panel) thay vì danh
    // sách cứng, và chốt danh sách KHÔNG RỖNG trước khi lặp để tránh xanh rỗng
    // ruột nếu panel lỡ không render gì.
    //
    // Có MỘT ngoại lệ có chủ đích: cụm nút thoát khoá
    // (`data-testid` bắt đầu bằng `cot-ghi-de`) phải BẤM ĐƯỢC trong khi khoá,
    // vì nó chính là đường ra khỏi trạng thái này. Loại trừ theo tiền tố chứ
    // không theo danh sách cứng; các ca riêng bên dưới khoá lại rằng cụm đó tồn
    // tại và bấm được, nên gỡ nút đi hay `disabled` nó thì vẫn có ca đỏ.
    function dieuKhien(container: HTMLElement): HTMLElement[] {
      const ds = Array.from(container.querySelectorAll<HTMLElement>('input, select, button')).filter(
        (el) => !(el.dataset.testid ?? '').startsWith('cot-ghi-de'),
      )
      expect(ds.length, 'phải có ít nhất một ô nhập/nút để ca này có ý nghĩa').toBeGreaterThan(0)
      return ds
    }

    it('bật → hiện ĐÚNG MỘT dải thông báo (không nhân đôi ở CotLuaChonNhom) và khoá MỌI ô nhập/nút của cả hai cụm', () => {
      const { container } = render(
        <CauHinhCotPanel
          cauHinh={daySo}
          tenCotTrongTrang={['Hạn', 'Trạng thái']}
          biKhoa
          onGhi={vi.fn()}
          onGhiDe={vi.fn()}
          onLoi={vi.fn()}
        />,
      )
      expect(screen.getByTestId('cot-bi-khoa')).toHaveTextContent(
        'Trang này có cấu hình do phiên bản mới hơn đặt — tải lại trang trước khi sửa.',
      )
      // N3: CotLuaChonNhom KHÔNG tự vẽ dải riêng — một dải chung cho cả panel.
      expect(screen.queryByTestId('cot-lua-chon-bi-khoa')).not.toBeInTheDocument()
      for (const el of dieuKhien(container)) {
        expect(el, el.outerHTML).toBeDisabled()
      }
    })

    // Chốt `'phien-ban-moi'` phải có đường thoát từ UI. Lời khuyên
    // "tải lại trang" chỉ đúng khi bundle mới VẪN đang được phục vụ — sau một
    // lần rollback thì không, và trang khoá vĩnh viễn. Cụm dưới đây là cửa ra.
    it('bật → có nút thoát khoá, và nút đó KHÔNG bị disabled', () => {
      render(
        <CauHinhCotPanel
          cauHinh={daySo}
          tenCotTrongTrang={['Hạn', 'Trạng thái']}
          biKhoa
          onGhi={vi.fn()}
          onGhiDe={vi.fn()}
          onLoi={vi.fn()}
        />,
      )
      expect(screen.getByTestId('cot-ghi-de')).toBeEnabled()
    })

    it('bấm lần đầu KHÔNG ghi gì — chỉ mở bước xác nhận', async () => {
      const onGhiDe = vi.fn()
      const onGhi = vi.fn()
      render(
        <CauHinhCotPanel
          cauHinh={daySo}
          tenCotTrongTrang={['Hạn', 'Trạng thái']}
          biKhoa
          onGhi={onGhi}
          onGhiDe={onGhiDe}
          onLoi={vi.fn()}
        />,
      )
      await userEvent.click(screen.getByTestId('cot-ghi-de'))
      // Mất dữ liệu là KHÔNG hoàn tác được qua CRDT, nên một cú bấm nhầm không
      // được phép đủ để xoá phần cấu hình của bản mới hơn.
      expect(onGhiDe).not.toHaveBeenCalled()
      expect(onGhi).not.toHaveBeenCalled()
      expect(screen.getByTestId('cot-ghi-de-xac-nhan')).toBeInTheDocument()
    })

    it('xác nhận → gọi onGhiDe ĐÚNG MỘT LẦN với cấu hình đang hiển thị', async () => {
      const onGhiDe = vi.fn()
      render(
        <CauHinhCotPanel
          cauHinh={daySo}
          tenCotTrongTrang={['Hạn', 'Trạng thái']}
          biKhoa
          onGhi={vi.fn()}
          onGhiDe={onGhiDe}
          onLoi={vi.fn()}
        />,
      )
      await userEvent.click(screen.getByTestId('cot-ghi-de'))
      await userEvent.click(screen.getByTestId('cot-ghi-de-xac-nhan'))
      expect(onGhiDe).toHaveBeenCalledTimes(1)
      // Đúng bản người dùng ĐANG NHÌN THẤY — không phải bản rỗng, không phải
      // bản thô còn nguyên phần bản mới đặt (panel không cầm bản thô đó).
      expect(onGhiDe).toHaveBeenCalledWith(daySo)
    })

    it('huỷ → quay về một nút, không ghi gì', async () => {
      const onGhiDe = vi.fn()
      render(
        <CauHinhCotPanel
          cauHinh={daySo}
          tenCotTrongTrang={['Hạn', 'Trạng thái']}
          biKhoa
          onGhi={vi.fn()}
          onGhiDe={onGhiDe}
          onLoi={vi.fn()}
        />,
      )
      await userEvent.click(screen.getByTestId('cot-ghi-de'))
      await userEvent.click(screen.getByTestId('cot-ghi-de-huy'))
      expect(onGhiDe).not.toHaveBeenCalled()
      expect(screen.queryByTestId('cot-ghi-de-xac-nhan')).not.toBeInTheDocument()
      expect(screen.getByTestId('cot-ghi-de')).toBeInTheDocument()
    })

    it('tắt → không có dải thông báo, không ô nào bị khoá', () => {
      const { container } = render(
        <CauHinhCotPanel
          cauHinh={daySo}
          tenCotTrongTrang={['Hạn', 'Trạng thái']}
          biKhoa={false}
          onGhi={vi.fn()}
          onGhiDe={vi.fn()}
          onLoi={vi.fn()}
        />,
      )
      expect(screen.queryByTestId('cot-bi-khoa')).not.toBeInTheDocument()
      expect(screen.queryByTestId('cot-lua-chon-bi-khoa')).not.toBeInTheDocument()
      for (const el of dieuKhien(container)) {
        expect(el, el.outerHTML).not.toBeDisabled()
      }
    })
  })
})

describe('tô chữ — cảnh báo màu sáng sẽ vô hình trên trang công khai', () => {
  // Trang công khai kiểu tài liệu KHOÁ NỀN SÁNG cố định (`publicPage.css`:
  // "SÁNG CỐ ĐỊNH, không var(), không @media" + `color-scheme: light`), bất kể
  // chủ đề của người xem. Chủ trang soạn ở chế độ tối chọn chữ trắng/vàng nhạt
  // thì trong editor rất rõ — rồi khách mở `/p/` thấy trắng trên trắng.
  it('ô xem trước của tô chữ vẽ trên nền TRẮNG cố định, không theo nền panel', () => {
    dung({ cauHinh: cauHinh({ ...luat, to: 'chu', mau: '#ffffff' }) })
    expect(screen.getByTestId('cot-xem-truoc')).toHaveStyle({
      color: '#ffffff',
      backgroundColor: '#ffffff',
    })
  })

  it('màu chữ trượt AA trên nền trắng → cảnh báo tại dòng đó', () => {
    // #fde047 cho tương phản 1,32:1 với nền trắng — đã đo.
    dung({ cauHinh: cauHinh({ ...luat, to: 'chu', mau: '#fde047' }) })
    expect(screen.getByTestId('cot-chu-mo')).toBeInTheDocument()
  })

  it('màu chữ đủ tương phản → KHÔNG cảnh báo', () => {
    // #d92d20 (màu mặc định của panel) cho 4,83:1 — đạt AA, không được kêu oan.
    dung({ cauHinh: cauHinh({ ...luat, to: 'chu', mau: '#d92d20' }) })
    expect(screen.queryByTestId('cot-chu-mo')).not.toBeInTheDocument()
  })

  it('tô NỀN không bao giờ cảnh báo — chữ đã tự đảo theo độ sáng nền', () => {
    dung({ cauHinh: cauHinh({ ...luat, to: 'nen', mau: '#fde047' }) })
    expect(screen.queryByTestId('cot-chu-mo')).not.toBeInTheDocument()
  })
})
