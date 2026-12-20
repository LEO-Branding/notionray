import { Component, useEffect, useRef, type ErrorInfo, type ReactNode } from 'react'
import { t } from '../../i18n/dich'
import { useAppDispatch } from '../../store/AppStoreProvider'
import { createId } from '../../utils/id'

interface Props {
  children: ReactNode
  /** Switches the space back to 2D; called once, after the toast. */
  veHai2D: () => void
}

// Rendered only after a 3D failure, so the store dispatch is not needed (and not
// required in the tree) while 3D works.
export function BaoLoi3D({ veHai2D }: { veHai2D: () => void }) {
  const dispatch = useAppDispatch()
  // StrictMode replays effects in dev; the ref keeps one failure to one toast.
  const daBao = useRef(false)
  useEffect(() => {
    if (daBao.current) return
    daBao.current = true
    dispatch({
      type: 'toastAdd',
      toast: { id: createId(), message: t('khung.doThi.ranhGioi.khong3D'), durationMs: 7000, tone: 'error' },
    })
    veHai2D()
    // Once per failure: the boundary unmounts this as soon as the space is back in 2D.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}

/** A rejected 3D chunk import (stale hash after a deploy, flaky network) or a renderer that
 *  throws (WebGL context creation) degrades to the 2D view instead of taking the dialog
 *  down. Same logging as LazyChunkBoundary, but the recovery is local and automatic. */
export default class RanhGioi3D extends Component<Props, { hong: boolean }> {
  state = { hong: false }

  static getDerivedStateFromError() {
    return { hong: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[RanhGioi3D] Could not load 3D mode.', error, info.componentStack)
  }

  render() {
    if (!this.state.hong) return this.props.children
    return <BaoLoi3D veHai2D={this.props.veHai2D} />
  }
}
