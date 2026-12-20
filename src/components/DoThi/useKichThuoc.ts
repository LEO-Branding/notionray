import { useEffect, useState } from 'react'

/** Kích thước vùng vẽ theo container — thư viện cần số px tuyệt đối.
 *  CALLBACK REF, không `useRef` + deps `[]`: App giữ dialog LUÔN
 *  MOUNTED với `open={false}` (khuôn TrashModal) — khi đó Radix chưa render
 *  `.do-thi-body` nên deps `[]` chạy một lần với `ref.current === null` rồi
 *  không bao giờ chạy lại, kích thước đứng ở {0,0} vĩnh viễn kể cả sau khi mở.
 *  Callback ref bắn lại mỗi khi phần tử mount/unmount → deps `[el]` bắt đúng
 *  thời điểm Radix mount Content lúc `open` chuyển true. */
export function useKichThuoc(): [(el: HTMLDivElement | null) => void, { width: number; height: number }] {
  const [el, setEl] = useState<HTMLDivElement | null>(null)
  const [kt, setKt] = useState({ width: 0, height: 0 })
  useEffect(() => {
    if (el === null) return
    const doLai = () => setKt({ width: el.clientWidth, height: el.clientHeight })
    doLai()
    const ro = new ResizeObserver(doLai)
    ro.observe(el)
    return () => ro.disconnect()
  }, [el])
  return [setEl, kt]
}
