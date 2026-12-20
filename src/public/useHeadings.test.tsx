import { useRef } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { readHeadings, useHeadings } from './useHeadings'

/** Dựng đúng hình dạng DOM mà BlockNote sinh ra cho một block. */
function block(id: string, contentType: string, level: number | null, text: string): string {
  const levelAttr = level === null ? '' : ` data-level="${level}"`
  return (
    `<div data-node-type="blockOuter">` +
    `<div data-node-type="blockContainer" data-id="${id}">` +
    `<div class="bn-block-content" data-content-type="${contentType}"${levelAttr}>` +
    `<p class="bn-inline-content">${text}</p>` +
    `</div></div></div>`
  )
}

function makeContainer(html: string): HTMLElement {
  const el = document.createElement('div')
  el.innerHTML = html
  return el
}

describe('readHeadings', () => {
  it('lấy đúng thứ tự, cấp và chữ của heading', () => {
    const container = makeContainer(
      block('b1', 'heading', 1, 'Giới thiệu') +
        block('b2', 'paragraph', null, 'Đoạn văn không phải heading') +
        block('b3', 'heading', 2, 'Chi tiết') +
        block('b4', 'heading', 3, 'Ghi chú'),
    )
    expect(readHeadings(container)).toEqual([
      { id: 'b1', level: 1, text: 'Giới thiệu' },
      { id: 'b3', level: 2, text: 'Chi tiết' },
      { id: 'b4', level: 3, text: 'Ghi chú' },
    ])
  })

  it('ghép chữ của inline content lồng nhau (đậm/nghiêng/link)', () => {
    const container = makeContainer(
      `<div data-node-type="blockContainer" data-id="b1">` +
        `<div class="bn-block-content" data-content-type="heading" data-level="1">` +
        `<p class="bn-inline-content">Cách <strong>tối ưu</strong> prompt</p>` +
        `</div></div>`,
    )
    expect(readHeadings(container)[0].text).toBe('Cách tối ưu prompt')
  })

  it('bỏ heading rỗng — mục lục không có nhãn thì vô dụng', () => {
    const container = makeContainer(block('b1', 'heading', 1, '   ') + block('b2', 'heading', 1, 'Thật'))
    expect(readHeadings(container)).toEqual([{ id: 'b2', level: 1, text: 'Thật' }])
  })

  it('thiếu data-level → coi là cấp 1 thay vì NaN', () => {
    const container = makeContainer(block('b1', 'heading', null, 'Không cấp'))
    expect(readHeadings(container)).toEqual([{ id: 'b1', level: 1, text: 'Không cấp' }])
  })

  it('heading không có tổ tiên mang data-id → bỏ qua, không sinh mục không nhảy được', () => {
    const container = makeContainer(
      `<div class="bn-block-content" data-content-type="heading" data-level="1">Mồ côi</div>`,
    )
    expect(readHeadings(container)).toEqual([])
  })

  it('không có heading nào → mảng rỗng', () => {
    expect(readHeadings(makeContainer(block('b1', 'paragraph', null, 'chỉ là đoạn văn')))).toEqual([])
  })
})

function Harness({ html }: { html: string }) {
  const ref = useRef<HTMLDivElement>(null)
  return (
    <>
      <div ref={ref} data-testid="noi-dung" dangerouslySetInnerHTML={{ __html: html }} />
      <ul data-testid="ket-qua">
        {useHeadings(ref).map((h) => (
          <li key={h.id}>{`${h.level}:${h.text}`}</li>
        ))}
      </ul>
    </>
  )
}

describe('useHeadings', () => {
  it('đọc được heading có sẵn ngay sau khi mount', async () => {
    render(<Harness html={block('b1', 'heading', 1, 'Mở đầu')} />)
    await waitFor(() => {
      expect(screen.getByTestId('ket-qua')).toHaveTextContent('1:Mở đầu')
    })
  })

  it('nội dung tới SAU khi mount (Editor lazy) vẫn được bắt', async () => {
    render(<Harness html="" />)
    const content = screen.getByTestId('noi-dung')
    content.innerHTML = block('b9', 'heading', 2, 'Tới sau')
    await waitFor(() => {
      expect(screen.getByTestId('ket-qua')).toHaveTextContent('2:Tới sau')
    })
  })
})
