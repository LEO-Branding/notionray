import { Component, type ErrorInfo, type ReactNode } from 'react'
import { t } from '../../i18n/dich'

/** Render errors of the graph body (layout, clustering) get their own message: the
 *  LazyChunkBoundary above only knows "a new release may have been published", which
 *  sends the user to reload into the same bug. Lives in the lazy chunk, so it costs the
 *  eager bundle nothing. */
export default class RanhGioiDoThi extends Component<{ children: ReactNode }, { hong: boolean }> {
  state = { hong: false }

  static getDerivedStateFromError() {
    return { hong: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[RanhGioiDoThi] The graph failed to render.', error, info.componentStack)
  }

  render() {
    if (!this.state.hong) return this.props.children
    return (
      <div className="do-thi-trong" role="alert" data-testid="do-thi-render-failed">
        <p>{t('khung.doThi.ranhGioi.loi')}</p>
        <button type="button" onClick={() => this.setState({ hong: false })}>{t('editor.youtube.thuLai')}</button>
      </div>
    )
  }
}
