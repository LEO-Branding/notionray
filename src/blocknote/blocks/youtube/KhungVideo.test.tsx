import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import KhungVideo, { CO_NGHE, RONG_NOI } from './KhungVideo'
import { RONG_TOI_THIEU } from './youtubeModel'
import { baoDoanDangPhat } from './youtubeBus'
import { caiIntersectionObserverGia, goIntersectionObserverGia, phatGiaoCat } from '../../../test/intersectionObserverGia'
import { phatResize } from '../../../test/resizeObserverGia'
import { KHOA_GOC_NOI, KHOA_PHU_DE, KHOA_RONG_NOI } from './tuyChonNoi'
import type { DoanPhuDe } from './timDuLieu'

beforeEach(() => {
  localStorage.clear()
  caiIntersectionObserverGia()
})
afterEach(goIntersectionObserverGia)

// jsdom không có PointerEvent: `fireEvent.pointerDown` khi đó phát một `Event`
// trần không mang `clientX`/`button`, và tay kéo đọc được toàn `undefined`.
// Cài CỤC BỘ, không ở setup.ts: có PointerEvent toàn cục thì DismissableLayer
// của Radix đổi nhánh và `SearchModal.test` "click nền đóng modal" đỏ.
if (typeof window.PointerEvent === 'undefined') {
  class PointerEventGia extends MouseEvent {
    readonly pointerId: number
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init)
      this.pointerId = init.pointerId ?? 0
    }
  }
  window.PointerEvent = PointerEventGia as unknown as typeof PointerEvent
}

const DOAN: DoanPhuDe[] = [
  { batDauMs: 0, ketThucMs: 2000, goc: 'Hello', viet: 'Xin chào' },
  { batDauMs: 2000, ketThucMs: 4000, goc: 'Bye', viet: 'Tạm biệt' },
]

function ve(phan: Partial<Parameters<typeof KhungVideo>[0]> = {}) {
  return render(
    <KhungVideo khungKey="k" rong={null} onDoiRong={null} dangChay={false} doan={[]} {...phan}>
      <div data-testid="host" />
    </KhungVideo>,
  )
}

/** jsdom không layout: gán bề rộng cho hộp chứa và hộp video theo cách code đọc. */
function datBeRong(choRong: number, hopRong: number) {
  vi.spyOn(screen.getByTestId('youtube-cho'), 'getBoundingClientRect').mockReturnValue({
    width: choRong, height: 300, top: 0, left: 0, right: choRong, bottom: 300, x: 0, y: 0, toJSON: () => ({}),
  })
  vi.spyOn(screen.getByTestId('youtube-hop'), 'getBoundingClientRect').mockReturnValue({
    width: hopRong, height: 300, top: 0, left: 0, right: hopRong, bottom: 300, x: 0, y: 0, toJSON: () => ({}),
  })
}

