import { useEffect, useMemo, useState } from 'react'
import { layTasksTrang } from '../../../ai/taskApi'

/** Same rule as the video screen's "Thử lại": only the page's newest dub/translation task counts. */
function moiNhatLoi(tasks: Awaited<ReturnType<typeof layTasksTrang>>): boolean {
  const moiNhat = tasks.find((t) => t.loai === 'phu_de' || t.loai === 'long_tieng')
  return moiNhat?.trangThai === 'loi'
}

/**
 * Page ids (of `pageIds`) whose newest dub task failed. One fetch per distinct id set while `bat`; a pending or
 * failed fetch reads as "not failed", so the row keeps its "đã lồng" chip.
 */
export function useLoiBookmark(pageIds: readonly string[], bat: boolean): ReadonlySet<string> {
  // The ids as a string: the caller builds a fresh array every render, the effect must not.
  const khoa = [...new Set(pageIds)].sort().join(',')
  // Tagged with its key so an answer from an earlier id set can never be shown for the current one.
  const [ket, setKet] = useState<{ khoa: string; loi: ReadonlySet<string> }>({ khoa: '', loi: new Set() })

  useEffect(() => {
    if (!bat || khoa === '') return
    let huy = false
    const ids = khoa.split(',')
    void Promise.all(
      ids.map(async (id) => {
        try {
          return moiNhatLoi(await layTasksTrang(id)) ? id : null
        } catch (e) {
          console.warn('[dubbing] bookmark task status failed', e)
          return null
        }
      }),
    ).then((kq) => {
      if (!huy) setKet({ khoa, loi: new Set(kq.filter((id): id is string => id !== null)) })
    })
    return () => {
      huy = true
    }
  }, [bat, khoa])

  const giuLai = useMemo(() => {
    if (ket.khoa === khoa) return ket.loi
    const hienTai = new Set(khoa.split(','))
    return new Set([...ket.loi].filter((id) => hienTai.has(id)))
  }, [ket, khoa])

  return bat ? giuLai : VONG_RONG
}

const VONG_RONG: ReadonlySet<string> = new Set()
