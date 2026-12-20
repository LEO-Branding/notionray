import { useEffect, useState } from 'react'

// One phone breakpoint for the graph panels; doThi.css repeats it in its @media block.
const MAN_HINH_NHO = '(max-width: 639px)'

export const laManHinhNho = (): boolean =>
  typeof window.matchMedia === 'function' && window.matchMedia(MAN_HINH_NHO).matches

/** Follows resizes and rotations, unlike a one-off laManHinhNho() read. Plain state, not
 *  useSyncExternalStore: with a stable getSnapshot, React 18.3 drops the next store change
 *  after a render in which the caller adjusted its own state from this value (measured). */
export function useManHinhNho(): boolean {
  const [nho, setNho] = useState(laManHinhNho)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mql = window.matchMedia(MAN_HINH_NHO)
    const f = () => setNho(mql.matches)
    f()
    mql.addEventListener('change', f)
    return () => mql.removeEventListener('change', f)
  }, [])
  return nho
}