describe('KhungVideo — chiều rộng', () => {
  it('không có rong → không style width; có rong → width px; không editable → không có tay kéo', () => {
    const { rerender } = ve()
    expect(screen.getByTestId('youtube-hop').style.width).toBe('')
    expect(screen.queryByTestId('youtube-tay-keo')).toBeNull()
    rerender(
      <KhungVideo khungKey="k" rong={480} onDoiRong={null} dangChay={false} doan={[]}>
        <div />
      </KhungVideo>,
    )
    expect(screen.getByTestId('youtube-hop').style.width).toBe('480px')
  })

  it('kéo tay cầm → width đổi theo con trỏ trong lúc kéo, nhả → onDoiRong một lần với số nguyên', () => {
    const onDoiRong = vi.fn()
    ve({ rong: 400, onDoiRong })
    datBeRong(800, 400)
    const tay = screen.getByTestId('youtube-tay-keo')
    fireEvent.pointerDown(tay, { clientX: 100, pointerId: 1, button: 0 })
    fireEvent.pointerMove(tay, { clientX: 160, pointerId: 1 })
    expect(screen.getByTestId('youtube-hop').style.width).toBe('460px')
    // Đang kéo: iframe phải bị tắt pointer-events (qua CSS theo data-keo), nếu
    // không con trỏ đi vào iframe là mất pointermove/pointerup.
    expect(screen.getByTestId('youtube-hop').dataset.keo).toBe('true')
    expect(onDoiRong).not.toHaveBeenCalled()
    fireEvent.pointerUp(tay, { clientX: 160, pointerId: 1 })
    expect(onDoiRong).toHaveBeenCalledTimes(1)
    expect(onDoiRong).toHaveBeenCalledWith(460)
    expect(screen.getByTestId('youtube-hop').dataset.keo).toBeUndefined()
  })

  it('kẹp: dưới RONG_TOI_THIEU → RONG_TOI_THIEU; kéo tới hết cột → null (theo cột)', () => {
    const onDoiRong = vi.fn()
    ve({ rong: 400, onDoiRong })
    datBeRong(800, 400)
    const tay = screen.getByTestId('youtube-tay-keo')
    fireEvent.pointerDown(tay, { clientX: 500, pointerId: 1, button: 0 })
    fireEvent.pointerMove(tay, { clientX: 0, pointerId: 1 })
    fireEvent.pointerUp(tay, { clientX: 0, pointerId: 1 })
    expect(onDoiRong).toHaveBeenLastCalledWith(RONG_TOI_THIEU)
    fireEvent.pointerDown(tay, { clientX: 0, pointerId: 1, button: 0 })
    fireEvent.pointerMove(tay, { clientX: 2000, pointerId: 1 })
    fireEvent.pointerUp(tay, { clientX: 2000, pointerId: 1 })
    expect(onDoiRong).toHaveBeenLastCalledWith(null)
  })

  it('nhả mà không đổi → không gọi onDoiRong (không đẩy transaction rỗng vào undo)', () => {
    const onDoiRong = vi.fn()
    ve({ rong: 400, onDoiRong })
    datBeRong(800, 400)
    const tay = screen.getByTestId('youtube-tay-keo')
    fireEvent.pointerDown(tay, { clientX: 100, pointerId: 1, button: 0 })
    fireEvent.pointerUp(tay, { clientX: 100, pointerId: 1 })
    expect(onDoiRong).not.toHaveBeenCalled()
  })

  it('nút không phải trái → không bắt đầu kéo', () => {
    const onDoiRong = vi.fn()
    ve({ rong: 400, onDoiRong })
    datBeRong(800, 400)
    const tay = screen.getByTestId('youtube-tay-keo')
    fireEvent.pointerDown(tay, { clientX: 100, pointerId: 1, button: 2 })
    fireEvent.pointerMove(tay, { clientX: 160, pointerId: 1 })
    expect(screen.getByTestId('youtube-hop').dataset.keo).toBeUndefined()
    expect(screen.getByTestId('youtube-hop').style.width).toBe('400px')
    fireEvent.pointerUp(tay, { clientX: 160, pointerId: 1 })
    expect(onDoiRong).not.toHaveBeenCalled()
  })
})

