import { render, screen, fireEvent } from '@testing-library/react'
import { useRef, useState } from 'react'
import { describe, expect, it } from 'vitest'
import { useDongKhiBamNgoai } from './useDongKhiBamNgoai'

function Mau() {
  const [mo, setMo] = useState(true)
  const goc = useRef<HTMLDivElement>(null)
  useDongKhiBamNgoai(goc, mo, () => setMo(false))
  return (
    <div>
      <div ref={goc} data-testid="trong"><button type="button">bên trong</button></div>
      <button type="button" data-testid="ngoai">bên ngoài</button>
      <output data-testid="trang-thai">{mo ? 'mo' : 'dong'}</output>
    </div>
  )
}

describe('useDongKhiBamNgoai', () => {
  it('mousedown TRONG gốc → vẫn mở; mousedown NGOÀI → đóng', () => {
    render(<Mau />)
    fireEvent.mouseDown(screen.getByText('bên trong'))
    expect(screen.getByTestId('trang-thai')).toHaveTextContent('mo')
    fireEvent.mouseDown(screen.getByTestId('ngoai'))
    expect(screen.getByTestId('trang-thai')).toHaveTextContent('dong')
  })
  it('Escape → đóng; phím khác → không', () => {
    render(<Mau />)
    fireEvent.keyDown(document, { key: 'Enter' })
    expect(screen.getByTestId('trang-thai')).toHaveTextContent('mo')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.getByTestId('trang-thai')).toHaveTextContent('dong')
  })
  it('khi đã đóng, listener được gỡ: mousedown ngoài không gọi dong nữa', () => {
    let dem = 0
    function Dem() {
      const [mo, setMo] = useState(true)
      const goc = useRef<HTMLDivElement>(null)
      useDongKhiBamNgoai(goc, mo, () => { dem += 1; setMo(false) })
      return <div ref={goc} />
    }
    render(<Dem />)
    fireEvent.mouseDown(document.body)
    fireEvent.mouseDown(document.body)
    expect(dem).toBe(1)
  })
  // Gốc rời DOM trong lúc đang mở (BadgeTrangThaiBai: máy khác xoá `trangThai`
  // qua Y.Doc → nhánh render không có `ref={goc}`) mà `mo` còn true: mousedown
  // phải ĐÓNG như Escape, nếu không `mo` kẹt true và menu tự bật lại khi
  // `trangThai` được hoàn.
  it('gốc đã rời DOM (goc.current === null) → mousedown bất kỳ vẫn đóng, cùng luật với Escape', () => {
    function GocRoi() {
      const [mo, setMo] = useState(true)
      const [coGoc, setCoGoc] = useState(true)
      const goc = useRef<HTMLDivElement>(null)
      useDongKhiBamNgoai(goc, mo, () => setMo(false))
      return (
        <div>
          {coGoc && <div ref={goc} data-testid="trong" />}
          <button type="button" data-testid="go-goc" onClick={() => setCoGoc(false)}>gỡ gốc</button>
          <output data-testid="trang-thai">{mo ? 'mo' : 'dong'}</output>
        </div>
      )
    }
    render(<GocRoi />)
    fireEvent.click(screen.getByTestId('go-goc'))
    expect(screen.queryByTestId('trong')).not.toBeInTheDocument()
    expect(screen.getByTestId('trang-thai')).toHaveTextContent('mo')
    fireEvent.mouseDown(document.body)
    expect(screen.getByTestId('trang-thai')).toHaveTextContent('dong')
  })
  it('`dong` đổi giữa lúc đang mở → gọi bản MỚI NHẤT, không phải closure lúc gắn listener', () => {
    const goiVoi: number[] = []
    function DoiDong() {
      const [mo, setMo] = useState(true)
      const [lan, setLan] = useState(1)
      const goc = useRef<HTMLDivElement>(null)
      useDongKhiBamNgoai(goc, mo, () => { goiVoi.push(lan); setMo(false) })
      return <div ref={goc}><button type="button" onClick={() => setLan(2)}>đổi</button></div>
    }
    render(<DoiDong />)
    fireEvent.click(screen.getByText('đổi'))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(goiVoi).toEqual([2])
  })
})
