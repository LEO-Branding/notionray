import { useEffect, useState, type RefObject } from 'react'

export interface Heading {
  id: string
  /** Cấp heading của BlockNote (1-6). Dùng để thụt lề trong mục lục. */
  level: number
  text: string
}

/**
 * Trích heading từ DOM đã render của BlockNote.
 *
 * ĐỌC DOM chứ không đọc Y.Doc là cố ý: chữ hiển thị của heading gồm cả inline
 * content lồng nhau (đậm/nghiêng/link/code) — `textContent` cho ra đúng chuỗi
 * người đọc thấy, còn ghép tay từ Y.XmlText phải tự duyệt từng loại node. Ngoài
 * ra việc cuộn tới mục vẫn cần chính element này.
 *
 * Hình dạng DOM phụ thuộc `@blocknote/core`:
 *   [data-node-type=blockContainer][data-id] > .bn-block-content[data-content-type=heading][data-level]
 * Test của hàm này dựng lại đúng hình dạng đó, nên upstream đổi attribute là test
 * đỏ chứ không phải mục lục biến mất trong im lặng.
 */
export function readHeadings(container: HTMLElement): Heading[] {
  const out: Heading[] = []
  for (const el of container.querySelectorAll<HTMLElement>('[data-content-type="heading"]')) {
    const host = el.closest<HTMLElement>('[data-id]')
    const id = host?.dataset.id
    // Không có id thì không cuộn tới được — thà thiếu một mục còn hơn có mục bấm
    // vào không đi đâu cả.
    if (id === undefined || id === '') continue
    const text = (el.textContent ?? '').trim()
    if (text === '') continue
    const level = Number(el.dataset.level)
    out.push({ id, level: Number.isInteger(level) && level > 0 ? level : 1, text })
  }
  return out
}

function areEqual(a: readonly Heading[], b: readonly Heading[]): boolean {
  return (
    a.length === b.length &&
    a.every((h, i) => h.id === b[i].id && h.level === b[i].level && h.text === b[i].text)
  )
}

/**
 * Danh sách heading trong `containerRef`, tự cập nhật khi nội dung đổi.
 *
 * MutationObserver là BẮT BUỘC chứ không phải phòng xa: `Editor` được nạp bằng
 * `lazy()` + `Suspense`, nên tại thời điểm hook chạy effect lần đầu, container
 * thường vẫn còn rỗng (đang hiện skeleton).
 */
export function useHeadings(containerRef: RefObject<HTMLElement | null>): Heading[] {
  const [headings, setHeadings] = useState<Heading[]>([])

  useEffect(() => {
    const container = containerRef.current
    if (container === null) return

    const refresh = () => {
      const next = readHeadings(container)
      // So sánh trước khi setState: MutationObserver bắn rất nhiều lần trong
      // lúc ProseMirror dựng cây, mỗi lần trả mảng MỚI nên nếu không so sánh
      // thì mọi mutation đều tạo một lượt render lại vô ích của cả mục lục.
      setHeadings((prev) => (areEqual(prev, next) ? prev : next))
    }

    refresh()
    const observer = new MutationObserver(refresh)
    observer.observe(container, { childList: true, subtree: true, characterData: true })
    return () => observer.disconnect()
  }, [containerRef])

  return headings
}