describe('KhungVideo — kết thúc kéo bất thường', () => {
  function batDauKeoToi160() {
    datBeRong(800, 400)
    const tay = screen.getByTestId('youtube-tay-keo')
    fireEvent.pointerDown(tay, { clientX: 100, pointerId: 1, button: 0 })
    fireEvent.pointerMove(tay, { clientX: 160, pointerId: 1 })
    expect(screen.getByTestId('youtube-hop').style.width).toBe('460px')
    return tay
  }

  it('pointercancel → HUỶ: width về giá trị cũ, không ghi gì (Chromium dựng cancel với clientX = 0)', () => {
    const onDoiRong = vi.fn()
    ve({ rong: 400, onDoiRong })
    const tay = batDauKeoToi160()
    fireEvent.pointerCancel(tay, { clientX: 0, pointerId: 1 })
    expect(onDoiRong).not.toHaveBeenCalled()
    expect(screen.getByTestId('youtube-hop').style.width).toBe('400px')
    expect(screen.getByTestId('youtube-hop').dataset.keo).toBeUndefined()
  })

  it('mất capture không qua pointerup → ghi bề rộng CUỐI đã thấy, không đọc toạ độ của chính sự kiện', () => {
    const onDoiRong = vi.fn()
    ve({ rong: 400, onDoiRong })
    const tay = batDauKeoToi160()
    fireEvent.lostPointerCapture(tay, { clientX: 0, pointerId: 1 })
    expect(onDoiRong).toHaveBeenCalledTimes(1)
    expect(onDoiRong).toHaveBeenCalledWith(460)
    expect(screen.getByTestId('youtube-hop').dataset.keo).toBeUndefined()
  })

  it('pointerup rồi lostpointercapture (thứ tự chuẩn của trình duyệt) → onDoiRong đúng một lần', () => {
    const onDoiRong = vi.fn()
    ve({ rong: 400, onDoiRong })
    const tay = batDauKeoToi160()
    fireEvent.pointerUp(tay, { clientX: 160, pointerId: 1 })
    fireEvent.lostPointerCapture(tay, { clientX: 0, pointerId: 1 })
    expect(onDoiRong).toHaveBeenCalledTimes(1)
    expect(onDoiRong).toHaveBeenCalledWith(460)
  })

  it('tay kéo biến mất giữa lúc kéo (khung nổi lên) → không kẹt data-keo, không ghi', () => {
    const onDoiRong = vi.fn()
    ve({ rong: 400, onDoiRong, dangChay: true })
    batDauKeoToi160()
    expect(screen.getByTestId('youtube-hop').dataset.keo).toBe('true')
    act(() => phatGiaoCat(screen.getByTestId('youtube-cho'), false))
    expect(screen.queryByTestId('youtube-tay-keo')).toBeNull()
    // Kẹt ở đây là iframe mất pointer-events vĩnh viễn (youtube.css theo data-keo).
    expect(screen.getByTestId('youtube-hop').dataset.keo).toBeUndefined()
    expect(onDoiRong).not.toHaveBeenCalled()
    act(() => phatGiaoCat(screen.getByTestId('youtube-cho'), true))
    expect(screen.getByTestId('youtube-hop').style.width).toBe('400px')
  })

  it('mất quyền sửa giữa lúc kéo → không kẹt data-keo', () => {
    const onDoiRong = vi.fn()
    const { rerender } = ve({ rong: 400, onDoiRong })
    batDauKeoToi160()
    rerender(
      <KhungVideo khungKey="k" rong={400} onDoiRong={null} dangChay={false} doan={[]}>
        <div data-testid="host" />
      </KhungVideo>,
    )
    expect(screen.getByTestId('youtube-hop').dataset.keo).toBeUndefined()
    expect(screen.getByTestId('youtube-hop').style.width).toBe('400px')
    expect(onDoiRong).not.toHaveBeenCalled()
  })
})

