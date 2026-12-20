import { useEffect, useState } from 'react'

const TRUY_VAN_DIEN_THOAI = '(max-width: 767px)'

// jsdom has no matchMedia unless a test stubs it; absent means desktop.
export function useDienThoai(): boolean {
  const [khop, setKhop] = useState(() => window.matchMedia?.(TRUY_VAN_DIEN_THOAI).matches ?? false)
  useEffect(() => {
    const mq = window.matchMedia?.(TRUY_VAN_DIEN_THOAI)
    if (!mq) return
    const doi = () => setKhop(mq.matches)
    doi()
    mq.addEventListener('change', doi)
    return () => mq.removeEventListener('change', doi)
  }, [])
  return khop
}
