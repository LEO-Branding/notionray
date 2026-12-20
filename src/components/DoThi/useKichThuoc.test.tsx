import { act, render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { phatResize } from '../../test/resizeObserverGia'
import { useKichThuoc } from './useKichThuoc'

function Kho() {
  const [ref, kt] = useKichThuoc()
  return <div ref={ref} data-testid="kho">{`${kt.width}x${kt.height}`}</div>
}

describe('useKichThuoc', () => {
  it('báo kích thước theo ResizeObserver', () => {
    const { getByTestId } = render(<Kho />)
    const el = getByTestId('kho')
    expect(el.textContent).toBe('0x0')
    act(() => phatResize(el, { width: 800, height: 600 }))
    expect(el.textContent).toBe('800x600')
    act(() => phatResize(el, { width: 640, height: 480 }))
    expect(el.textContent).toBe('640x480')
  })

  it('unmount ngắt ResizeObserver: resize sau đó không còn ai nghe', () => {
    const { getByTestId, unmount } = render(<Kho />)
    const el = getByTestId('kho')
    act(() => phatResize(el, { width: 800, height: 600 }))
    unmount()
    // phatResize throws for an element nobody observes, i.e. disconnect() ran.
    expect(() => phatResize(el, { width: 1, height: 1 })).toThrow(/chưa được ResizeObserver/)
  })
})