describe('KhungVideo — nổi khi cuộn qua', () => {
  it('khuất + đang chạy → nổi, giữ chỗ bằng chiều cao đã đo; hiện lại → về chỗ cũ', () => {
    ve({ dangChay: true })
    const cho = screen.getByTestId('youtube-cho')
    const hop = screen.getByTestId('youtube-hop')
    phatResize(hop, { width: 640, height: 360 })
    expect(hop.dataset.noi).toBeUndefined()
    act(() => phatGiaoCat(cho, false))
    expect(hop.dataset.noi).toBe('true')
    expect(cho.style.height).toBe('360px')
    act(() => phatGiaoCat(cho, true))
    expect(hop.dataset.noi).toBeUndefined()
    expect(cho.style.height).toBe('')
  })

  it('khuất nhưng video đứng yên → không nổi; bắt đầu chạy trong lúc khuất → nổi', () => {
    const { rerender } = ve({ dangChay: false })
    const cho = screen.getByTestId('youtube-cho')
    act(() => phatGiaoCat(cho, false))
    expect(screen.getByTestId('youtube-hop').dataset.noi).toBeUndefined()
    rerender(
      <KhungVideo khungKey="k" rong={null} onDoiRong={null} dangChay={true} doan={[]}>
        <div />
      </KhungVideo>,
    )
    expect(screen.getByTestId('youtube-hop').dataset.noi).toBe('true')
  })

  it('đang nổi mà video dừng → VẪN nổi; chỉ × mới tắt; cuộn về chỗ cũ thì về chỗ cũ', () => {
    const { rerender } = ve({ dangChay: true })
    const cho = screen.getByTestId('youtube-cho')
    act(() => phatGiaoCat(cho, false))
    expect(screen.getByTestId('youtube-hop').dataset.noi).toBe('true')
    rerender(
      <KhungVideo khungKey="k" rong={null} onDoiRong={null} dangChay={false} doan={[]}>
        <div />
      </KhungVideo>,
    )
    expect(screen.getByTestId('youtube-hop').dataset.noi).toBe('true')
    fireEvent.click(screen.getByTestId('youtube-noi-ghim'))
    expect(screen.getByTestId('youtube-hop').dataset.noi).toBeUndefined()
    // Bấm play lại trong lúc vẫn khuất và đã ghim → vẫn không nổi.
    rerender(
      <KhungVideo khungKey="k" rong={null} onDoiRong={null} dangChay={true} doan={[]}>
        <div />
      </KhungVideo>,
    )
    expect(screen.getByTestId('youtube-hop').dataset.noi).toBeUndefined()
    act(() => phatGiaoCat(cho, true))
    act(() => phatGiaoCat(cho, false))
    expect(screen.getByTestId('youtube-hop').dataset.noi).toBe('true')
    act(() => phatGiaoCat(cho, true))
    expect(screen.getByTestId('youtube-hop').dataset.noi).toBeUndefined()
  })

  it('bấm ghim → thôi nổi cho tới khi khung hiện lại rồi khuất lần nữa', () => {
    ve({ dangChay: true })
    const cho = screen.getByTestId('youtube-cho')
    act(() => phatGiaoCat(cho, false))
    fireEvent.click(screen.getByTestId('youtube-noi-ghim'))
    expect(screen.getByTestId('youtube-hop').dataset.noi).toBeUndefined()
    act(() => phatGiaoCat(cho, false))
    expect(screen.getByTestId('youtube-hop').dataset.noi).toBeUndefined()
    act(() => phatGiaoCat(cho, true))
    act(() => phatGiaoCat(cho, false))
    expect(screen.getByTestId('youtube-hop').dataset.noi).toBe('true')
  })

  it('đang nổi: không có tay kéo, width = RONG_NOI thay cho bề rộng người dùng kéo', () => {
    ve({ dangChay: true, rong: 480, onDoiRong: vi.fn() })
    act(() => phatGiaoCat(screen.getByTestId('youtube-cho'), false))
    expect(screen.queryByTestId('youtube-tay-keo')).toBeNull()
    expect(screen.getByTestId('youtube-hop').style.width).toBe(`${RONG_NOI}px`)
    expect(RONG_NOI).toBeGreaterThanOrEqual(RONG_TOI_THIEU)
  })

  it('nổi khi chưa từng đo chiều cao → không đặt height giả cho chỗ trống', () => {
    ve({ dangChay: true })
    const cho = screen.getByTestId('youtube-cho')
    act(() => phatGiaoCat(cho, false))
    expect(screen.getByTestId('youtube-hop').dataset.noi).toBe('true')
    expect(cho.style.height).toBe('')
  })

  it('đoạn thiếu Gốc → dòng Gốc vẫn có mặt nhưng rỗng, để dải phụ đề không đổi chiều cao', () => {
    const { container } = ve({ dangChay: true, doan: [{ batDauMs: 0, ketThucMs: 1000, goc: '', viet: 'Chỉ Việt' }] })
    act(() => baoDoanDangPhat(0))
    act(() => phatGiaoCat(screen.getByTestId('youtube-cho'), false))
    expect(container.querySelector('.youtube-noi-goc')).toBeEmptyDOMElement()
    expect(container.querySelector('.youtube-noi-viet')).toHaveTextContent('Chỉ Việt')
  })

  it('dòng phụ đề nổi theo bus: đoạn hiện tại hiện Gốc + Việt, null → ẩn; không nổi → không vẽ', () => {
    ve({ dangChay: true, doan: DOAN })
    act(() => baoDoanDangPhat(1))
    expect(screen.queryByTestId('youtube-noi-phu-de')).toBeNull()
    act(() => phatGiaoCat(screen.getByTestId('youtube-cho'), false))
    const dong = screen.getByTestId('youtube-noi-phu-de')
    expect(dong).toHaveTextContent('Bye')
    expect(dong).toHaveTextContent('Tạm biệt')
    act(() => baoDoanDangPhat(0))
    expect(screen.getByTestId('youtube-noi-phu-de')).toHaveTextContent('Hello')
    // Between lines the strip stays, empty: removing it would change the float's height and move the video.
    act(() => baoDoanDangPhat(null))
    expect(screen.getByTestId('youtube-noi-phu-de')).not.toHaveTextContent('Hello')
    expect(document.querySelector('.youtube-noi-viet')).toBeEmptyDOMElement()
  })

  it('laBanXem: không đăng ký nghe bus — chỉ số từ TRANG SỐNG không vẽ dòng phụ đề nổi ở đây', () => {
    ve({ dangChay: true, doan: DOAN, laBanXem: true })
    act(() => baoDoanDangPhat(1))
    act(() => phatGiaoCat(screen.getByTestId('youtube-cho'), false))
    expect(screen.queryByTestId('youtube-noi-phu-de')).toBeNull()
  })

  it('thiếu IntersectionObserver (trình duyệt cũ) → vẫn vẽ khung, không bao giờ nổi', () => {
    goIntersectionObserverGia()
    expect(typeof IntersectionObserver).toBe('undefined')
    ve({ dangChay: true, doan: DOAN })
    expect(screen.getByTestId('youtube-iframe')).toBeInTheDocument()
    expect(screen.getByTestId('youtube-hop').dataset.noi).toBeUndefined()
  })

  it('khungKey đổi → phần tử .youtube-khung được dựng lại (host mới cho YT API)', () => {
    const { rerender } = ve()
    const truoc = screen.getByTestId('youtube-iframe')
    rerender(
      <KhungVideo khungKey="k2" rong={null} onDoiRong={null} dangChay={false} doan={[]}>
        <div />
      </KhungVideo>,
    )
    expect(screen.getByTestId('youtube-iframe')).not.toBe(truoc)
  })
})

