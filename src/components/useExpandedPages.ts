import { useCallback, useEffect, useState } from 'react'
import type { PageMeta } from '../collab/workspace'
import { getAncestors } from '../utils/pageTree'

export const EXPANDED_PAGES_KEY = 'notion-test:expanded-pages'

function readStored(): Set<string> {
  try {
    const raw = localStorage.getItem(EXPANDED_PAGES_KEY)
    if (raw === null) return new Set()
    const parsed: unknown = JSON.parse(raw)
    return new Set(Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [])
  } catch {
    return new Set()
  }
}

/**
 * Trạng thái thu/mở nhánh sidebar — cục bộ từng thiết bị (localStorage),
 * KHÔNG đồng bộ CRDT. Tự mở chuỗi tổ tiên khi trang active đổi để
 * trang đang xem không bao giờ bị giấu trong nhánh gập.
 */
export function useExpandedPages(
  activePageId: string | null,
  pages: readonly PageMeta[],
): { expanded: ReadonlySet<string>; toggle: (id: string) => void } {
  const [expanded, setExpanded] = useState<Set<string>>(readStored)

  useEffect(() => {
    if (activePageId === null) return
    const ancestorIds = getAncestors(pages, activePageId).map((p) => p.id)
    if (ancestorIds.length === 0) return
    setExpanded((prev) => {
      if (ancestorIds.every((id) => prev.has(id))) return prev
      const next = new Set(prev)
      for (const id of ancestorIds) next.add(id)
      return next
    })
  }, [activePageId, pages])

  useEffect(() => {
    localStorage.setItem(EXPANDED_PAGES_KEY, JSON.stringify([...expanded]))
  }, [expanded])

  const toggle = useCallback((id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  return { expanded, toggle }
}
