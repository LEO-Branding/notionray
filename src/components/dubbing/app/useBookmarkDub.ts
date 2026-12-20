import { useCallback, useRef, useSyncExternalStore } from 'react'
import type * as Y from 'yjs'
import { listBookmark, observeBookmark, type DubBookmark } from '../../../collab/dubBookmark'

const RONG: readonly DubBookmark[] = []

/** Snapshot is cached until the next observe event: useSyncExternalStore needs
 *  the same reference between renders when nothing changed. */
export function useBookmarkDub(doc: Y.Doc | null): readonly DubBookmark[] {
  const cache = useRef<{ doc: Y.Doc | null; list: readonly DubBookmark[] | null }>({ doc: null, list: null })
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!doc) return () => {}
      // A change between render and subscribe fired no event; drop the cache so React's post-subscribe re-check sees it.
      cache.current = { doc, list: null }
      return observeBookmark(doc, () => {
        cache.current = { doc, list: null }
        onChange()
      })
    },
    [doc],
  )
  const getSnapshot = useCallback((): readonly DubBookmark[] => {
    if (!doc) return RONG
    if (cache.current.doc !== doc || cache.current.list === null) {
      cache.current = { doc, list: listBookmark(doc) }
    }
    return cache.current.list ?? RONG
  }, [doc])
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}