describe('KhungVideo — kéo cỡ khung nổi', () => {
  /** Nổi khung lên rồi trả về tay kéo góc trên-trái. */
  function noiLen(phan: Partial<Parameters<typeof KhungVideo>[0]> = {}) {
    ve({ dangChay: true, doan: DOAN, ...phan })
    act(() => phatGiaoCat(screen.getByTestId('youtube-cho'), false))
    expect(screen.getByTestId('youtube-hop').dataset.noi).toBe('true')
    return screen.getByTestId('youtube-tay-keo-noi')
  }

  it('đã lưu bề rộng nổi → khung nổi dùng nó thay RONG_NOI; tay kéo nổi có cả khi không editable', () => {
    localStorage.setItem(KHOA_RONG_NOI, '500')
    noiLen({ onDoiRong: null })
    expect(screen.getByTestId('youtube-hop').style.width).toBe('500px')
    expect(screen.queryByTestId('youtube-tay-keo')).toBeNull()
  })

  it('kéo góc trên-trái sang TRÁI → rộng ra; nhả → lưu localStorage, KHÔNG gọi onDoiRong', () => {
    const onDoiRong = vi.fn()
    const tay = noiLen({ onDoiRong })
    const hop = screen.getByTestId('youtube-hop')
    fireEvent.pointerDown(tay, { clientX: 600, pointerId: 1, button: 0 })
    fireEvent.pointerMove(tay, { clientX: 520, pointerId: 1 })
    expect(hop.style.width).toBe(`${RONG_NOI + 80}px`)
    expect(hop.dataset.keo).toBe('true')
    fireEvent.pointerUp(tay, { clientX: 520, pointerId: 1 })
    expect(hop.dataset.keo).toBeUndefined()
    expect(hop.style.width).toBe(`${RONG_NOI + 80}px`)
    expect(localStorage.getItem(KHOA_RONG_NOI)).toBe(String(RONG_NOI + 80))
    expect(onDoiRong).not.toHaveBeenCalled()
  })

  it('kẹp: không nhỏ hơn RONG_TOI_THIEU, không rộng hơn viewport trừ lề', () => {
    const tay = noiLen()
    const hop = screen.getByTestId('youtube-hop')
    fireEvent.pointerDown(tay, { clientX: 600, pointerId: 1, button: 0 })
    fireEvent.pointerMove(tay, { clientX: 2000, pointerId: 1 })
    expect(hop.style.width).toBe(`${RONG_TOI_THIEU}px`)
    fireEvent.pointerMove(tay, { clientX: -5000, pointerId: 1 })
    expect(parseInt(hop.style.width, 10)).toBeLessThanOrEqual(window.innerWidth - 32)
    fireEvent.pointerUp(tay, { clientX: -5000, pointerId: 1 })
    expect(Number(localStorage.getItem(KHOA_RONG_NOI))).toBeLessThanOrEqual(window.innerWidth - 32)
  })

  it('kẹp theo max-width CSS đang áp (trang /p/ có rail mục lục hẹp hơn viewport trừ lề)', () => {
    localStorage.setItem(KHOA_RONG_NOI, '900')
    const tay = noiLen()
    const hop = screen.getByTestId('youtube-hop')
    hop.style.maxWidth = '400px'
    fireEvent.pointerDown(tay, { clientX: 600, pointerId: 1, button: 0 })
    // Bắt đầu từ bề rộng ĐANG HIỆN (400), không phải số đã lưu (900): kéo phải
    // 10px thì hẹp đi ngay, không có vùng chết.
    fireEvent.pointerMove(tay, { clientX: 610, pointerId: 1 })
    expect(hop.style.width).toBe('390px')
    fireEvent.pointerMove(tay, { clientX: -5000, pointerId: 1 })
    expect(hop.style.width).toBe('400px')
    fireEvent.pointerUp(tay, { clientX: -5000, pointerId: 1 })
    expect(localStorage.getItem(KHOA_RONG_NOI)).toBe('400')
  })

  it('pointercancel giữa lúc kéo khung nổi → về bề rộng cũ, không lưu', () => {
    const tay = noiLen()
    const hop = screen.getByTestId('youtube-hop')
    fireEvent.pointerDown(tay, { clientX: 600, pointerId: 1, button: 0 })
    fireEvent.pointerMove(tay, { clientX: 520, pointerId: 1 })
    fireEvent.pointerCancel(tay, { clientX: 0, pointerId: 1 })
    expect(hop.style.width).toBe(`${RONG_NOI}px`)
    expect(hop.dataset.keo).toBeUndefined()
    expect(localStorage.getItem(KHOA_RONG_NOI)).toBeNull()
  })

  it('khung về chỗ cũ giữa lúc kéo → huỷ lượt kéo, không kẹt data-keo, bề rộng trong luồng không bị ghi', () => {
    const onDoiRong = vi.fn()
    const tay = noiLen({ onDoiRong, rong: 400 })
    fireEvent.pointerDown(tay, { clientX: 600, pointerId: 1, button: 0 })
    fireEvent.pointerMove(tay, { clientX: 520, pointerId: 1 })
    act(() => phatGiaoCat(screen.getByTestId('youtube-cho'), true))
    const hop = screen.getByTestId('youtube-hop')
    expect(hop.dataset.keo).toBeUndefined()
    expect(hop.style.width).toBe('400px')
    expect(onDoiRong).not.toHaveBeenCalled()
    expect(localStorage.getItem(KHOA_RONG_NOI)).toBeNull()
  })
})

describe('KhungVideo — bật/tắt phụ đề trên khung nổi', () => {
  function noiLen(phan: Partial<Parameters<typeof KhungVideo>[0]> = {}) {
    ve({ dangChay: true, doan: DOAN, ...phan })
    act(() => baoDoanDangPhat(0))
    act(() => phatGiaoCat(screen.getByTestId('youtube-cho'), false))
  }

  it('mặc định hai nút đều bật, hiện cả Gốc lẫn Việt; không nổi hoặc không có đoạn → không có nút', () => {
    const { rerender } = ve({ dangChay: true, doan: DOAN })
    expect(screen.queryByTestId('youtube-noi-bat-goc')).toBeNull()
    act(() => phatGiaoCat(screen.getByTestId('youtube-cho'), false))
    expect(screen.getByTestId('youtube-noi-bat-goc')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('youtube-noi-bat-viet')).toHaveAttribute('aria-pressed', 'true')
    rerender(
      <KhungVideo khungKey="k" rong={null} onDoiRong={null} dangChay={true} doan={[]}>
        <div />
      </KhungVideo>,
    )
    expect(screen.queryByTestId('youtube-noi-bat-goc')).toBeNull()
  })

  it('tắt EN → chỉ còn Việt; tắt nốt VI → ẩn hẳn dải phụ đề; bật lại → hiện; mỗi lần đều lưu', () => {
    noiLen()
    expect(screen.getByTestId('youtube-noi-phu-de')).toHaveTextContent('Hello')
    fireEvent.click(screen.getByTestId('youtube-noi-bat-goc'))
    expect(screen.getByTestId('youtube-noi-bat-goc')).toHaveAttribute('aria-pressed', 'false')
    expect(document.querySelector('.youtube-noi-goc')).toBeNull()
    expect(document.querySelector('.youtube-noi-viet')).toHaveTextContent('Xin chào')
    expect(JSON.parse(localStorage.getItem(KHOA_PHU_DE) ?? '')).toEqual({ goc: false, viet: true })
    fireEvent.click(screen.getByTestId('youtube-noi-bat-viet'))
    expect(screen.queryByTestId('youtube-noi-phu-de')).toBeNull()
    // Nút vẫn còn để bật lại được.
    expect(screen.getByTestId('youtube-noi-bat-viet')).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(screen.getByTestId('youtube-noi-bat-goc'))
    expect(document.querySelector('.youtube-noi-goc')).toHaveTextContent('Hello')
    expect(JSON.parse(localStorage.getItem(KHOA_PHU_DE) ?? '')).toEqual({ goc: true, viet: false })
  })

  it('đã lưu {goc:false} → lần dựng sau chỉ hiện Việt ngay từ đầu', () => {
    localStorage.setItem(KHOA_PHU_DE, JSON.stringify({ goc: false, viet: true }))
    noiLen()
    expect(document.querySelector('.youtube-noi-goc')).toBeNull()
    expect(document.querySelector('.youtube-noi-viet')).toHaveTextContent('Xin chào')
  })
})

describe('KhungVideo — chế độ Nghe', () => {
  it('nghe thu hẹp về 200 và bỏ qua rộng đã kéo', () => {
    const onDoiRong = vi.fn()
    const { rerender } = ve({ rong: 400, onDoiRong, nghe: true })
    const hop = screen.getByTestId('youtube-hop')
    expect(CO_NGHE).toBe(200)
    expect(hop.style.width).toBe('200px')
    expect(hop.dataset.nghe).toBe('true')
    expect(screen.queryByTestId('youtube-tay-keo')).toBeNull()
    rerender(
      <KhungVideo khungKey="k" rong={400} onDoiRong={onDoiRong} dangChay={false} doan={[]} nghe={false}>
        <div data-testid="host" />
      </KhungVideo>,
    )
    expect(hop.style.width).toBe('400px')
    expect(hop.dataset.nghe).toBeUndefined()
    expect(screen.getByTestId('youtube-tay-keo')).toBeInTheDocument()
    expect(onDoiRong).not.toHaveBeenCalled()
  })

  it('nghe khi nổi vẫn rộng RONG_NOI', () => {
    ve({ nghe: true, dangChay: true })
    const cho = screen.getByTestId('youtube-cho')
    const hop = screen.getByTestId('youtube-hop')
    act(() => phatGiaoCat(cho, false))
    expect(hop.dataset.noi).toBe('true')
    expect(hop.style.width).toBe(`${RONG_NOI}px`)
    expect(hop.dataset.nghe).toBeUndefined()
    act(() => phatGiaoCat(cho, true))
    expect(hop.style.width).toBe('200px')
  })

  it('đổi chế độ không tạo lại khung', () => {
    const cay = (nghe: boolean) => (
      <KhungVideo khungKey="k" rong={null} onDoiRong={null} dangChay={false} doan={[]} nghe={nghe}>
        <div data-testid="host" />
      </KhungVideo>
    )
    const { rerender } = render(cay(false))
    const khung = screen.getByTestId('youtube-iframe')
    const host = screen.getByTestId('host')
    rerender(cay(true))
    expect(screen.getByTestId('youtube-iframe')).toBe(khung)
    expect(screen.getByTestId('host')).toBe(host)
    rerender(cay(false))
    expect(screen.getByTestId('youtube-iframe')).toBe(khung)
    expect(screen.getByTestId('host')).toBe(host)
  })
})

describe('KhungVideo — đổi góc neo khung nổi', () => {
  function noiLen(phan: Partial<Parameters<typeof KhungVideo>[0]> = {}) {
    ve({ dangChay: true, doan: DOAN, ...phan })
    act(() => phatGiaoCat(screen.getByTestId('youtube-cho'), false))
    return screen.getByTestId('youtube-hop')
  }

  it('mặc định neo dưới phải; đã lưu dưới trái → mở ra ở dưới trái', () => {
    expect(noiLen().dataset.goc).toBe('duoi-phai')
    cleanup()
    localStorage.setItem(KHOA_GOC_NOI, 'duoi-trai')
    expect(noiLen().dataset.goc).toBe('duoi-trai')
  })

  it('thanh chân có cả khi video không có phụ đề (nó là tay cầm để dời khung)', () => {
    noiLen({ doan: [] })
    expect(screen.getByTestId('youtube-noi-chan')).toBeInTheDocument()
    expect(screen.queryByTestId('youtube-noi-bat-goc')).toBeNull()
  })

  it('kéo thanh chân sang nửa trái rồi thả → bám góc dưới trái, lưu; khung đi theo con trỏ lúc kéo', () => {
    const hop = noiLen()
    const chan = screen.getByTestId('youtube-noi-chan')
    fireEvent.pointerDown(chan, { clientX: 900, clientY: 700, pointerId: 1, button: 0 })
    fireEvent.pointerMove(chan, { clientX: 300, clientY: 650, pointerId: 1 })
    expect(hop.style.transform).toBe('translate(-600px, -50px)')
    expect(hop.dataset.keo).toBe('true')
    fireEvent.pointerUp(chan, { clientX: 300, clientY: 650, pointerId: 1 })
    expect(hop.dataset.goc).toBe('duoi-trai')
    expect(hop.style.transform).toBe('')
    expect(hop.dataset.keo).toBeUndefined()
    expect(localStorage.getItem(KHOA_GOC_NOI)).toBe('duoi-trai')
  })

  it('thả ở nửa phải → giữ dưới phải; pointercancel → không đổi, không lưu', () => {
    const hop = noiLen()
    const chan = screen.getByTestId('youtube-noi-chan')
    fireEvent.pointerDown(chan, { clientX: 900, clientY: 700, pointerId: 1, button: 0 })
    fireEvent.pointerMove(chan, { clientX: 100, clientY: 700, pointerId: 1 })
    fireEvent.pointerCancel(chan, { clientX: 0, clientY: 0, pointerId: 1 })
    expect(hop.dataset.goc).toBe('duoi-phai')
    expect(hop.style.transform).toBe('')
    expect(hop.dataset.keo).toBeUndefined()
    fireEvent.pointerDown(chan, { clientX: 900, clientY: 700, pointerId: 2, button: 0 })
    fireEvent.pointerUp(chan, { clientX: window.innerWidth - 10, clientY: 700, pointerId: 2 })
    expect(hop.dataset.goc).toBe('duoi-phai')
    expect(localStorage.getItem(KHOA_GOC_NOI)).toBeNull()
  })

  it('bấm nút Gốc/Việt trên thanh chân không bắt đầu dời khung', () => {
    const hop = noiLen()
    const nut = screen.getByTestId('youtube-noi-bat-goc')
    fireEvent.pointerDown(nut, { clientX: 900, clientY: 700, pointerId: 1, button: 0 })
    fireEvent.pointerMove(nut, { clientX: 100, clientY: 700, pointerId: 1 })
    expect(hop.style.transform).toBe('')
    expect(hop.dataset.keo).toBeUndefined()
  })

  it('nút đổi bên (cho bàn phím/chạm): dưới phải ↔ dưới trái, mỗi lần lưu', () => {
    const hop = noiLen()
    fireEvent.click(screen.getByTestId('youtube-noi-doi-goc'))
    expect(hop.dataset.goc).toBe('duoi-trai')
    expect(localStorage.getItem(KHOA_GOC_NOI)).toBe('duoi-trai')
    fireEvent.click(screen.getByTestId('youtube-noi-doi-goc'))
    expect(hop.dataset.goc).toBe('duoi-phai')
  })

  it('neo trái: tay kéo cỡ ở góc trên-phải, kéo sang PHẢI mới rộng ra', () => {
    localStorage.setItem(KHOA_GOC_NOI, 'duoi-trai')
    const hop = noiLen()
    const tay = screen.getByTestId('youtube-tay-keo-noi')
    fireEvent.pointerDown(tay, { clientX: 400, pointerId: 1, button: 0 })
    fireEvent.pointerMove(tay, { clientX: 460, pointerId: 1 })
    expect(hop.style.width).toBe(`${RONG_NOI + 60}px`)
    fireEvent.pointerUp(tay, { clientX: 460, pointerId: 1 })
    expect(localStorage.getItem(KHOA_RONG_NOI)).toBe(String(RONG_NOI + 60))
  })

  it('không nổi → không có data-goc (khung trong luồng không neo góc)', () => {
    ve({ dangChay: true, doan: DOAN })
    expect(screen.getByTestId('youtube-hop').dataset.goc).toBeUndefined()
  })
})
